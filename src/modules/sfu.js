import { Device } from "mediasoup-client";
import { io } from "socket.io-client";

export const SERVER_URL = import.meta.env.VITE_SIGNALING_SERVER_URL || "https://signaling-server.cluesteam.com";

// Same value for this tab across reconnects (sessionStorage is per tab).
const CLIENT_ID = (() => {
  let id = sessionStorage.getItem("clientId");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("clientId", id);
  }
  return id;
})();

let socket = null;
let device = null;
let sendTransport = null;
let recvTransport = null;
let screenProducers = [];

let syncTimer = null;
let syncing = false;
let unhealthyChecks = 0;
const consuming = new Set();

let localProducers = new Map();
export async function replaceLocalTrack(kind, newTrack) {
  const producer = localProducers.get(kind);

  if (!producer || producer.closed) {
    throw new Error(`No active ${kind} producer found.`);
  }

  await producer.replaceTrack({ track: newTrack });
}
let remoteConsumers = new Map();
let peerInfo = new Map();
let callbacks = {};

let joining = false;
let leaving = false;

function emitAck(event, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) {
      reject(new Error("Signaling server is not connected."));
      return;
    }

    socket.emit(event, payload, (response) => {
      if (!response) {
        reject(new Error(`${event}: server returned no response.`));
        return;
      }

      if (response.ok === false) {
        reject(new Error(response.error || `${event} failed.`));
        return;
      }

      resolve(response);
    });
  });
}

function getPayload(response) {
  // Supports server responses wrapped as { ok: true, params: {...} }
  // as well as responses returned directly.
  return response?.params ?? response;
}

function notifyRemoteTrackClosed(consumer) {
  if (!consumer) return;

  const metadata = remoteConsumers.get(consumer.id);
  if (!metadata) return;

  callbacks.onRemoteTrackClosed?.({
    peerId: metadata.tileId ?? metadata.peerId,
    username: metadata.username,
    producerId: metadata.producerId,
    consumerId: consumer.id,
    track: consumer.track,
  });

  remoteConsumers.delete(consumer.id);
}

async function restartIce(transport) {
  if (leaving || transport.closed) return;
  try {
    const response = await emitAck("restartIce", { transportId: transport.id });
    await transport.restartIce({
      iceParameters: getPayload(response).iceParameters,
    });
  } catch (error) {
    console.warn("ICE restart failed:", error.message);
  }
}

export async function sendMessage(text) {
  await emitAck("sendMessage", { text });
}

export async function sendReaction(emojiId) {
  await emitAck("sendReaction", { emojiId });
}

async function createWebRtcTransport(direction) {
  const response = await emitAck("createWebRtcTransport", { direction });
  const params = getPayload(response);

  if (!params?.id) {
    throw new Error(`Invalid ${direction} transport response.`);
  }

  const transport =
    direction === "send"
      ? device.createSendTransport(params)
      : device.createRecvTransport(params);

  transport.on("connect", ({ dtlsParameters }, callback, errback) => {
    emitAck("connectTransport", {
      transportId: transport.id,
      dtlsParameters,
    })
      .then(() => callback())
      .catch(errback);
  });

  if (direction === "send") {
    transport.on(
      "produce",
      ({ kind, rtpParameters, appData }, callback, errback) => {
        emitAck("produce", {
          transportId: transport.id,
          kind,
          rtpParameters,
          appData,
        })
          .then((response) => {
            const result = getPayload(response);

            if (!result?.id) {
              throw new Error("Server did not return a producer ID.");
            }

            callback({ id: result.id });
          })
          .catch(errback);
      }
    );
  }

  let restartTimer = null;

  transport.on("connectionstatechange", (state) => {
    console.log(`${direction} transport state:`, state);
    clearTimeout(restartTimer);

    if (state === "connected") {
      if (direction === "recv") syncProducers();
      return;
    }

    if (leaving || (state !== "failed" && state !== "disconnected")) return;

    restartTimer = setTimeout(
      () => restartIce(transport),
      state === "failed" ? 1000 : 4000
    );
  });

  // A transport stuck in "connecting" never reports failed, so give it a deadline.
  const connectTimer = setTimeout(() => {
    if (!leaving && !transport.closed && transport.connectionState !== "connected") {
      connectionLost(`${direction} transport never connected`);
    }
  }, 30000);

  transport.on("connectionstatechange", (state) => {
    if (state === "connected") clearTimeout(connectTimer);
  });

  // let restartAttempts = 0;

  // transport.on("connectionstatechange", async (state) => {
  //   console.log(`${direction} transport state:`, state);

  //   if (state === "connected") {
  //     restartAttempts = 0;
  //     return;
  //   }

  //   if (state !== "failed" || leaving || restartAttempts >= 3) return;

  //   restartAttempts++;
  //   console.warn(`${direction} transport failed, restarting ICE (attempt ${restartAttempts}/3)`);

  //   try {
  //     // Short pause so a brief network blip can settle first.
  //     await new Promise((resolve) => setTimeout(resolve, 2000));
  //     if (leaving || transport.closed) return;

  //     const response = await emitAck("restartIce", { transportId: transport.id });
  //     await transport.restartIce({
  //       iceParameters: getPayload(response).iceParameters,
  //     });
  //   } catch (error) {
  //     console.error(`ICE restart failed for ${direction} transport:`, error);
  //   }
  // });

  // transport.on("connectionstatechange", (state) => {
  //   console.log(`${direction} transport state:`, state);

  //   if (state === "failed" || state === "closed") {
  //     console.warn(`${direction} transport is ${state}.`);
  //   }
  // });

  return transport;
}

async function publishLocalTracks(localStream) {
  if (!localStream || !sendTransport) return;

  const tracks = localStream.getTracks();

  for (const track of tracks) {
    // Avoid publishing the same track twice.
    const alreadyPublished = [...localProducers.values()].some(
      (producer) => producer.track === track && !producer.closed
    );

    if (alreadyPublished) continue;

    const producer = await sendTransport.produce({
      track,
      stopTracks: false,
      ...(track.kind === "video" && { encodings: [{ maxBitrate: 500000 }] }),
      appData: { source: track.kind },
    });

    localProducers.set(producer.id, producer);

    producer.on("transportclose", () => {
      localProducers.delete(producer.id);
    });

    producer.on("trackended", () => {
      console.log(`Local ${track.kind} track ended.`);
    });
  }
}

async function consumeRemoteProducer({
  producerId,
  peerId,
  username,
  source,
}) {
  if (!recvTransport || !device || leaving) return;

  // Ignore duplicate notifications for the same producer.
  if (
    [...remoteConsumers.values()].some(
      (item) => item.producerId === producerId
    )
  ) {
    return;
  }

  if (consuming.has(producerId)) return;
  consuming.add(producerId);

  try {
    const response = await emitAck("consume", {
      transportId: recvTransport.id,
      producerId,
      rtpCapabilities: device.rtpCapabilities,
    });

    const params = getPayload(response);

    if (!params?.id || !params?.producerId || !params?.rtpParameters) {
      throw new Error("Invalid consumer parameters returned by server.");
    }

    const consumer = await recvTransport.consume({
      id: params.id,
      producerId: params.producerId,
      kind: params.kind,
      rtpParameters: params.rtpParameters,
      appData: { peerId, username },
    });

    const actualPeerId = params.peerId || peerId;
    const actualUsername =
      username ||
      peerInfo.get(actualPeerId)?.username ||
      "Participant";

    // A screen share becomes its own tile, separate from the person's camera tile.
    const isScreen = source === "screen";
    const tileId = isScreen ? `${actualPeerId}-screen` : actualPeerId;

    remoteConsumers.set(consumer.id, {
      consumer,
      peerId: actualPeerId,
      tileId,
      username: actualUsername,
      producerId,
    });

    consumer.on("transportclose", () => {
      notifyRemoteTrackClosed(consumer);
    });

    consumer.on("producerclose", () => {
      notifyRemoteTrackClosed(consumer);
    });

    const info = peerInfo.get(actualPeerId);

    // Notify Room.jsx that a remote audio/video track is available.
    callbacks.onRemoteTrack?.({
      peerId: tileId,
      username: isScreen ? `${actualUsername}'s screen` : actualUsername,
      producerId,
      consumerId: consumer.id,
      track: consumer.track,
      isMicOn: isScreen ? true : info?.isMicOn === true,
      isCameraOn: isScreen ? true : info?.isCameraOn === true,
      isPresenting: info?.isPresenting === true,
    });

    // Server-side consumers are initially paused until resumed.
    await emitAck("resumeConsumer", {
      consumerId: consumer.id,
    });
  } catch (error) {
    console.error("Failed to consume remote producer:", producerId, error);
  } finally {
    consuming.delete(producerId);
  }
}

function handleNewProducer(data) {
  if (!data?.producerId || !data?.peerId) return;

  const username =
    data.username ||
    peerInfo.get(data.peerId)?.username ||
    "Participant";

  if (!peerInfo.has(data.peerId)) {
    peerInfo.set(data.peerId, toPeerInfo(data));
  }

  consumeRemoteProducer({
    producerId: data.producerId,
    peerId: data.peerId,
    username,
    source: data.source,
  });
}

function handleProducerClosed(data) {
  if (!data) return;

  for (const [consumerId, metadata] of remoteConsumers) {
    const matchesProducer =
      metadata.producerId === data.producerId;

    const matchesConsumer =
      data.consumerId && consumerId === data.consumerId;

    if (matchesProducer || matchesConsumer) {
      notifyRemoteTrackClosed(metadata.consumer);
    }
  }
}

function handlePeerLeft({ peerId } = {}) {
  if (!peerId) return;

  for (const [consumerId, metadata] of remoteConsumers) {
    if (metadata.peerId === peerId) {
      notifyRemoteTrackClosed(metadata.consumer);
    }
  }

  peerInfo.delete(peerId);
  callbacks.onPeerLeft?.({ peerId });
}

function toPeerInfo(data = {}) {
  return {
    username: data.username || "Participant",
    email: data.email || "",
    profileImageUrl: data.profileImageUrl || "",
    isHost: data.isHost === true,
    isMicOn: data.isMicOn === true,
    isCameraOn: data.isCameraOn === true,
    isPresenting: data.isPresenting === true,
  };
}

function connectionLost(reason) {
  if (leaving) return;
  console.warn("Connection lost:", reason);

  // Disconnect first so the cleanup in Room.jsx doesn't wait on a dead socket.
  socket?.disconnect();
  callbacks.onConnectionLost?.(reason);
}

// Compare my consumers with what the server says exists, and fix the difference.
async function syncProducers() {
  if (syncing || !recvTransport || !device || leaving) return;
  syncing = true;

  // Only consumers that existed before the request can be judged "gone".
  const before = [...remoteConsumers.values()];

  try {
    const response = await emitAck("getProducers");
    const list = response.producers || [];
    const liveIds = new Set(list.map((item) => item.producerId));

    await Promise.all(
      list.map((item) => {
        peerInfo.set(item.peerId, toPeerInfo(item));
        return consumeRemoteProducer({
          producerId: item.producerId,
          peerId: item.peerId,
          username: item.username,
          source: item.source,
        });
      })
    );

    for (const metadata of before) {
      if (!liveIds.has(metadata.producerId)) {
        metadata.consumer.close();
        notifyRemoteTrackClosed(metadata.consumer);
      }
    }
  } catch (error) {
    console.warn("Producer sync failed:", error.message);
  } finally {
    syncing = false;
  }
}

// Runs every 10 seconds: re-sync, and rejoin if a transport stays broken.
function healthCheck() {
  if (leaving) return;

  const bad = [sendTransport, recvTransport].filter(
    (t) => t && (t.connectionState === "failed" || t.connectionState === "disconnected")
  );
  unhealthyChecks = bad.length ? unhealthyChecks + 1 : 0;

  // Last resort only: broken for a full minute despite ICE restarts.
  if (unhealthyChecks >= 6) {
    connectionLost("transport stayed unhealthy");
    return;
  }

  bad.forEach(restartIce); // keep trying to repair it in place
  syncProducers();
}

function registerSocketListeners() {
  socket.on("newProducer", handleNewProducer);
  socket.on("producerClosed", handleProducerClosed);
  socket.on("peerLeft", handlePeerLeft);

  socket.on("peerJoined", (data) => {
    if (data?.peerId) {
      peerInfo.set(data.peerId, toPeerInfo(data));
    }

    callbacks.onPeerJoined?.(data);
  });

  socket.on("peerUpdated", (data) => {
    if (data?.peerId) {
      peerInfo.set(data.peerId, toPeerInfo(data));
    }

    callbacks.onPeerUpdated?.(data);
  });

  socket.on("serverStateUpdated", (data) => {
    callbacks.onServerStateUpdated?.(data);
  });

  socket.on("consumerClosed", (data) => {
    if (!data) return;

    for (const [consumerId, metadata] of remoteConsumers) {
      if (
        consumerId === data.consumerId ||
        metadata.producerId === data.producerId
      ) {
        notifyRemoteTrackClosed(metadata.consumer);
      }
    }
  });

  socket.on("connect_error", (error) => {
    console.error("Signaling connection error:", error.message);
  });

  socket.on("disconnect", (reason) => {
    if (reason !== "io client disconnect") connectionLost(reason);
  });

  socket.on("newMessage", (data) => {
    callbacks.onMessage?.(data);
  });

  socket.on("newReaction", (data) => {
    callbacks.onReaction?.(data);
  });
}

export async function joinConference({
  username,
  isHost,
  isMicOn,
  isCameraOn,
  localStream,
  onRemoteTrack,
  onRemoteTrackClosed,
  onPeerJoined,
  onPeerLeft,
  onPeerUpdated,
  onServerStateUpdated,
  onConnectionLost,
  onMessage,
  onReaction,
}) {
  if (joining) {
    throw new Error("Already joining the conference.");
  }

  if (socket?.connected && device && sendTransport && recvTransport) {
    return;
  }

  joining = true;
  leaving = false;

  callbacks = {
    onRemoteTrack,
    onRemoteTrackClosed,
    onPeerJoined,
    onPeerLeft,
    onPeerUpdated,
    onServerStateUpdated,
    onConnectionLost,
    onMessage,
    onReaction,
  };

  try {
    socket = io(SERVER_URL, {
      autoConnect: false,
      reconnection: false,
      transports: ["websocket"],
      timeout: 10000,
    });

    registerSocketListeners();

    await new Promise((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("connect_error", reject);
      socket.connect();
    });

    console.log("Connected to signaling server:", socket.id);

    const joinResponse = await emitAck("joinRoom", {
      username: username?.trim() || "Participant",
      clientId: CLIENT_ID,
      isHost: !!isHost,
      isMicOn: !!isMicOn,
      isCameraOn: !!isCameraOn,
    });

    const roomData = getPayload(joinResponse);

    if (!roomData?.routerRtpCapabilities) {
      throw new Error("Server did not return router RTP capabilities.");
    }

    callbacks.onServerStateUpdated?.(roomData.serverState);

    (roomData.messages || []).forEach((m) => callbacks.onMessage?.(m));

    device = new Device();

    await device.load({
      routerRtpCapabilities: roomData.routerRtpCapabilities,
    });

    // Remember existing participants before consuming their producers.
    const existingPeers = roomData.peers || [];

    for (const peer of existingPeers) {
      peerInfo.set(peer.peerId, toPeerInfo(peer));
    }

    sendTransport = await createWebRtcTransport("send");
    recvTransport = await createWebRtcTransport("recv");

    // Publish local audio and video.
    await publishLocalTracks(localStream);

    // Consume producers that existed before we joined.
    await Promise.all(
      existingPeers.flatMap((peer) =>
        (peer.producers || []).map((producer) =>
          consumeRemoteProducer({
            producerId: producer.producerId,
            peerId: peer.peerId,
            username: peer.username,
            source: producer.source,
          })
        )
      )
    );

    // Catch anything that appeared while I was still setting up.
    unhealthyChecks = 0;
    await syncProducers();
    clearInterval(syncTimer);
    syncTimer = setInterval(healthCheck, 10000);

    console.log("Joined DC Conference Call.");
  } catch (error) {
    console.error("Unable to join conference:", error);

    await leaveConference();

    throw error;
  } finally {
    joining = false;
  }
}

export async function setProducerEnabled(kind, enabled) {
  const producer = [...localProducers.values()].find(
    (item) => item.kind === kind && !item.closed
  );

  if (!producer) return;

  try {
    await emitAck(enabled ? "resumeProducer" : "pauseProducer", {
      producerId: producer.id,
    });
  } catch (error) {
    console.error(`Unable to update ${kind} producer:`, error);
  }
}

export async function updatePeerState(state) {
  await emitAck("updatePeerState", state);
}

export async function updateServerState(state) {
  await emitAck("setServerState", state);
}

export async function startScreenShare(onStopped) {
  if (!sendTransport) throw new Error("Not connected.");

  // Ask the browser first, so the click is still a valid user gesture.
  // The audio track only exists if the user ticks "share audio" in the picker.
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true,
  });
  const videoTrack = stream.getVideoTracks()[0];

  try {
    await emitAck("startPresenting");

    // One producer per track (video, and audio if available).
    for (const track of stream.getTracks()) {
      const producer = await sendTransport.produce({
        track,
        appData: { source: "screen" },
      });
      screenProducers.push(producer);
    }
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    screenProducers.forEach((producer) => producer.close());
    screenProducers = [];
    await emitAck("stopPresenting").catch(() => { });
    throw error;
  }

  // Runs when the user clicks the browser's own "Stop sharing" button.
  videoTrack.onended = async () => {
    await stopScreenShare();
    onStopped?.();
  };

  // Room.jsx uses this for the presenter's own tile.
  return stream;
}

export async function stopScreenShare() {
  if (screenProducers.length === 0) return;

  const producers = screenProducers;
  screenProducers = [];

  producers.forEach((producer) => {
    producer.track?.stop();
    producer.close();
  });

  await emitAck("stopPresenting").catch(console.error);
}

export async function changeScreenShare(onStopped) {
  if (screenProducers.length === 0) throw new Error("Not presenting.");

  // If the user cancels the picker this throws, and the current share continues untouched.
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true,
  });
  const newVideo = stream.getVideoTracks()[0];
  const newAudio = stream.getAudioTracks()[0];

  const oldVideo = screenProducers.find((p) => p.kind === "video");
  const oldAudio = screenProducers.find((p) => p.kind === "audio");

  try {
    // Video: swap the track on the same producer (no stop, no new tile).
    const oldVideoTrack = oldVideo.track;
    await oldVideo.replaceTrack({ track: newVideo });
    oldVideoTrack.onended = null;
    oldVideoTrack.stop();

    // Audio: depends on whether the old and new shares have audio.
    if (oldAudio && newAudio) {
      const oldAudioTrack = oldAudio.track;
      await oldAudio.replaceTrack({ track: newAudio });
      oldAudioTrack.stop();
    } else if (oldAudio) {
      oldAudio.track?.stop();
      oldAudio.close();
      screenProducers = screenProducers.filter((p) => p !== oldAudio);
    } else if (newAudio) {
      const producer = await sendTransport.produce({
        track: newAudio,
        appData: { source: "screen" },
      });
      screenProducers.push(producer);
    }
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }

  // The browser's "Stop sharing" bar now applies to the new screen.
  newVideo.onended = async () => {
    await stopScreenShare();
    onStopped?.();
  };

  return stream;
}

export async function leaveConference() {
  if (leaving) return;

  leaving = true;

  clearInterval(syncTimer);
  syncTimer = null;
  consuming.clear();

  try {
    if (socket?.connected) {
      try {
        await emitAck("leaveRoom");
      } catch (error) {
        console.warn("Could not signal leaveRoom:", error.message);
      }
    }

    for (const { consumer } of remoteConsumers.values()) {
      try {
        consumer.close();
      } catch { }
    }

    screenProducers.forEach((producer) => producer.track?.stop());
    screenProducers = [];

    for (const producer of localProducers.values()) {
      try {
        producer.close();
      } catch { }
    }

    remoteConsumers.clear();
    localProducers.clear();
    peerInfo.clear();

    try {
      sendTransport?.close();
    } catch { }

    try {
      recvTransport?.close();
    } catch { }

    sendTransport = null;
    recvTransport = null;
    device = null;

    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
    }
  } finally {
    callbacks = {};
    leaving = false;
  }
}

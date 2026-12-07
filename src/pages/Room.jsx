import React, { useContext, useRef, useEffect, useState } from 'react';
import UserContext from '../contexts/UserContext';
import MicContext from '../contexts/MicContext';
import CameraContext from '../contexts/CameraContext';
import MyStreamContext from '../contexts/MyStreamContext';
import { IoMdMic } from "react-icons/io";
import { IoMdMicOff } from "react-icons/io";
import { BsCameraVideoFill } from "react-icons/bs";
import { BsCameraVideoOffFill } from "react-icons/bs";
import { IoMdSettings } from "react-icons/io";
import { MdCallEnd } from "react-icons/md";
import { useNavigate } from 'react-router-dom';
import { LuScreenShare } from "react-icons/lu";
import { FaUserCog } from "react-icons/fa";
import SocketContext from '../contexts/SocketContext';
import VideoCard from '../components/VideoCard';
import {
  joinConference,
  leaveConference,
  replaceLocalTrack,
  updatePeerState,
  updateServerState,
  startScreenShare,
  stopScreenShare,
  changeScreenShare,
  sendMessage,
  sendReaction,
} from "../modules/sfu";
import HostContext from '../contexts/HostContext';
import { BsFullscreen, BsFullscreenExit } from "react-icons/bs";
import { FaUsers } from "react-icons/fa";
import { LuMessageSquareText } from "react-icons/lu";
import { IoMdSend } from "react-icons/io";
import { FaSmile } from "react-icons/fa";
import { Emoji } from "animated-fluent-emojis/react";
import "animated-fluent-emojis/style.css";
import { IoIosMore } from "react-icons/io";
import { HiMiniSpeakerWave, HiMiniSpeakerXMark } from "react-icons/hi2";
import { isMobile } from "react-device-detect";

// Presentation layout settings (change these to tune the layout)
const PRESENTATION_SIZE = "65%";   // share of screen taken by the presentation tile
const MAX_TILES_LANDSCAPE = 8;     // 4 rows x 2 columns beside the presentation
const MAX_TILES_PORTRAIT = 4;      // 2 rows x 2 columns under the presentation

const REACTIONS = [
  { id: "sparklingheart", char: "❤️" },
  { id: "yes", char: "👍" },
  { id: "1f389_partypopper", char: "🎉" },
  { id: "clappinghands", char: "👏" },
  { id: "handshake", char: "🤝" },
  { id: "cwl", char: "😂" },
  { id: "praying", char: "🙏" },
  { id: "surprised", char: "😲" },
];

function Room() {

  const { username, setUsername } = useContext(UserContext);
  const { isMicOn, setIsMicOn } = useContext(MicContext);
  const { isCameraOn, setIsCameraOn } = useContext(CameraContext);
  const { myStream, setMyStream } = useContext(MyStreamContext);
  const { isHost, setIsHost } = useContext(HostContext);

  const [remoteTracks, setRemoteTracks] = useState([]);
  const [connectionError, setConnectionError] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [audioInputs, setAudioInputs] = useState([]);
  const [audioOutputs, setAudioOutputs] = useState([]);
  const [videoInputs, setVideoInputs] = useState([]);

  const [selectedMicId, setSelectedMicId] = useState("");
  const [selectedSpeakerId, setSelectedSpeakerId] = useState("");
  const [selectedCameraId, setSelectedCameraId] = useState("");

  const [deviceError, setDeviceError] = useState("");

  const [isHostControlsOpen, setIsHostControlsOpen] = useState(false);

  const [serverState, setServerState] = useState(null);
  const [isSharing, setIsSharing] = useState(false);
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);
  const shareMenuRef = useRef(null);
  const [screenStream, setScreenStream] = useState(null);

  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);

  const [gridCols, setGridCols] = useState([1, 1, 2, 2, 2, 3, 3, 3, 4, 3, 4]);
  const [gridRows, setGridRows] = useState([1, 1, 1, 2, 2, 2, 2, 3, 2, 3, 3]);

  const [gridMobileCols, setMobileGridCols] = useState([1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2]);
  const [gridMobileRows, setMobileGridRows] = useState([1, 1, 2, 3, 4, 3, 3, 4, 4, 4, 4]);

  const presentationRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewerFull, setViewerFull] = useState(false);
  const [isAppFullscreen, setIsAppFullscreen] = useState(
    () => document.fullscreenElement === document.documentElement
  );

  const [reconnectKey, setReconnectKey] = useState(0);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef(null);

  // Retry with a growing delay: 1s, 2s, 4s, 8s, then every 10s.
  const scheduleReconnect = () => {
    if (retryTimerRef.current) return;

    setIsReconnecting(true);
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      setReconnectKey((key) => key + 1);
    }, Math.max(3000, Math.min(1000 * 2 ** retryCountRef.current, 10000)) + Math.random() * 3000);
    retryCountRef.current++;
  };

  const [isMessagesOpen, setIsMessagesOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (isMessagesOpen) messagesEndRef.current?.scrollIntoView();
  }, [messages, isMessagesOpen]);

  const handleSendMessage = (event) => {
    event.preventDefault();
    const text = messageText.trim();
    if (!text) return;
    sendMessage(text).catch(console.error);
    setMessageText("");
  };

  const [isReactionMenuOpen, setIsReactionMenuOpen] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState([]);
  const reactionMenuRef = useRef(null);

  // Close the menu when clicking outside it.
  useEffect(() => {
    const onMouseDown = (event) => {
      if (reactionMenuRef.current && !reactionMenuRef.current.contains(event.target)) {
        setIsReactionMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  const handleReaction = (emojiId) => {
    // setIsReactionMenuOpen(false);
    sendReaction(emojiId).catch(console.error);
  };

  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const moreMenuRef = useRef(null);

  const [isPortrait, setIsPortrait] = useState(
    () => window.matchMedia("(orientation: portrait)").matches
  );

  useEffect(() => {
    const query = window.matchMedia("(orientation: portrait)");
    const onChange = (event) => setIsPortrait(event.matches);

    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const compactControls = isPortrait; // phones: short bar + "More" menu
  const btn = "text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950";

  useEffect(() => {
    const onMouseDown = (event) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target)) {
        setIsMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  useEffect(() => () => clearTimeout(retryTimerRef.current), []);

  useEffect(() => {
    const onMouseDown = (event) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(event.target)) {
        setIsShareMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  useEffect(() => {
    const onChange = () => {
      const el = document.fullscreenElement;
      const active = !!el && el === presentationRef.current; // changed
      setIsFullscreen(active);
      setIsAppFullscreen(el === document.documentElement);
      if (!active) setViewerFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const handleFullscreenToggle = () => {
    const tileIsFullscreen = document.fullscreenElement === presentationRef.current;

    if (viewerFull || tileIsFullscreen) {
      setViewerFull(false);
      if (tileIsFullscreen) document.exitFullscreen();
    } else {
      presentationRef.current?.requestFullscreen().catch(console.error);
    }
  };  

  // const index = Math.min(remoteTracks.length, gridCols.length - 1);
  // const index = Math.min(remoteTracks.length + (isSharing ? 1 : 0), gridCols.length - 1);

  // The presentation (remote screen, or my own) is kept out of the normal grid.
  const isScreenTile = (participant) => participant.peerId.endsWith("-screen");
  const remoteScreen = remoteTracks.find(isScreenTile);

  const presentation = remoteScreen
    ? { username: remoteScreen.username, stream: remoteScreen.stream, isLocal: false }
    : isSharing && screenStream
      ? { username: `${username}'s screen`, stream: screenStream, isLocal: true }
      : null;

  // When someone else starts presenting, open the presentation full screen for me.
  const hasRemoteScreen = !!remoteScreen;

  useEffect(() => {
    if (hasRemoteScreen) {
      setViewerFull(true); // always works (CSS)
      presentationRef.current?.requestFullscreen().catch(() => { }); // real fullscreen if the browser allows
    } else {
      setViewerFull(false);
    }
  }, [hasRemoteScreen]);

  const localTile = (
    <VideoCard
      key="local"
      username={username}
      stream={myStream}
      isLocal={true}
      isMicOn={isMicOn}
      isCameraOn={isCameraOn}
    />
  );

  const remoteTiles = remoteTracks
    .filter((participant) => !isScreenTile(participant))
    .map((participant) => (
      <VideoCard
        key={participant.peerId}
        username={participant.username}
        stream={participant.stream}
        isMicOn={participant.isMicOn}
        isCameraOn={participant.isCameraOn}
        speakerOff={!isSpeakerOn}
      />
    ));

  const participants = [
    { id: "local", name: `${username} (You)`, initial: username[0] },
    ...remoteTracks
      .filter((p) => !isScreenTile(p))
      .map((p) => ({ id: p.peerId, name: p.username, initial: p.username[0] })),
  ];

  // With a presentation my tile goes first so it's never one of the hidden ones.
  const allTiles = presentation ? [localTile, ...remoteTiles] : [...remoteTiles, localTile];

  const maxTiles = presentation
    ? (isPortrait ? MAX_TILES_PORTRAIT : MAX_TILES_LANDSCAPE)
    : allTiles.length;

  // Over the limit: show (max - 1) tiles and use the last slot for "+N".
  const overflow = presentation && allTiles.length > maxTiles;
  const shownCount = overflow ? maxTiles - 1 : maxTiles;

  const visibleTiles = allTiles.slice(0, shownCount);
  const hiddenTiles = allTiles.slice(shownCount);

  const moreTile = overflow ? (
    <div
      key="more"
      onClick={() => setIsParticipantsOpen(true)}
      className="w-full h-full min-w-0 min-h-0 aspect-video rounded bg-gray-500 text-white flex items-center justify-center text-xl sm:text-3xl font-bold hover:cursor-pointer hover:bg-gray-600"
    >
      +{hiddenTiles.length} Others
    </div>
  ) : null;

  // Grid size (the +N tile takes one slot)
  const gridCount = visibleTiles.length + (overflow ? 1 : 0);
  let cols, rows;
  if (presentation && isPortrait) {
    cols = gridCount > 1 ? 2 : 1;
    rows = Math.ceil(gridCount / cols);
  } else if (presentation) {
    cols = gridCount <= 2 ? 1 : 2;
    rows = Math.ceil(gridCount / cols);
  } else {
    const count = Math.min(gridCount, gridCols.length - 1);
    cols = isPortrait ? gridMobileCols[count] : gridCols[count];
    rows = isPortrait ? gridMobileRows[count] : gridRows[count];
  }

  const navigate = useNavigate();

  const socket = useContext(SocketContext);

  const videoRef = useRef(null);

  let stream;

  // if username is not there redirect to /lobby
  useEffect(() => {
    if (!username) {
      navigate('/lobby');
    }
  }, []);

  async function startCamera() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });

      setMyStream(stream);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      // Apply the current mic and camera settings
      stream.getVideoTracks().forEach((track) => {
        track.enabled = isCameraOn;
      });

      stream.getAudioTracks().forEach((track) => {
        track.enabled = isMicOn;
      });

    } catch (error) {
      console.error("Camera or microphone access failed:", error);
    }
  }

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = myStream;
    }
    if (myStream) {
      myStream.getVideoTracks().forEach((track) => {
        track.enabled = isCameraOn;
      });
      myStream.getAudioTracks().forEach((track) => {
        track.enabled = isMicOn;
      });
    }
  }, [myStream, isCameraOn, isMicOn]);

  const handleMicToggle = () => {
    const newState = !isMicOn;
    if (newState && !isHost && !serverState?.canTurnOnAudio) return;
    setIsMicOn(newState);
    updatePeerState({ isMicOn: newState }).catch(console.error);
  }

  const handleCameraToggle = () => {
    const newState = !isCameraOn;
    if (newState && !isHost && !serverState?.canTurnOnCamera) return;
    setIsCameraOn(newState);

    // Toggle the existing camera track instead of
    // creating a new MediaStream.
    myStream?.getVideoTracks().forEach((track) => {
      track.enabled = newState;
    });

    updatePeerState({ isCameraOn: newState }).catch(console.error);
  };

  const handlePresentToggle = async () => {
    try {
      if (isSharing) {
        await stopScreenShare();
        setIsSharing(false);
        setScreenStream(null);
      } else {
        const stream = await startScreenShare(() => {
          setIsSharing(false);
          setScreenStream(null);
        });
        setScreenStream(stream);
        setIsSharing(true);
      }
    } catch (error) {
      console.error("Screen share failed:", error);
    }
  };

  const handleShareSomethingElse = async () => {
    setIsShareMenuOpen(false);
    try {
      const stream = await changeScreenShare(() => {
        setIsSharing(false);
        setScreenStream(null);
      });
      setScreenStream(stream); // my own presentation tile shows the new screen
    } catch (error) {
      console.error("Changing screen failed:", error);
    }
  };

  const handleEndPresentation = async () => {
    setIsShareMenuOpen(false);
    await stopScreenShare();
    setIsSharing(false);
    setScreenStream(null);
  };

  const handleCallEnd = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => { });
    }
    // A full page load of "/" refreshes the whole app and releases the camera and mic.
    window.location.href = "/";
  };

  useEffect(() => {
    if (!myStream) return;

    let mounted = true;

    async function startCall() {
      if (myStream.getTracks().some((t) => t.readyState === "ended")) {
        const fresh = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        fresh.getVideoTracks().forEach((t) => (t.enabled = isCameraOn));
        fresh.getAudioTracks().forEach((t) => (t.enabled = isMicOn));
        setMyStream(fresh); // re-runs this effect with the fresh stream
        return;
      }
      setRemoteTracks([]);
      try {
        await joinConference({
          username,
          isHost,
          isMicOn,
          isCameraOn,
          localStream: myStream,

          // Called whenever a remote audio/video track is consumed.
          onRemoteTrack: ({ peerId, username, track, isMicOn, isCameraOn, isPresenting }) => {
            if (!mounted) return;

            console.log("remote track", peerId, { isMicOn, isCameraOn, isPresenting });

            setRemoteTracks((previous) => {
              const existing = previous.find(
                (participant) => participant.peerId === peerId
              );

              if (existing) {
                // Add this participant's audio/video track to their stream.
                existing.stream.addTrack(track);

                return previous.map((participant) =>
                  participant.peerId === peerId
                    ? { ...participant, stream: existing.stream }
                    : participant
                );
              }

              return [
                ...previous,
                {
                  peerId,
                  username: username || "Participant",
                  stream: new MediaStream([track]),
                  isMicOn,
                  isCameraOn,
                  isPresenting,
                },
              ];
            });
          },

          // Called when a remote track/consumer closes.
          onRemoteTrackClosed: ({ peerId, track }) => {
            if (!mounted) return;

            setRemoteTracks((previous) =>
              previous
                .map((participant) => {
                  if (participant.peerId !== peerId) {
                    return participant;
                  }

                  const remainingTracks =
                    participant.stream
                      .getTracks()
                      .filter((item) => item.id !== track?.id);

                  return {
                    ...participant,
                    stream: new MediaStream(remainingTracks),
                  };
                })
                .filter(
                  (participant) =>
                    participant.stream.getTracks().length > 0
                )
            );
          },

          // Called when a participant leaves the room.
          onPeerLeft: ({ peerId }) => {
            if (!mounted) return;

            setRemoteTracks((previous) =>
              previous.filter(
                (participant) => participant.peerId !== peerId
              )
            );
          },

          // Called when a participant toggles mic/camera/presenting.
          onPeerUpdated: ({ peerId, isMicOn, isCameraOn, isPresenting }) => {
            if (!mounted) return;

            setRemoteTracks((previous) =>
              previous.map((participant) =>
                participant.peerId === peerId
                  ? { ...participant, isMicOn, isCameraOn, isPresenting }
                  : participant
              )
            );
          },

          onServerStateUpdated: (state) => {
            if (!mounted) return;
            setServerState({ ...state });
          },

          onConnectionLost: () => {
            if (!mounted) return;
            // My screen share can't survive a rejoin.
            setIsSharing(false);
            setScreenStream(null);
            scheduleReconnect();
          },

          onMessage: (message) => {
            if (!mounted) return;
            setMessages((previous) =>
              previous.some((m) => m.id === message.id) ? previous : [...previous, message]
            );
          },

          onReaction: (reaction) => {
            if (!mounted) return;

            // Random horizontal position (10% to 90% of the screen width).
            const item = { ...reaction, left: 10 + Math.random() * 80 };
            setFloatingReactions((previous) => [...previous, item]);

            // Remove it after the animation ends.
            setTimeout(() => {
              setFloatingReactions((previous) => previous.filter((r) => r.id !== item.id));
            }, 4000);
          },
        });

        if (mounted) {
          retryCountRef.current = 0;
          setIsReconnecting(false);
        }

      } catch (error) {
        console.error("Unable to join conference:", error);
        if (!mounted) return;

        if (error.message.includes("not started")) {
          navigate('/waitingRoom');
          return;
        }

        if (retryCountRef.current >= 15) {
          alert("Could not reconnect. Please join again.");
          navigate('/lobby');
          return;
        }

        scheduleReconnect();
      }
    }

    startCall();

    return () => {
      mounted = false;
      leaveConference();
    };
  }, [username, myStream, reconnectKey]);

  // Load available camera, microphone, and speaker devices
  const refreshDevices = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();

      setAudioInputs(devices.filter((d) => d.kind === "audioinput"));
      setAudioOutputs(devices.filter((d) => d.kind === "audiooutput"));
      setVideoInputs(devices.filter((d) => d.kind === "videoinput"));
    } catch (error) {
      console.error("Could not load devices:", error);
    }
  };

  useEffect(() => {
    let active = true;

    const loadDevices = async () => {
      try {
        await refreshDevices();

        if (!active) return;

        const devices = await navigator.mediaDevices.enumerateDevices();

        setSelectedCameraId(
          myStream?.getVideoTracks()[0]?.getSettings().deviceId ||
          devices.find((d) => d.kind === "videoinput")?.deviceId ||
          ""
        );

        setSelectedMicId(
          myStream?.getAudioTracks()[0]?.getSettings().deviceId ||
          devices.find((d) => d.kind === "audioinput")?.deviceId ||
          ""
        );

        const savedSpeaker = localStorage.getItem("speakerDeviceId");
        const validSpeaker = devices.find(
          (d) => d.kind === "audiooutput" && d.deviceId === savedSpeaker
        );

        setSelectedSpeakerId(
          validSpeaker?.deviceId ||
          devices.find((d) => d.kind === "audiooutput")?.deviceId ||
          ""
        );
      } catch (error) {
        console.error("Device loading failed:", error);
      }
    };

    loadDevices();

    return () => {
      active = false;
    };
  }, [myStream]);

  useEffect(() => {
    if (!serverState || isHost) return;
    if (!serverState.canTurnOnAudio) setIsMicOn(false);
    if (!serverState.canTurnOnCamera) setIsCameraOn(false);
  }, [serverState, isHost]);

  // Switch microphone
  const handleMicChange = async (deviceId) => {
    let newStream;

    try {
      newStream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId } },
        video: false,
      });

      const newTrack = newStream.getAudioTracks()[0];

      if (!newTrack) {
        throw new Error("No microphone track was created.");
      }

      newTrack.enabled = isMicOn;

      // Update the mediasoup producer as well as the local stream
      await replaceLocalTrack("audio", newTrack);

      const updatedStream = new MediaStream([
        ...(myStream?.getVideoTracks() || []),
        newTrack,
      ]);

      myStream?.getAudioTracks().forEach((track) => track.stop());

      setMyStream(updatedStream);
      setSelectedMicId(deviceId);
      setDeviceError("");
      await refreshDevices();
    } catch (error) {
      newStream?.getTracks().forEach((track) => track.stop());
      console.error("Microphone switch failed:", error);
      setDeviceError("Could not switch microphone. Check its permissions.");
    }
  };

  // Switch camera
  const handleCameraChange = async (deviceId) => {
    let newStream;

    try {
      newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });

      const newTrack = newStream.getVideoTracks()[0];

      if (!newTrack) {
        throw new Error("No camera track was created.");
      }

      newTrack.enabled = isCameraOn;

      // Update the mediasoup producer as well as the local stream
      await replaceLocalTrack("video", newTrack);

      const updatedStream = new MediaStream([
        newTrack,
        ...(myStream?.getAudioTracks() || []),
      ]);

      myStream?.getVideoTracks().forEach((track) => track.stop());

      setMyStream(updatedStream);
      setSelectedCameraId(deviceId);
      setDeviceError("");
      await refreshDevices();
    } catch (error) {
      newStream?.getTracks().forEach((track) => track.stop());
      console.error("Camera switch failed:", error);
      setDeviceError("Could not switch camera. Check its permissions.");
    }
  };

  // Switch speaker output
  const handleSpeakerChange = async (deviceId) => {
    try {
      const mediaElements = document.querySelectorAll("video, audio");

      for (const element of mediaElements) {
        if (typeof element.setSinkId === "function") {
          await element.setSinkId(deviceId);
        }
      }

      setSelectedSpeakerId(deviceId);
      localStorage.setItem("speakerDeviceId", deviceId);
      setDeviceError("");
    } catch (error) {
      console.error("Speaker switch failed:", error);
      setDeviceError("Could not switch speaker on this browser.");
    }
  };

  return (
    <div className='w-dvw h-dvh flex flex-col bg-gray-900'>
      {isReconnecting && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 bg-yellow-400 text-black px-4 py-2 rounded shadow">
          Connection lost. Reconnecting...
        </div>
      )}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-40">
        {floatingReactions.map((reaction) => (
          <div
            key={reaction.id}
            className="reaction-float absolute bottom-0 flex flex-col items-center -translate-x-1/2"
            style={{ left: `${reaction.left}%` }}
          >
            <Emoji id={reaction.emojiId} size={56} playing={true} />
            <span className="mt-1 px-2 py-0.5 text-xs sm:text-sm text-white bg-black/50 rounded-full max-w-32 truncate">
              {reaction.username}
            </span>
          </div>
        ))}
      </div>
      {/* <div className='flex-1 min-h-0 min-w-0 relative p-2 md:px-30 bg-blue-950'>
        <div className="w-full h-full relative min-h-0 min-w-0 overflow-hidden grid gap-2"
          style={{
            gridTemplateColumns: `repeat(${window.innerWidth < 640
              ? gridMobileCols[index + 1]
              : gridCols[index + 1]
              }, minmax(0, 1fr))`,

            gridTemplateRows: `repeat(${window.innerWidth < 640
              ? gridMobileRows[index + 1]
              : gridRows[index + 1]
              }, minmax(0, 1fr))`,
          }}
        >
          {remoteTracks.map((participant) => (
            <VideoCard
              key={participant.peerId}
              username={participant.username}
              stream={participant.stream}
              isMicOn={participant.isMicOn}
              isCameraOn={participant.isCameraOn}
              isScreen={participant.peerId.endsWith("-screen")}
            />
          ))}
          <VideoCard
            key={"local"}
            username={username}
            stream={myStream}
            isLocal={true}
            isMicOn={isMicOn}
            isCameraOn={isCameraOn}
          />
          {isSharing && screenStream && (
            <VideoCard
              key={"local-screen"}
              username={`${username}'s screen`}
              stream={screenStream}
              isLocal={true}
              isMicOn={true}
              isCameraOn={true}
              isScreen={true}
            />
          )}
        </div>
        <div className='w-64 h-36 absolute bottom-2 right-2 rounded'>
          {
            isCameraOn ?
              <video ref={videoRef} autoPlay muted className='w-full h-full object-cover rounded'></video> :
              <div className='w-full h-full bg-gray-500 flex justify-center items-center text-3xl rounded'><div className='bg-gray-300 rounded-full w-20 h-20 text-center flex justify-center items-center text-4xl'>{username[0]?.toUpperCase()}</div></div>
          }
          <div className='absolute bottom-2 left-2 flex items-center text-white'>
            {isMicOn ? <></> : <IoMdMicOff className='text-red-500' />}
            <p>{username}</p>
          </div>
        </div>
      </div> */}
      <div
        className={`flex-1 min-h-0 min-w-0 p-2 bg-blue-950 flex gap-2 ${presentation
          ? (isPortrait ? "flex-col" : "flex-row")
          : ""
          }`}
      >
        {presentation && (
          <div
            ref={presentationRef}
            className={`bg-black min-h-0 min-w-0 shrink-0 ${viewerFull ? "fixed inset-0 z-40" : "relative"}`}
            style={viewerFull ? {} : isPortrait
              ? { height: PRESENTATION_SIZE, width: "100%" }
              : { width: PRESENTATION_SIZE, height: "100%" }}
          >
            <VideoCard
              key="presentation"
              username={presentation.username}
              stream={presentation.stream}
              isLocal={presentation.isLocal}
              isMicOn={true}
              isCameraOn={true}
              isScreen={true}
              speakerOff={!isSpeakerOn}
            />

            <button
              type="button"
              title={isFullscreen ? "Exit full screen" : "Full screen"}
              onClick={handleFullscreenToggle}
              className="absolute bottom-2 right-2 z-10 p-2 text-sm bg-black/50 text-white rounded hover:cursor-pointer hover:bg-black/80"
            >
              {isFullscreen || viewerFull ? <BsFullscreenExit /> : <BsFullscreen />}
            </button>
          </div>
        )}

        <div
          className={`min-h-0 min-w-0 overflow-hidden grid gap-2 ${presentation ? "flex-1" : "w-full h-full"}`}
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
        >
          {visibleTiles}
          {moreTile}
        </div>

        {/* Extra tiles stay mounted but hidden, so their audio keeps playing. */}
        <div className="hidden">{hiddenTiles}</div>
      </div>
      {/* <div className='w-full h-16 flex justify-center my-2'>
        <div className='flex justify-center gap-5 bg-gray-300 p-3 rounded'> */}
      <div className='w-full h-16 shrink-0 flex justify-center my-2'>
        <div className='flex justify-center gap-2 sm:gap-5 bg-gray-300 p-3 rounded'>
          <button title="Microphone" disabled={!isHost && !serverState?.canTurnOnAudio} className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950 disabled:cursor-not-allowed' onClick={handleMicToggle}>{!isMicOn ? <IoMdMicOff /> : <IoMdMic />}</button>
          <button title="Camera" disabled={!isHost && !serverState?.canTurnOnCamera} className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950 disabled:cursor-not-allowed' onClick={handleCameraToggle}>{!isCameraOn ? <BsCameraVideoOffFill /> : <BsCameraVideoFill />}</button>
          <div ref={reactionMenuRef} className="relative">
            <button
              type="button"
              title="Reactions"
              onClick={() => setIsReactionMenuOpen((open) => !open)}
              className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950'
            >
              <FaSmile />
            </button>

            {isReactionMenuOpen && (
              <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 flex gap-1 bg-white rounded-lg shadow-lg border border-gray-200 p-2 z-50">
                {REACTIONS.map((reaction) => (
                  <button
                    key={reaction.id}
                    type="button"
                    onClick={() => handleReaction(reaction.id)}
                    className="text-2xl sm:text-3xl p-1 rounded hover:bg-gray-100 hover:cursor-pointer"
                  >
                    {reaction.char}
                  </button>
                ))}
              </div>
            )}
          </div>



          {!compactControls && (
            <>
              {/* <button title="Presentation" disabled={!isSharing && (serverState?.isPresenting || (!isHost && !serverState?.canPresent))} className={`text-2xl p-2 ${isSharing ? "bg-red-500" : "bg-blue-900"} text-white rounded hover:cursor-pointer hover:bg-blue-950 disabled:cursor-not-allowed`} onClick={handlePresentToggle}><LuScreenShare /></button> */}
              
              {!isMobile && (<div ref={shareMenuRef} className="relative">
                <button
                  title="Presentation"
                  disabled={!isSharing && (serverState?.isPresenting || (!isHost && !serverState?.canPresent))}
                  className={`text-2xl p-2 ${isSharing ? "bg-red-500" : "bg-blue-900"} text-white rounded hover:cursor-pointer hover:bg-blue-950 disabled:cursor-not-allowed`}
                  onClick={isSharing ? () => setIsShareMenuOpen((open) => !open) : handlePresentToggle}
                >
                  <LuScreenShare />
                </button>

                {isSharing && isShareMenuOpen && (
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-48 bg-white rounded-lg shadow-lg border border-gray-200 z-50 overflow-hidden">
                    <button
                      type="button"
                      onClick={handleShareSomethingElse}
                      className="w-full px-4 py-2 text-left text-sm text-gray-800 hover:bg-gray-100 hover:cursor-pointer"
                    >
                      Share Something Else
                    </button>
                    <button
                      type="button"
                      onClick={handleEndPresentation}
                      className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-gray-100 hover:cursor-pointer"
                    >
                      End Presentation
                    </button>
                  </div>
                )}
              </div>)}

              <button type="button" title="Messages" onClick={() => setIsMessagesOpen(true)} className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950'><LuMessageSquareText /></button>
              <button type="button" title="Participants" onClick={() => setIsParticipantsOpen(true)} className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950'><FaUsers /></button>
            </>
          )}

          <button type="button" title="Settings" onClick={() => setIsSettingsOpen(true)} className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950' ><IoMdSettings /></button>

          {!compactControls && isHost && (
            isHost && <button type="button" title="Host Controls" onClick={() => setIsHostControlsOpen(true)} className='text-2xl p-2 bg-blue-900 text-white rounded hover:cursor-pointer hover:bg-blue-950' ><FaUserCog /></button>
          )}

          {compactControls && (
            <div ref={moreMenuRef} className="relative">
              <button type="button" title="More" onClick={() => setIsMoreOpen((open) => !open)} className={btn}><IoIosMore /></button>

              {isMoreOpen && (
                <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 flex gap-2 bg-gray-300 p-2 rounded-lg shadow-lg z-50">
                  <button type="button" title="Messages" onClick={() => { setIsMoreOpen(false); setIsMessagesOpen(true); }} className={btn}><LuMessageSquareText /></button>
                  <button type="button" title="Participants" onClick={() => { setIsMoreOpen(false); setIsParticipantsOpen(true); }} className={btn}><FaUsers /></button>
                  <button type="button" title={isSpeakerOn ? "Mute speaker" : "Unmute speaker"} onClick={() => setIsSpeakerOn((on) => !on)} className={btn}>
                    {isSpeakerOn ? <HiMiniSpeakerWave /> : <HiMiniSpeakerXMark />}
                  </button>
                  {isHost && (
                    <button type="button" title="Host Controls" onClick={() => { setIsMoreOpen(false); setIsHostControlsOpen(true); }} className={btn}><FaUserCog /></button>
                  )}
                </div>
              )}
            </div>
          )}

          <button title="End Call" className='text-2xl p-2 bg-red-500 text-white rounded hover:cursor-pointer hover:bg-red-900' onClick={handleCallEnd}><MdCallEnd /></button>

          {isSettingsOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setIsSettingsOpen(false);
                }
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="settings-title"
                className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
              >
                <div className="mb-6 flex items-center justify-between">
                  <h2
                    id="settings-title"
                    className="text-xl font-semibold text-gray-900"
                  >
                    Device Settings
                  </h2>

                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    aria-label="Close settings"
                    className="rounded px-3 py-1 text-2xl text-gray-600 hover:bg-gray-100"
                  >
                    &times;
                  </button>
                </div>

                <div className="space-y-5">
                  {/* Camera input */}
                  <div>
                    <label className="mb-2 block font-medium text-gray-800">
                      Camera Input
                    </label>

                    <select
                      value={selectedCameraId}
                      onChange={(event) => handleCameraChange(event.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white p-3 text-gray-900 outline-none focus:border-blue-600"
                    >
                      {videoInputs.length === 0 && (
                        <option value="">No cameras found</option>
                      )}

                      {videoInputs.map((device, index) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label || `Camera ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Microphone input */}
                  <div>
                    <label className="mb-2 block font-medium text-gray-800">
                      Audio Input (Microphone)
                    </label>

                    <select
                      value={selectedMicId}
                      onChange={(event) => handleMicChange(event.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white p-3 text-gray-900 outline-none focus:border-blue-600"
                    >
                      {audioInputs.length === 0 && (
                        <option value="">No microphones found</option>
                      )}

                      {audioInputs.map((device, index) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label || `Microphone ${index + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Speaker output */}
                  <div>
                    <label className="mb-2 block font-medium text-gray-800">
                      Audio Output (Speaker)
                    </label>

                    <select
                      value={selectedSpeakerId}
                      onChange={(event) => handleSpeakerChange(event.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white p-3 text-gray-900 outline-none focus:border-blue-600"
                    >
                      {audioOutputs.length === 0 && (
                        <option value="">No speakers found</option>
                      )}

                      {audioOutputs.map((device, index) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label || `Speaker ${index + 1}`}
                        </option>
                      ))}
                    </select>

                    <p className="mt-1 text-xs text-gray-500">
                      Speaker selection depends on browser support.
                    </p>
                  </div>

                  {deviceError && (
                    <p role="alert" className="text-sm text-red-600">
                      {deviceError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="mt-6 w-full rounded-lg bg-blue-900 px-4 py-3 font-medium text-white hover:bg-blue-950"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {isMessagesOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              onMouseDown={(e) => { if (e.target === e.currentTarget) setIsMessagesOpen(false); }}
            >
              <div role="dialog" aria-modal="true" className="w-full max-w-md h-[80dvh] flex flex-col rounded-xl bg-white p-4 sm:p-6 shadow-xl">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-gray-900">Messages</h2>
                  <button type="button" onClick={() => setIsMessagesOpen(false)} aria-label="Close messages"
                    className="rounded px-3 py-1 text-2xl text-gray-600 hover:bg-gray-100">&times;</button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
                  {messages.length === 0 && (
                    <p className="text-sm text-gray-500 text-center mt-4">No messages yet.</p>
                  )}
                  {messages.map((m) => (
                    <div key={m.id} className="flex gap-3">
                      <div className="w-10 h-10 shrink-0 rounded-full bg-blue-900 text-white flex items-center justify-center text-lg">
                        {m.username[0]?.toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 truncate">{m.username}</p>
                        <p className="text-gray-700 break-words whitespace-pre-wrap">{m.text}</p>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                <form onSubmit={handleSendMessage} className="mt-4 flex gap-2">
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Type a message"
                    maxLength={500}
                    className="flex-1 min-w-0 rounded-lg border border-gray-300 bg-white p-3 text-gray-900 outline-none focus:border-blue-600"
                  />
                  <button type="submit" title="Send" className="text-2xl px-3 bg-blue-900 text-white rounded-lg hover:cursor-pointer hover:bg-blue-950">
                    <IoMdSend />
                  </button>
                </form>
              </div>
            </div>
          )}

          {isParticipantsOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              onMouseDown={(e) => { if (e.target === e.currentTarget) setIsParticipantsOpen(false); }}
            >
              <div role="dialog" aria-modal="true" className="w-full max-w-md max-h-[80dvh] flex flex-col rounded-xl bg-white p-4 sm:p-6 shadow-xl">
                <div className="mb-4 flex items-start justify-between">
                  <div>
                    <h2 className="text-xl font-semibold text-gray-900">Participants</h2>
                    <p className="text-sm text-gray-500">{participants.length} Participants</p>
                  </div>
                  <button type="button" onClick={() => setIsParticipantsOpen(false)} aria-label="Close participants"
                    className="rounded px-3 py-1 text-2xl text-gray-600 hover:bg-gray-100">&times;</button>
                </div>

                <ul className="flex-1 min-h-0 overflow-y-auto">
                  {participants.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-3 border-b border-gray-200 last:border-b-0">
                      <div className="w-10 h-10 shrink-0 rounded-full bg-blue-900 text-white flex items-center justify-center text-lg">
                        {p.initial?.toUpperCase()}
                      </div>
                      <span className="text-gray-900 truncate">{p.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {isHostControlsOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setIsHostControlsOpen(false);
                }
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="host-controls-title"
                className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
              >
                {/* Header */}
                <div className="mb-6 flex items-center justify-between">
                  <h2
                    id="host-controls-title"
                    className="text-xl font-semibold text-gray-900"
                  >
                    Host Controls
                  </h2>

                  <button
                    type="button"
                    onClick={() => setIsHostControlsOpen(false)}
                    aria-label="Close host controls"
                    className="rounded px-3 py-1 text-2xl text-gray-600 hover:bg-gray-100"
                  >
                    &times;
                  </button>
                </div>

                {/* <div className="space-y-5">

                  Allow Join
                  <div className="flex items-center justify-between gap-4">
                    <label className="font-medium text-gray-800">
                      Allow other users to join
                    </label>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowJoin}
                      onClick={() => setAllowJoin(!allowJoin)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${allowJoin ? "bg-blue-900" : "bg-gray-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${allowJoin ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                  Allow Video
                  <div className="flex items-center justify-between gap-4">
                    <label className="font-medium text-gray-800">
                      Allow other users to turn on their video
                    </label>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowVideo}
                      onClick={() => setAllowVideo(!allowVideo)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${allowVideo ? "bg-blue-900" : "bg-gray-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${allowVideo ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                  Allow Audio
                  <div className="flex items-center justify-between gap-4">
                    <label className="font-medium text-gray-800">
                      Allow other users to turn on their audio
                    </label>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowAudio}
                      onClick={() => setAllowAudio(!allowAudio)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${allowAudio ? "bg-blue-900" : "bg-gray-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${allowAudio ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                  Allow Screen Share
                  <div className="flex items-center justify-between gap-4">
                    <label className="font-medium text-gray-800">
                      Allow other users to present their screen
                    </label>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allowScreenShare}
                      onClick={() => setAllowScreenShare(!allowScreenShare)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${allowScreenShare ? "bg-blue-900" : "bg-gray-300"
                        }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${allowScreenShare ? "translate-x-6" : "translate-x-1"
                          }`}
                      />
                    </button>
                  </div>

                </div> */}

                <div className="space-y-5">
                  {[
                    ["serverStarted", "Allow other users to join"],
                    ["canTurnOnCamera", "Allow other users to turn on their video"],
                    ["canTurnOnAudio", "Allow other users to turn on their audio"],
                    ["canPresent", "Allow other users to present their screen"],
                  ].map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between gap-4">
                      <label className="font-medium text-gray-800">{label}</label>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={!!serverState?.[key]}
                        onClick={() =>
                          updateServerState({ [key]: !serverState?.[key] }).catch(console.error)
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${serverState?.[key] ? "bg-blue-900" : "bg-gray-300"}`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${serverState?.[key] ? "translate-x-6" : "translate-x-1"}`}
                        />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Done Button */}
                <button
                  type="button"
                  onClick={() => setIsHostControlsOpen(false)}
                  className="mt-6 w-full rounded-lg bg-blue-900 px-4 py-3 font-medium text-white hover:bg-blue-950"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {!viewerFull && !isFullscreen && (
        <button
          type="button"
          title={isAppFullscreen ? "Exit full screen" : "Full screen"}
          onClick={() =>
            isAppFullscreen
              ? document.exitFullscreen().catch(console.error)
              : document.documentElement.requestFullscreen().catch(console.error)
          }
          className="fixed bottom-2 right-2 z-30 p-2 text-sm bg-black/50 text-white rounded hover:cursor-pointer hover:bg-black/80"
        >
          {isAppFullscreen ? <BsFullscreenExit /> : <BsFullscreen />}
        </button>
      )}
    </div>
  )
}

export default Room;  
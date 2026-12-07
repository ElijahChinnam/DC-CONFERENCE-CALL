import React, { useState, useEffect, useRef, useContext } from "react";
import { MdOutlinePushPin } from "react-icons/md";
import { IoIosRemoveCircle } from "react-icons/io";
import HostContext from "../contexts/HostContext";
import { IoMdMicOff } from "react-icons/io";
import { isMobile } from "react-device-detect";

function VideoCard({ username, stream, isLocal = false, isMicOn = false, isCameraOn = false, isScreen = false, speakerOff = false }) {
  const videoRef = useRef(null);
  const [orientation, setOrientation] = useState(null);
  const { isHost, setIsHost } = useContext(HostContext);

  const colours = [
    { bg: "bg-red-900", circle: "bg-red-100" },
    { bg: "bg-orange-900", circle: "bg-orange-100" },
    { bg: "bg-amber-900", circle: "bg-amber-100" },
    { bg: "bg-yellow-900", circle: "bg-yellow-100" },
    { bg: "bg-lime-900", circle: "bg-lime-100" },
    { bg: "bg-green-900", circle: "bg-green-100" },
    { bg: "bg-emerald-900", circle: "bg-emerald-100" },
    { bg: "bg-teal-900", circle: "bg-teal-100" },
    { bg: "bg-cyan-900", circle: "bg-cyan-100" },
    { bg: "bg-sky-900", circle: "bg-sky-100" },
    { bg: "bg-blue-900", circle: "bg-blue-100" },
    { bg: "bg-indigo-900", circle: "bg-indigo-100" },
    { bg: "bg-violet-900", circle: "bg-violet-100" },
    { bg: "bg-purple-900", circle: "bg-purple-100" },
    { bg: "bg-fuchsia-900", circle: "bg-fuchsia-100" },
    { bg: "bg-pink-900", circle: "bg-pink-100" },
    { bg: "bg-rose-900", circle: "bg-rose-100" },
    { bg: "bg-slate-900", circle: "bg-slate-100" },
    { bg: "bg-gray-900", circle: "bg-gray-100" },
    { bg: "bg-zinc-900", circle: "bg-zinc-100" },
    { bg: "bg-neutral-900", circle: "bg-neutral-100" },
    { bg: "bg-stone-900", circle: "bg-stone-100" },
  ];

  function stringToBucket(str, bias = 0) {
    if (typeof str !== "string") {
      throw new TypeError("Input must be a string");
    }
    if (typeof bias !== "number" || !Number.isFinite(bias)) {
      throw new TypeError("Bias must be a finite number");
    }

    // 32-bit FNV-1a hash
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }

    const bucketCount = 22;
    const bucket = (hash >>> 0) % bucketCount;
    const offset = Math.trunc(bias);

    // Wrap cleanly into [0, 21] for positive, zero, or negative bias
    return (((bucket + offset) % bucketCount) + bucketCount) % bucketCount;
  }

  const [colour] = useState(() => {
    // return colours[Math.floor(Math.random() * colours.length)];
    return colours[stringToBucket(username, 3)];
  });

  useEffect(() => {
    if (!videoRef.current || !stream) return;

    videoRef.current.srcObject = stream;
  }, [stream]);

  // useEffect(() => {
  //   const video = videoRef.current;
  //   if (!video || !stream) return;

  //   const checkOrientation = () => {
  //     const { videoWidth, videoHeight } = video;

  //     if (!videoWidth || !videoHeight) return;

  //     setOrientation(
  //       videoHeight > videoWidth ? "vertical" : "horizontal"
  //     );
  //   };

  //   video.addEventListener("loadedmetadata", checkOrientation);

  //   if (video.readyState >= 1) {
  //     checkOrientation();
  //   }

  //   return () => {
  //     video.removeEventListener("loadedmetadata", checkOrientation);
  //   };
  // }, [stream]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;

    const checkOrientation = () => {
      const { videoWidth, videoHeight } = video;

      if (!videoWidth || !videoHeight) return;

      console.log(username, videoWidth, videoHeight);

      setOrientation(videoHeight > videoWidth ? "vertical" : "horizontal");
    };

    video.addEventListener("loadedmetadata", checkOrientation);
    video.addEventListener("resize", checkOrientation);

    if (video.readyState >= 1) {
      checkOrientation();
    }

    return () => {
      video.removeEventListener("loadedmetadata", checkOrientation);
      video.removeEventListener("resize", checkOrientation);
    };
  }, [stream, isCameraOn]);

  const hasVideo = isCameraOn && stream?.getVideoTracks().length > 0;

  const avatarClass = isMobile
    ? "w-[40cqmin] h-[40cqmin] text-[length:20cqmin] leading-none"
    : "w-20 h-20 text-4xl";

  const labelClass = isMobile
    ? "bottom-1 left-2 max-w-[90%] text-[length:clamp(10px,7cqmin,16px)]"
    : "bottom-2 left-4";

  return (
    <>
      <div className={`relative group w-full h-full min-w-0 min-h-0 overflow-hidden rounded aspect-video ${isMobile ? "[container-type:size]" : ""}`}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal || speakerOff}
          // className={`absolute inset-0 w-full h-full block ${orientation === "vertical" ? "object-contain" : "object-cover"} object-contain object-center`}
          className={`absolute inset-0 w-full h-full block object-center ${isScreen || orientation === "vertical" ? "object-contain" : "object-cover"}`}
          style={{
            background: "#222",
            display: hasVideo ? "block" : "none",
          }}
        />

        {
          !hasVideo &&
          <div className={`relative w-full h-full min-w-0 min-h-0 overflow-hidden ${colour.bg} flex justify-center items-center text-3xl rounded`}>
            <div className={`${colour.circle} rounded-full ${avatarClass} text-center flex justify-center items-center`}>{username[0]?.toUpperCase()}</div>
          </div>
        }

        {/* <p className="absolute bottom-2 left-4 text-white flex items-center gap-1"> */}
        <p className={`absolute text-white flex items-center gap-1 ${labelClass}`}>
          {!isScreen && !isMicOn && <IoMdMicOff className="text-red-500" />}
          {username}
        </p>
        <div className="absolute top-[49%] left-[49%] invisible opacity-0 group-hover:opacity-50 transition-opacity duration-200 h-10 bg-gray-300 rounded flex w-contain">
          <button className="p-3 rounded hover:cursor-pointer hover:bg-gray-400 hidden"><MdOutlinePushPin /></button>
          {
            isHost && <button className="p-3 rounded hover:cursor-pointer hover:bg-gray-400"><IoIosRemoveCircle /></button>
          }
        </div>
      </div>
    </>
  );
}

export default VideoCard;
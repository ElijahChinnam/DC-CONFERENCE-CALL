import React, { useState, useEffect, useRef, useContext } from "react";
import { MdOutlinePushPin } from "react-icons/md";
import { IoIosRemoveCircle } from "react-icons/io";
import HostContext from "../contexts/HostContext";
import { IoMdMicOff } from "react-icons/io";

function VideoCard({ username, stream, isLocal = false, isMicOn = false, isCameraOn = false, isScreen = false }) {
  const videoRef = useRef(null);
  const [orientation, setOrientation] = useState(null);
  const { isHost, setIsHost } = useContext(HostContext);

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

  return (
    <>
      <div className="relative group w-full h-full min-w-0 min-h-0 overflow-hidden rounded aspect-video">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          // className={`absolute inset-0 w-full h-full block ${orientation === "vertical" ? "object-contain" : "object-cover"} object-contain object-center`}
          className={`absolute inset-0 w-full h-full block object-center ${isScreen || orientation === "vertical" ? "object-contain" : "object-cover"}`}
          style={{
            background: "#222",
            display: hasVideo ? "block" : "none",
          }}
        />

        {
          !hasVideo &&
          <div className="relative w-full h-full min-w-0 min-h-0 overflow-hidden bg-black flex justify-center items-center text-3xl rounded">
            <div className='bg-gray-300 rounded-full w-20 h-20 text-center flex justify-center items-center text-4xl'>{username[0]?.toUpperCase()}</div>
          </div>
        }

        <p className="absolute bottom-2 left-4 text-white flex items-center gap-1">
          {!isScreen && !isMicOn && <IoMdMicOff className="text-red-500" />}
          {username}
        </p>
        <div className="absolute top-[49%] left-[49%] invisible opacity-0 group-hover:visible group-hover:opacity-50 transition-opacity duration-200 h-10 bg-gray-300 rounded flex w-contain">
          <button className="p-3 rounded hover:cursor-pointer hover:bg-gray-400"><MdOutlinePushPin /></button>
          {
            isHost && <button className="p-3 rounded hover:cursor-pointer hover:bg-gray-400"><IoIosRemoveCircle /></button>
          }
        </div>
      </div>
    </>
  );
}

export default VideoCard;
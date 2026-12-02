import React, { useEffect, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { SERVER_URL } from '../modules/sfu'
import UserContext from '../contexts/UserContext'

function WaitingRoom() {

    const navigate = useNavigate();
    const { username } = useContext(UserContext);

    useEffect(() => {
        // No username (e.g. page refresh) -> back to the lobby.
        if (!username) {
            navigate('/lobby');
            return;
        }

        const checkServer = async () => {
            try {
                const response = await fetch(`${SERVER_URL}/`);
                const data = await response.json();

                if (data.serverStarted) {
                    navigate('/room');
                }
            } catch (error) {
                console.error("Could not check meeting status:", error);
            }
        };

        checkServer();
        const interval = setInterval(checkServer, 5000);

        return () => clearInterval(interval);
    }, []);

    const handleCallEnd = async () => {
        if (document.fullscreenElement) {
            await document.exitFullscreen().catch(() => { });
        }
        // A full page load of "/" refreshes the whole app and releases the camera and mic.
        window.location.href = "/";
    };

    return (
        <div>
            <div className='w-full h-dvh flex justify-center items-center flex-col gap-10 bg-radial-[at_50%_75%] from-sky-200 via-blue-400 to-blue-900 to-90%"'>
                <div className="w-20 h-20 border-4 border-t-blue-900 border-blue-300 rounded-full animate-spin"></div>
                <h1 className='text-center text-blue-900 text-4xl md:text-7xl font-bold text-shadow-md'>Waiting</h1>
                <h1 className='font-normal text-black block md:inline-block'>The Meeting has not started yet.<br />You'll be in once the meeting starts.</h1>
                <button className='rounded bg-blue-900 text-white text-2xl px-3 py-2 hover:cursor-pointer hover:bg-blue-950' onClick={handleCallEnd}>Go Back</button>
            </div>
        </div>
    )
}

export default WaitingRoom
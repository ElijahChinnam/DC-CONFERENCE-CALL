import React from 'react'
import { useNavigate } from 'react-router-dom';

function Home() {

  const navigate = useNavigate();

  return (
    <>
      <div>
        <div className='w-full h-dvh flex justify-center items-center flex-col bg-radial-[at_50%_75%] from-sky-200 via-blue-400 to-blue-900 to-90%"'>
          <h1 className='text-center text-blue-900 text-4xl md:text-7xl font-bold text-shadow-md'>Disciples Church <span className='font-normal text-black block md:inline-block'>Meet</span></h1>
          <div className='rounded text-center shadow-lg px-5 m-5 bg-white/10 backdrop-filter backdrop-blur-lg'>
            <h1 className='text-2xl font-bold my-5'>Meeting Details</h1>
            <h1 className='text-xl mb-1'>DC Midweek Fellowship: Every Thursday at 07:00 PM IST</h1>
            {/* <h1 className='text-xl mb-5'>DC Men's Fellowship: Every Saturday at 09:00 PM IST</h1> */}
          </div>
          <button className='rounded bg-blue-900 text-white text-2xl px-3 py-2 hover:cursor-pointer hover:bg-blue-950' onClick={() => navigate('/lobby')}>Join The Meeting</button>
        </div>
      </div>
      <div className='fixed bottom-0 w-full text-center text-gray-900'>
        <h1>సత్యము మిమ్మును స్వతంత్రులనుగా చేయును</h1>
        <h1>యోహాను 8:32</h1>
        <div className='flex gap-10 mb-5 items-center justify-center'>
          <a href="https://www.instagram.com/discipleschurchhyd/" target='_blank'><img src="https://upload.wikimedia.org/wikipedia/commons/2/27/CIS-A2K_Instagram_Icon_%28Black%29.svg" alt="" width={"21px"} className='grayscale opacity-60'/></a>
          <a href="https://www.youtube.com/@discipleschurchhyderabad" target='_blank'><img src="https://upload.wikimedia.org/wikipedia/commons/e/ef/Youtube_logo.png" alt="" width={"30px"} className='grayscale opacity-60'/></a>
        </div>
      </div>
    </>
  )
}

export default Home
import React from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import { useWebRTC } from '../src/hooks/useWebRTC';
const id = Number(new URLSearchParams(location.search).get('user') || 1);
const socket = io({ transports: ['websocket'], auth: { id } });
(window as any).sock = socket;
const NativePC = RTCPeerConnection;
(window as any).peers = [];
window.RTCPeerConnection = class extends NativePC {
  constructor(config?: RTCConfiguration) { super({ ...config, iceServers: [], iceCandidatePoolSize: 0 }); (window as any).peers.push(this); }
};
// A deterministic display source tests transport/lifecycle without an OS picker.
navigator.mediaDevices.getDisplayMedia = async () => {
  const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360;
  const timer = setInterval(() => { const ctx = canvas.getContext('2d')!; ctx.fillStyle = 'blue'; ctx.fillRect(0,0,640,360); }, 30);
  const stream = canvas.captureStream(30); stream.getVideoTracks()[0].addEventListener('ended', () => clearInterval(timer));
  (window as any).displayStream = stream;
  return stream;
};
function App() {
  const rtc = useWebRTC({ socket, currentUserId: id, roomId: 'test', participantCount: 3 });
  (window as any).rtc = rtc;
  return <div>RTC fixture</div>;
}
createRoot(document.getElementById('root')!).render(<App />);

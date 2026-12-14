import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import { CallProvider, useCall } from '../src/context/CallContext';
import ActiveCallPanel, { ActiveCallView } from '../src/components/ActiveCallPanel';
import { CallAudioOutputView } from '../src/components/CallAudioOutput';
import IncomingCallNotification from '../src/components/IncomingCallNotification';
import '../src/index.css';
const query = new URLSearchParams(location.search);
const id = Number(query.get('user') || 1);
const socket = io({ auth: { id } });
(window as any).socket = socket;
// Preserve real fake-device capture and transport, but expose camera direction.
const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = async constraints => {
  const stream = await capture(constraints);
  for (const track of stream.getVideoTracks()) {
    const settings = track.getSettings.bind(track);
    const requested = (constraints?.video as MediaTrackConstraints)?.facingMode;
    const mode = typeof requested === 'string' ? requested : (requested as ConstrainDOMStringParameters)?.ideal || 'user';
    track.getSettings = () => ({ ...settings(), facingMode: String(mode) });
  }
  return stream;
};
const NativePC = window.RTCPeerConnection;
(window as any).peers = [];
window.RTCPeerConnection = class extends NativePC {
  constructor(config?: RTCConfiguration) {
    super({ ...config, iceServers: [], iceCandidatePoolSize: 0 });
    (window as any).peers.push(this);
  }
};
function Controls() {
  const call = useCall();
  (window as any).call = call;
  return <><button onClick={() => void call.startCall(id === 1 ? 2 : 1)}>Ara</button><ActiveCallPanel /><IncomingCallNotification /></>;
}
function Layout() {
  const [minimized, setMinimized] = React.useState(false);
  const [camera, setCamera] = React.useState(false);
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  useEffect(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
    const ctx = canvas.getContext('2d')!;
    const draw = () => { ctx.fillStyle = '#1b4658'; ctx.fillRect(0,0,1280,720); ctx.fillStyle='#a7f3d0'; ctx.font='60px sans-serif'; ctx.fillText('KapsApp • Kamera', 200, 360); };
    draw(); const timer = setInterval(draw, 100); const media = canvas.captureStream(10); setStream(media);
    return () => { clearInterval(timer); media.getTracks().forEach(t => t.stop()); };
  }, []);
  const noop = () => {};
  const call = { callState: query.get('state') || 'connected', currentCall: { callId: 'layout', isCaller: true, peer: { peerId: 2, peerUsername: 'Emirhan Madenci', peerColor: '#6ee7b7' } }, isMuted: false, isDeafened: false, isSpeakingLocal: false, isSpeakingRemote: true, formattedDuration: '04:32', isMinimized: minimized, setIsMinimized: setMinimized, endCall: noop, toggleMute: noop, toggleDeafen: noop, isCameraOn: camera, toggleCamera: async () => setCamera(c => !c), switchCamera: async () => {}, isCameraBusy: false, cameraFacingMode: 'environment', localStream: stream, remoteStream: query.get('video') === '1' ? stream : null } as ReturnType<typeof useCall>;
  return <ActiveCallView call={call} audioOutput={<CallAudioOutputView call={{audioOutputs: [{ deviceId: 'speaker', label: 'Hoparlör', kind: 'audiooutput' } as MediaDeviceInfo], audioOutputId: '', audioOutputLabel: 'Sistem ses çıkışı', selectAudioOutput: async () => {}, toggleAudioOutput: async () => {}}} />} />;
}
createRoot(document.getElementById('root')!).render(query.has('layout') ? <Layout /> : <CallProvider socket={socket} currentUserId={id}><Controls /></CallProvider>);

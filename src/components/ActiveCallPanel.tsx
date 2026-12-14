import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCall } from '../context/CallContext';
import { Mic, MicOff, Volume2, VolumeX, Video, VideoOff, PhoneOff, Maximize2, Minimize2, SwitchCamera, Scan, Shrink, Radio } from 'lucide-react';
import Avatar from './Avatar';
import VideoCell from './VideoCell';
import CallAudioOutput from './CallAudioOutput';
import './ActiveCallPanel.css';

// replaceTrack(null) mutes the remote track without removing it from its stream.
function useLiveVideo(stream: MediaStream | null) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const update = () => setLive(Boolean(stream?.getVideoTracks().some(t => t.readyState === 'live' && t.enabled && !t.muted)));
    const tracks = stream?.getVideoTracks() || [];
    update();
    tracks.forEach(track => ['mute', 'unmute', 'ended'].forEach(event => track.addEventListener(event, update)));
    stream?.addEventListener('addtrack', update);
    stream?.addEventListener('removetrack', update);
    return () => {
      tracks.forEach(track => ['mute', 'unmute', 'ended'].forEach(event => track.removeEventListener(event, update)));
      stream?.removeEventListener('addtrack', update);
      stream?.removeEventListener('removetrack', update);
    };
  }, [stream]);
  return live;
}

type Call = ReturnType<typeof useCall>;
export function ActiveCallView({ call, audioOutput }: { call: Call; audioOutput?: React.ReactNode }) {
  const { callState, currentCall, isMuted, isDeafened, isSpeakingLocal, isSpeakingRemote,
    formattedDuration, isMinimized, setIsMinimized, endCall, toggleMute, toggleDeafen,
    isCameraOn, toggleCamera, switchCamera, isCameraBusy, cameraFacingMode, localStream, remoteStream, remoteCameraEnabled } = call;
  const [fit, setFit] = useState<'contain' | 'cover'>('contain');
  const hasLiveRemoteVideo = useLiveVideo(remoteStream);
  const remoteVideo = remoteCameraEnabled !== false && hasLiveRemoteVideo;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => setFit('contain'), [currentCall?.callId]);
  const active = callState !== 'idle' && callState !== 'incoming_ringing' && Boolean(currentCall);
  useEffect(() => {
    if (!active || isMinimized) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setIsMinimized(true); }
      if (event.key !== 'Tab') return;
      const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), select, [tabindex="0"]') || []).filter(el => el.getClientRects().length > 0);
      const first = items[0], last = items[items.length - 1];
      if (!first) return;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [active, isMinimized, setIsMinimized]);
  if (!active || !currentCall) return null;
  const connected = callState === 'connected';
  const video = remoteVideo || isCameraOn;
  const status = callState === 'outgoing_calling' ? 'Aranıyor…' : connected ? formattedDuration : 'Bağlanıyor…';
  const peer = currentCall.peer;
  const control = (label: string, action: () => void, icon: React.ReactNode, pressed?: boolean, disabled = false) => (
    <button type="button" className={`call-control ${pressed ? 'is-active' : ''}`} onClick={action} aria-label={label} aria-pressed={pressed} disabled={disabled}>
      {icon}<span>{label}</span>
    </button>
  );
  if (isMinimized) return createPortal(
    <aside className="call-mini" aria-label="Devam eden arama">
      <button type="button" className="call-mini-identity" onClick={() => setIsMinimized(false)} aria-label="Arama ekranını aç">
        <Avatar name={peer.peerUsername} url={peer.peerAvatar} color={peer.peerColor} size={10} />
        <span><strong>{peer.peerUsername}</strong><small><i className={isSpeakingRemote ? 'is-speaking' : ''} />{status}</small></span>
        <Maximize2 size={17} />
      </button>
      <button type="button" className="call-mini-button" onClick={toggleMute} disabled={!connected} aria-pressed={isMuted} aria-label={isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat'}>{isMuted ? <MicOff size={19} /> : <Mic size={19} />}</button>
      <button type="button" className="call-mini-button call-hangup" onClick={endCall} aria-label="Aramayı bitir"><PhoneOff size={19} /></button>
    </aside>, document.body);
  return createPortal(
    <div className="call-overlay">
      <div ref={panel} tabIndex={-1} className={`call-window ${video ? 'has-video' : ''}`} role="dialog" aria-modal="true" aria-label={`${peer.peerUsername} ile ${video ? 'görüntülü' : 'sesli'} arama`}>
        <header className="call-header">
          <div className="call-brand"><span className="call-brand-icon"><Radio size={18} /></span><span>KapsApp<small>{video ? 'Görüntülü görüşme' : 'Sesli görüşme'}</small></span></div>
          <div className="call-status" role="status"><i className={connected ? 'is-connected' : ''} />{status}</div>
          <button type="button" className="call-icon-button" onClick={() => setIsMinimized(true)} aria-label="Aramayı küçült"><Minimize2 size={20} /></button>
        </header>
        <main className="call-stage">
          {remoteVideo ? <div className={`call-remote ${isSpeakingRemote ? 'is-speaking' : ''}`}><VideoCell stream={remoteStream} fitMode={fit} /><span className="call-video-name">{peer.peerUsername}</span></div> :
            <div className="call-identity"><div className={`call-avatar ${isSpeakingRemote ? 'is-speaking' : ''}`}><Avatar name={peer.peerUsername} url={peer.peerAvatar} color={peer.peerColor || '#6ee7b7'} size={28} /></div><h2>{peer.peerUsername}</h2><p>{connected ? 'Görüşmeniz devam ediyor' : status}</p><div className={`call-wave ${isSpeakingRemote ? 'is-speaking' : ''}`} aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <i key={i} style={{ animationDelay: `${i * 110}ms` }} />)}</div></div>}
          {isCameraOn && localStream && <div className={`call-self ${remoteVideo ? '' : 'is-solo'}`}><VideoCell stream={localStream} isLocal={cameraFacingMode === 'user'} fitMode="contain" /><span className="call-video-name">Siz {isMuted ? '· Mikrofon kapalı' : ''}</span></div>}
          {remoteVideo && <button type="button" className="call-fit call-icon-button" onClick={() => setFit(fit === 'contain' ? 'cover' : 'contain')} aria-label={fit === 'contain' ? 'Görüntüyü doldur' : 'Görüntünün tamamını göster'}>{fit === 'contain' ? <Scan size={19} /> : <Shrink size={19} />}</button>}
        </main>
        <footer className="call-footer">
          <div className="call-footer-status"><span className={isSpeakingLocal && !isMuted ? 'is-speaking' : ''}><i />{isMuted ? 'Mikrofonunuz kapalı' : isSpeakingLocal ? 'Konuşuyorsunuz' : 'Mikrofon açık'}</span><span>DM araması</span></div>
          <div className="call-controls">
            {control(isMuted ? 'Mikrofonu aç' : 'Mikrofonu kapat', toggleMute, isMuted ? <MicOff /> : <Mic />, isMuted, !connected)}
            {control(isCameraOn ? 'Kamerayı kapat' : 'Kamerayı aç', () => void toggleCamera(), isCameraOn ? <Video /> : <VideoOff />, isCameraOn, !connected || isCameraBusy)}
            {isCameraOn && control('Kamerayı çevir', () => void switchCamera(), <SwitchCamera />, undefined, isCameraBusy)}
            {control(isDeafened ? 'Sesi aç' : 'Sesi kapat', toggleDeafen, isDeafened ? <VolumeX /> : <Volume2 />, isDeafened, !connected)}
            {audioOutput}
            <button type="button" className="call-control call-hangup" onClick={endCall} aria-label="Aramayı bitir"><PhoneOff /><span>Bitir</span></button>
          </div>
        </footer>
      </div>
    </div>, document.body);
}
export default function ActiveCallPanel() {
  const call = useCall();
  return <ActiveCallView call={call} audioOutput={<CallAudioOutput />} />;
}

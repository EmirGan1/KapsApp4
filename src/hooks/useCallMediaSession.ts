import { useEffect, useRef } from 'react';

type SessionCall = {
  active: boolean;
  title: string;
  muted: boolean;
  camera: boolean;
  toggleMute: () => void;
  toggleCamera: () => void;
  hangup: () => void;
};
// A DM and a room may both be mounted. The latest active call owns OS controls.
const calls = new Map<symbol, SessionCall>();
function updateSession() {
  if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
  const session = navigator.mediaSession;
  const call = [...calls.values()].at(-1);
  try {
    session.playbackState = call ? 'playing' : 'none';
    session.metadata = call && typeof MediaMetadata !== 'undefined' ? new MediaMetadata({ title: call.title, artist: 'KapsApp', album: 'Canlı görüşme' }) : null;
  } catch {}
  for (const [action, handler] of [['togglemicrophone', call?.toggleMute], ['togglecamera', call?.toggleCamera], ['hangup', call?.hangup]] as const) {
    try { session.setActionHandler(action as MediaSessionAction, handler || null); } catch { /* Browser-specific call actions are optional. */ }
  }
  for (const [method, enabled] of [['setMicrophoneActive', Boolean(call && !call.muted)], ['setCameraActive', Boolean(call?.camera)]] as const) {
    try {
      const api = session as MediaSession & { setMicrophoneActive?: (active: boolean) => Promise<void> | void; setCameraActive?: (active: boolean) => Promise<void> | void };
      void Promise.resolve(api[method]?.(enabled)).catch(() => {});
    } catch {}
  }
}

/** OS media/call controls for installed PWAs; this does not override OS suspension. */
export function useCallMediaSession(call: SessionCall) {
  const token = useRef(Symbol('call-session'));
  const latest = useRef(call);
  latest.current = call;
  const actions = useRef({ toggleMute: () => latest.current.toggleMute(), toggleCamera: () => latest.current.toggleCamera(), hangup: () => latest.current.hangup() });
  useEffect(() => {
    if (!call.active) return;
    calls.set(token.current, { ...latest.current, ...actions.current });
    updateSession();
    const id = token.current;
    return () => { calls.delete(id); updateSession(); };
  }, [call.active]);
  useEffect(() => {
    if (!call.active) return;
    calls.set(token.current, { ...call, ...actions.current });
    updateSession();
  }, [call.active, call.title, call.muted, call.camera]);
}

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useCall } from '../context/CallContext';
import { Phone, PhoneOff, Radio } from 'lucide-react';
import Avatar from './Avatar';
import './ActiveCallPanel.css';

export default function IncomingCallNotification() {
  const { callState, currentCall, acceptCall, rejectCall } = useCall();
  const accept = useRef<HTMLButtonElement>(null);
  const incoming = callState === 'incoming_ringing' && Boolean(currentCall);
  useEffect(() => {
    if (!incoming) return;
    const previous = document.activeElement as HTMLElement | null;
    accept.current?.focus();
    return () => previous?.focus();
  }, [incoming]);
  if (!incoming || !currentCall) return null;
  const peer = currentCall.peer;
  return createPortal(<div className="call-overlay call-incoming-overlay">
    <div className="call-window call-incoming" role="alertdialog" aria-modal="true" aria-labelledby="incoming-call-name" aria-describedby="incoming-call-description"
      onKeyDown={event => {
        if (event.key === 'Escape') rejectCall();
        if (event.key === 'Tab') {
          event.preventDefault();
          const buttons = event.currentTarget.querySelectorAll('button');
          (document.activeElement === buttons[0] ? buttons[1] : buttons[0])?.focus();
        }
      }}>
      <header className="call-header"><div className="call-brand"><span className="call-brand-icon"><Radio size={18} /></span><span>KapsApp<small>Gelen arama</small></span></div><div className="call-status" role="status"><i className="is-connected" />Aranıyorsunuz</div></header>
      <main className="call-stage"><div className="call-identity"><div className="call-avatar call-incoming-avatar"><Avatar name={peer.peerUsername} url={peer.peerAvatar} size={28} color={peer.peerColor || '#6ee7b7'} /></div><h2 id="incoming-call-name">{peer.peerUsername}</h2><p id="incoming-call-description">Sizinle konuşmak istiyor</p></div></main>
      <footer className="call-footer"><div className="call-incoming-actions">
        <button type="button" data-testid="incoming-call-reject" className="call-control call-hangup" onClick={rejectCall} aria-label="Aramayı Reddet"><PhoneOff /><span>Reddet</span></button>
        <button ref={accept} type="button" data-testid="incoming-call-accept" className="call-control call-accept" onClick={() => void acceptCall()} aria-label="Aramayı Kabul Et"><Phone /><span>Yanıtla</span></button>
      </div></footer>
    </div>
  </div>, document.body);
}

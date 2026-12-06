import React from 'react';
import { createRoot } from 'react-dom/client';
import ViewportVideo from '../src/components/ViewportVideo';
createRoot(document.getElementById('root')!).render(<div>{Array.from({length:20},(_,i)=><div key={i} style={{height:420}}><ViewportVideo id={`video-${i}`} src={`/media-fixture.webm?item=${i}`} autoPlay muted loop playsInline style={{width:320,height:180}} /></div>)}</div>);

import React from 'react';
import { createRoot } from 'react-dom/client';
import MinecraftStatus from '../src/components/MinecraftStatus';
import '../src/index.css';
localStorage.setItem('lan_token','member-fixture');
createRoot(document.getElementById('root')!).render(<div style={{padding:12,background:'#0b1018',minHeight:'100vh'}}><MinecraftStatus/></div>);

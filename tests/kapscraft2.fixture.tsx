import React from 'react';import{createRoot}from'react-dom/client';import KapsCraft2Game from '../src/components/games/kapscraft2/KapsCraft2Game';import '../src/index.css';
createRoot(document.getElementById('root')!).render(<KapsCraft2Game socket={null} currentUserId={1} username="Tester" onBack={()=>{document.body.dataset.exited='true';}}/>);

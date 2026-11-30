import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {io} from 'socket.io-client';
import NewYearDrawPanel from '../src/components/NewYearDrawPanel';
import NewYearDrawHomeCard from '../src/components/NewYearDrawHomeCard';
import '../src/index.css';
const params=new URLSearchParams(location.search);
const id=Number(params.get('user') || 1);
const username=id===1?'emirgan':id===2?'ugur':`student${id}`;
const socket=io({transports:['websocket'],auth:{token:localStorage.getItem('lan_token')}});
(window as any).drawTestSocket=socket;
(window as any).drawTestNotifications=[];
socket.on('new_notification',n=>(window as any).drawTestNotifications.push(n));
function Fixture(){
 const [panel,setPanel]=useState(!params.has('home'));
 return <div className="dark flex flex-col h-dvh bg-slate-950 text-white">
 {panel?<NewYearDrawPanel socket={socket} currentUserId={id} currentUsername={username} onBackToMain={()=>setPanel(false)}/>
 :<NewYearDrawHomeCard socket={socket} currentUsername={username} onOpenDraw={()=>setPanel(true)}/>}
 </div>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><Fixture/></BrowserRouter>);

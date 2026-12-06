import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Copy, RefreshCw, Users, Shield, Activity } from 'lucide-react';
import { getApiUrl, getAuthHeaders } from '../utils/api';
import './MinecraftPanel.css';
export default function MinecraftStatus() {
  const [data,setData]=useState<any>(null),[error,setError]=useState(''),[copied,setCopied]=useState<string|null>(null);
  const alive=useRef(true),pending=useRef(false);
  const refresh=useCallback(async()=>{
    if(pending.current)return;pending.current=true;
    try {const response=await fetch(getApiUrl('/api/minecraft/status'),{headers:getAuthHeaders(),signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('Sunucu durumu şu anda alınamıyor.');const next=await response.json();if(alive.current){setData(next);setError('');}}
    catch(e:any){if(alive.current)setError(e.message||'Bağlantı kurulamadı.');}finally{pending.current=false;}
  },[]);
  useEffect(()=>{alive.current=true;void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh();},10000);return()=>{alive.current=false;clearInterval(timer);};},[refresh]);
  const online=data?.state==='active';
  const label=({active:'Çevrimiçi',inactive:'Kapalı',failed:'Çalışmıyor',activating:'Başlatılıyor',deactivating:'Kapatılıyor',unavailable:'Durum bilinmiyor'} as any)[data?.state]||'Durum alınıyor';
  return <section className="mc-panel mx-auto w-full max-w-5xl" aria-label="KapsMC sunucu durumu">
    <header className="mc-header"><div className="mc-brand">{data?.icon?<img src={data.icon} alt="KapsMC sunucu görseli" width={64} height={64} className="rounded-xl"/>:<div className="mc-brand-icon"><Box size={28}/></div>}<div><div className="mc-eyebrow">TOPLULUK SUNUCUSU</div><h2>KapsMC</h2></div></div><button type="button" className="mc-button" onClick={()=>void refresh()} aria-label="Sunucu durumunu yenile"><RefreshCw size={16}/>Yenile</button></header>
    <div className="space-y-6 p-5 sm:p-8">
      {error&&<div role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">{error} {data&&'Gösterilen bilgi son başarılı kontrolden kalmıştır.'}</div>}
      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-emerald-950 to-slate-950 p-6"><div className="flex flex-wrap items-center gap-3"><span className={`h-3 w-3 rounded-full ${online?'bg-lime-300':'bg-slate-400'}`}/><h3 className="text-2xl font-black">{label}</h3><span className="rounded-full border border-white/20 px-3 py-1 text-xs text-slate-300">Salt okunur</span></div><p className="mt-4 whitespace-pre-wrap break-words text-slate-200">{data?.description||'KapsMC maceralarına aynı dünyada katıl.'}</p></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="mc-card"><Users size={20}/><h4>Oyuncular</h4><p className="mt-2 text-3xl font-black">{Array.isArray(data?.players)?data.players.length:'—'} <span className="text-base text-slate-400">/ {data?.maxPlayers??'—'}</span></p></div>
        <div className="mc-card"><Box size={20}/><h4>Sürüm ailesi</h4><p className="mt-2 text-lg">{data?.edition||'Java + Bedrock Edition'}</p></div>
        <div className="mc-card"><Shield size={20}/><h4>Katılım</h4><p className="mt-2 text-lg">{data?.whitelist===true?'Beyaz liste etkin':data?.whitelist===false?'Beyaz liste kapalı':'Bilgi bekleniyor'}</p></div>
      </div>
      <div className="mc-card"><h4>Sunucuya bağlan</h4><p className="mt-2 text-sm text-slate-300">Java ve Bedrock oyuncuları aynı dünyada oynayabilir.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">{[
          {name:'Java Edition',address:data?.address||'kapsapp.online',port:25565,help:'Çok Oyunculu → Sunucu Ekle'},
          {name:'Bedrock Edition',address:data?.bedrockAddress||'82.153.241.189',port:19132,help:'Oyna → Sunucular → Sunucu Ekle'}
        ].map(item=><div key={item.name} className="min-w-0 rounded-xl border border-white/10 p-4"><h5 className="font-bold text-lime-200">{item.name}</h5><p className="mt-2 text-xs text-slate-400">Sunucu adresi</p><code className="break-all text-lg">{item.address}</code><p className="mt-2 text-sm">Port: {item.port}</p><p className="mt-2 text-xs text-slate-400">{item.help}</p><button type="button" className="mc-button mt-3" aria-label={item.name+' adresini kopyala'} onClick={()=>void (navigator.clipboard?.writeText(item.address)??Promise.reject(new Error('Pano kullanılamıyor'))).then(()=>{setCopied(item.name);setTimeout(()=>setCopied(current=>current===item.name?null:current),2000);}).catch(()=>setError('Adres kopyalanamadı; ekrandaki adresi kullanabilirsin.'))}><Copy size={15}/>{copied===item.name?'Kopyalandı':'Adresi kopyala'}</button></div>)}</div>
        <p className="mt-3 text-sm text-slate-400">{data?.whitelist?'Oyuna katılmak için Minecraft kullanıcı adını yöneticiye ilet.':'Java ve Bedrock için ayrı bağlantı portları kullanılır.'}</p></div>
      <div className="mc-card"><h4 className="flex items-center gap-2"><Activity size={18}/>Şu anda oynayanlar</h4><div className="mt-4 flex flex-wrap gap-2">{Array.isArray(data?.players)&&data.players.length?data.players.map((name:string)=><span key={name} className="rounded-lg border border-lime-300/20 bg-lime-300/10 px-3 py-2 font-mono text-lime-100">{name}</span>):<p className="text-slate-400">{online?(data?.players===null?'Oyuncu bilgisi geçici olarak alınamıyor.':'Şu anda çevrimiçi oyuncu yok.'):'Sunucu açıldığında oyuncular burada görünür.'}</p>}</div></div>
      <p className="text-xs text-slate-400">10 saniyede bir yenilenir. Son kontrol: {data?.time?new Date(data.time).toLocaleTimeString('tr-TR',{timeZone:'Europe/Istanbul'}):'—'} · Bu alandan sunucu ayarları değiştirilemez.</p>
    </div>
  </section>;
}

import { useEffect, useState } from 'react';
import { getApiUrl, getAuthHeaders } from '../utils/api';
import { isPresentationDemo } from '../utils/presentationDemoSession';

type DemoStatus={available:boolean;active:boolean;expiresAt?:number|null;url?:string|null};
const OFF:DemoStatus={available:false,active:false};
const DEMO_URL='/presentation-demo/';
async function getStatus():Promise<DemoStatus>{
  const res=await fetch(getApiUrl('/api/presentation-demo/status'),{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!res.ok)throw new Error('Durum alınamadı.');
  const data=await res.json();
  return {...data,url:data.url===DEMO_URL?DEMO_URL:null};
}
function useDemoStatus(){
  const [status,setStatus]=useState<DemoStatus>(OFF);
  useEffect(()=>{
    if(isPresentationDemo()) return;
    let live=true;
    const refresh=()=>{getStatus().then(s=>{if(live)setStatus(s);}).catch(()=>{if(live)setStatus(OFF);});};
    refresh();const timer=setInterval(refresh,5000);
    return ()=>{live=false;clearInterval(timer);};
  },[]);
  return {status,setStatus};
}
export function PresentationDemoBanner(){
  const {status}=useDemoStatus();
  if(isPresentationDemo()) return <section role="status" className="w-full max-w-5xl rounded-2xl border border-amber-400 bg-amber-100 p-4 text-amber-950">
    <h2 className="font-black">DENEME MODU — KapsApp</h2><p>Geçici hesap aç, arkadaşlarınla sohbet et ve oyunlara katıl. Deneme bittiğinde bu ortam sıfırlanır.</p>
    <a className="underline" href="/">Gerçek KapsApp’a dön</a>
  </section>;
  if(!status.active||status.url!==DEMO_URL)return null;
  return <section role="status" className="w-full max-w-5xl rounded-2xl border-2 border-amber-400 bg-amber-100 p-4 text-amber-950 flex flex-wrap gap-3 items-center">
    <div className="flex-1"><h2 className="text-xl font-black tracking-wide">DENEME MODU</h2>
      <p className="text-sm">Onay beklemeden geçici bir hesap aç. Deneme verileri gerçek hesaplardan ayrıdır ve deneme bitince silinir.</p></div>
    <a href={DEMO_URL} className="rounded-xl bg-amber-900 text-white px-4 py-3 font-bold">Denemeye Katıl</a>
  </section>;
}
export default function PresentationDemoControls({currentUsername}:{currentUsername:string}){
  const {status,setStatus}=useDemoStatus();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  if(currentUsername.trim().toLowerCase()!=='emirgan')return null;
  async function act(action:'start'|'stop'){
    if(busy)return;
    if(action==='stop'&&!window.confirm('Tüm deneme hesapları, mesajlar ve ilerlemeler kalıcı olarak silinecek. Deneme bitirilsin mi?'))return;
    setBusy(true);setMessage('');
    try{
      const headers=new Headers(getAuthHeaders());
      const res=await fetch(getApiUrl('/api/presentation-demo/'+action),{method:'POST',headers,cache:'no-store',signal:AbortSignal.timeout(65000)});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error||'İşlem başarısız.');
      setStatus(data);setMessage(action==='start'?'Deneme başlatıldı.':'Deneme bitirildi. Geçici veriler silindi.');
    }catch(e){setMessage(e instanceof Error?e.message:'Bağlantı hatası.');}
    finally{setBusy(false);}
  }
  return <section className="shrink-0 mx-3 mt-3 rounded-xl border border-white/10 bg-[#121823] p-3 text-sm">
    <div className="flex flex-wrap gap-2 items-center">
      <div className="mr-auto"><h2 className="font-bold">Sunum Deneme Modu</h2><p className="text-xs text-slate-400">{!status.available?'İzole hizmet hazır değil.':status.active?'Aktif — geçici kullanıcı ortamı':'Kapalı'}</p></div>
      <button type="button" disabled={busy||!status.available||status.active} onClick={()=>void act('start')} className="rounded-lg bg-emerald-700 px-3 py-2 font-semibold disabled:opacity-40">Denemeyi Başlat</button>
      <button type="button" disabled={busy||!status.available||!status.active} onClick={()=>void act('stop')} className="rounded-lg bg-rose-700 px-3 py-2 font-semibold disabled:opacity-40">Denemeyi Bitir</button>
      {status.active&&<a href={DEMO_URL} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-white/20 px-3 py-2">Denemeyi Aç</a>}
    </div>
    {message&&<p role="status" className="mt-2">{message}</p>}
    {status.active&&status.expiresAt&&<p className="mt-1 text-xs text-slate-400">Otomatik bitiş: {new Date(status.expiresAt).toLocaleString('tr-TR')}</p>}
  </section>;
}

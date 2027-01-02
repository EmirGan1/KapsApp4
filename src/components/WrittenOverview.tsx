import {writtenFor,writtenTitle,slotText} from '../utils/januaryExams';

export default function WrittenOverview({roles,open}:{roles:string[],open:()=>void}){
 const events=writtenFor(roles);
 return <section aria-label={writtenTitle} className="overflow-hidden rounded-3xl bg-gradient-to-br from-sky-950 via-blue-950 to-slate-950 text-white p-4 sm:p-6 shadow-sm">
  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
   <div><p className="text-sky-200 text-xs font-semibold mb-1">12G IB · 4–8 Ocak 2027</p>
    <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">{writtenTitle}</h2></div>
   <button type="button" onClick={open} className="rounded-xl bg-sky-100 hover:bg-white text-sky-950 font-bold text-sm px-4 py-3 cursor-pointer">Ajandada aç →</button>
  </div>
  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
   {['Pazartesi','Salı','Çarşamba','Perşembe','Cuma'].map((day,i)=>{
    const items=events.filter(e=>e.event_date.endsWith('0'+(i+4)));
    return items.length>0 && <div key={day} className="rounded-2xl border border-white/10 bg-white/5 p-3 min-w-0">
     <h3 className="font-bold text-sm text-sky-100">{i+4} Ocak · {day}</h3>
     {items.map(e=><div key={e.id} className="mt-2 text-sm leading-snug"><span className="block text-xs text-sky-300">{slotText(e)}</span>{e.title}</div>)}
    </div>
   })}
  </div>
  <p className="mt-3 text-xs text-sky-100">Ortak sınavlar ve ders rollerine uyan yazılılar gösterilir. İkinci oturumun ders saati için okul duyurusunu kontrol et. Edebiyat konuşma saatini öğretmenin belirler.</p>
 </section>
}

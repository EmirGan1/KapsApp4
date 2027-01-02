import { useState } from 'react';
import { writtenFor, writtenTitle } from '../utils/januaryExams';

const days = ['Pzt','Sal','Çar','Per','Cum'];
function initialDay(){
 const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(new Date());
 return Math.max(0,days.findIndex((_,i)=>'2027-01-0'+(4+i)>=today));
}
export default function WrittenOverview({roles,open}:{roles:string[],open:()=>void}){
 const [index,select] = useState(initialDay);
 const events = writtenFor(roles).filter(e=>e.event_date==='2027-01-0'+(4+index));
 return <section aria-label={writtenTitle} className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:bg-slate-900 dark:border-slate-800">
  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
   <div><p className="text-slate-500 dark:text-slate-400 text-xs font-medium mb-1">12G IB · Ocak 2027</p>
    <h2 className="text-lg sm:text-xl font-bold tracking-tight">{writtenTitle}</h2></div>
   <button type="button" onClick={open} className="text-blue-700 dark:text-sky-300 text-sm py-2 font-semibold cursor-pointer hover:underline">Ajandada aç →</button>
  </div>
  <div role="group" aria-label="Sınav günü" className="grid grid-cols-5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
   {days.map((day,i)=><button type="button" key={day} aria-label={(4+i)+' Ocak '+day} aria-pressed={i===index} onClick={()=>select(i)}
    className={'cursor-pointer py-2 rounded-xl text-xs font-medium transition-colors '+(i===index?'bg-white shadow-sm text-blue-700 dark:bg-slate-700 dark:text-sky-200':'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700')}>
    {day}<span className="block text-base font-bold">{4+i}</span>
   </button>)}
  </div>
  <div aria-live="polite" className="divide-y divide-slate-100 dark:divide-slate-800">
   {events.map(e=><div key={e.id} className="flex gap-4 sm:gap-6 py-4 last:pb-1 items-start">
    <div className="shrink-0 text-sm font-bold tabular-nums">{e.event_time}<span className="block font-normal text-xs text-slate-500 dark:text-slate-400">{e.end}</span></div>
    <div className="border-l-2 border-sky-400 pl-3 min-w-0">
     <h3 className="text-sm sm:text-base font-semibold">{e.title}</h3>
     <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">{e.period}. ders · Normalde {e.normal}</p>
     {e.note && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{e.note}</p>}
    </div>
   </div>)}
   {!events.length && <p className="py-4 text-sm">Bu gün için rollerine atanmış sınav yok.</p>}
  </div>
 </section>
}

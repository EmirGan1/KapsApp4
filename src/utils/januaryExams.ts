import {WEEKLY_SCHEDULE,resolveSubjectByRole} from './scheduleData';
import type {AgendaEvent} from '../types';

// 2026–27 okul takvimi, 12 G (IB) sütunu. Ortak oturumlar ve
// seçimlik dersler ayrı tutulur. Eksi kimlikler sunucu kayıtlarından ayrıdır.
const levels = (subject:string) => [subject+'_sl',subject+'_hl'];
const rows: [number,number,string,string[]?,string?][] = [
 [4,2,'Türk Dili ve Edebiyatı · Yazılı ve uygulama',levels('turkish'),'Konuşma sınavının zamanını ders öğretmeni belirler.'],
 [4,8,'T.C. İnkılap Tarihi ve Atatürkçülük'],
 [5,2,'Seçmeli Biyoloji',levels('biology')],
 [5,2,'Seçmeli Fizik',levels('physics')],
 [5,5,'İngilizce · Listening',['eng_b_hl']],
 [5,8,'İngilizce · Reading and Writing',['eng_b_hl']],
 [6,2,'Seçmeli Matematik',levels('math')],
 [6,8,'Seçmeli Kimya',levels('chemistry')],
 [6,8,'Küreselleşen Toplumda İletişim Teknolojileri',levels('digital_society'),'Digital Society'],
 [6,8,'Psikoloji',levels('psychology')],
 [7,2,'Yabancı Diller Edebiyatı ve Seçmeli Coğrafya', ['all'],'Takvimde aynı oturumda gösterilen dersler.'],
 [7,8,'Din Kültürü ve Ahlak Bilgisi'],
 [8,2,'Klasik Ahlak Metinleri'],
 [8,8,'20. Yüzyılda Türkiye',['titc']]
];
export const writtenTitle='1. Dönem 2. Yazılılar';
type Paper = AgendaEvent & {period:number; end:string; subjectKey:string; normal:string; note?:string};
export const writtenEvents:Paper[]=rows.map(([day,period,title,targetRoles=['all'],note],index)=>{
 const date='2027-01-0'+day;
 const weekday=new Date(date+'T12:00:00Z').getUTCDay();
 const lesson=WEEKLY_SCHEDULE.find(d=>d.dayIndex===weekday)?.periods.find(p=>
   Array.isArray(p.periodNumber)?p.periodNumber.includes(period):p.periodNumber===period);
 if(!lesson) throw new Error('12G ders programında eksik saat '+date+' / '+period);
 // The school specifies a shorter Wednesday afternoon exam inside the double period.
 const block=weekday===3 && period===8;
 return {id:-20270101-index,event_date:date,event_type:'exam',title,targetRoles,period,note,
   event_time:block?'14:50':lesson.startTime,end:block?'15:30':lesson.endTime,
   subjectKey:lesson.subjectKey,normal:lesson.defaultName};
});
export const isWritten=(event:AgendaEvent)=>writtenEvents.some(item=>item.id===event.id);
export function writtenFor(roles:string[]){
 const enrolled=new Set(roles.map(r=>r.trim().toLowerCase()));
 return writtenEvents.filter(e=>e.targetRoles?.some(role=>role==='all'||enrolled.has(role))).map(e=>{
   const normal=resolveSubjectByRole(e.subjectKey,roles).name;
   const lesson=e.period===8 && e.event_date==='2027-01-06'?'8–9. ders bloğunda':'Ders programında';
   return {...e,normal,description:[lesson+' '+normal,e.note].filter(Boolean).join('\n')};
 });
}
export function slotText(event:AgendaEvent){
 const e=writtenEvents.find(item=>item.id===event.id);
 return e ? e.period+'. ders · '+e.event_time+'–'+e.end : event.event_time;
}

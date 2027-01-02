import type {AgendaEvent} from '../types';

// 2026–27 okul takvimi, 12 G (IB) sütunu. Ortak oturumlar ve
// seçimlik dersler ayrı tutulur. Eksi kimlikler sunucu kayıtlarından ayrıdır.
const levels = (subject:string) => [subject+'_sl',subject+'_hl'];
const rows: [number,number,string,string[]?,string?][] = [
 [4,1,'Türk Dili ve Edebiyatı · Yazılı ve uygulama',levels('turkish'),'Konuşma sınavının zamanını ders öğretmeni belirler.'],
 [4,2,'T.C. İnkılap Tarihi ve Atatürkçülük'],
 [5,1,'Seçmeli Biyoloji',levels('biology')],
 [5,1,'Seçmeli Fizik',levels('physics')],
 [5,1,'İngilizce · Listening',['eng_b_hl']],
 [5,2,'İngilizce · Reading and Writing',['eng_b_hl']],
 [6,1,'Seçmeli Matematik',levels('math')],
 [6,2,'Seçmeli Kimya',levels('chemistry')],
 [6,2,'Küreselleşen Toplumda İletişim Teknolojileri',levels('digital_society'),'Digital Society'],
 [6,2,'Psikoloji',levels('psychology')],
 [7,1,'Yabancı Diller Edebiyatı ve Seçmeli Coğrafya', ['all'],'Takvimde aynı oturumda gösterilen dersler.'],
 [7,2,'Din Kültürü ve Ahlak Bilgisi'],
 [8,1,'Klasik Ahlak Metinleri'],
 [8,2,'20. Yüzyılda Türkiye',['titc']]
];
export const writtenTitle='1. Dönem 2. Yazılılar';
export const writtenEvents:AgendaEvent[]=rows.map(([day,slot,title,targetRoles=['all'],note],index)=>{
 const time=slot===1?'2. ders':day===6?'14.50–15.30':'2. oturum';
 const detail=time==='2. oturum'?'Başlıkta 8., dipnotta 7. ders yazıyor. Ders saatini okuldan teyit et.':'';
 return {id:-20270101-index,event_date:'2027-01-0'+day,event_type:'exam',title,targetRoles,
   event_time:day===6&&slot===2?'14:50':null,
   description:['12G IB · '+writtenTitle+' · '+time, note, detail].filter(Boolean).join('\n')};
});
export const isWritten=(event:AgendaEvent)=>writtenEvents.some(item=>item.id===event.id);
export function writtenFor(roles:string[]){
 const enrolled=new Set(roles.map(r=>r.trim().toLowerCase()));
 return writtenEvents.filter(e=>e.targetRoles?.some(role=>role==='all'||enrolled.has(role)));
}
export function slotText(event:AgendaEvent){
 return event.description?.split('\n')[0].split(' · ').at(-1);
}

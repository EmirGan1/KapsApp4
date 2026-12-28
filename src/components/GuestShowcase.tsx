import {useState, useEffect, type CSSProperties} from 'react';
import {ArrowLeft, ArrowRight, Pause, Play, Orbit, MapPin, Blocks, Trophy, Crown, Crosshair, Gamepad2, Swords, Dices, Puzzle, Goal, BookOpen, CloudSun, Snowflake, MessagesSquare, Send, Bell, Users, CalendarDays, GraduationCap, Calculator, Languages, Mic, Map, Plane, Gift, Bot, ScanText, SlidersHorizontal, Contact, Megaphone, Newspaper, Tent, Server, FolderOpen, type LucideIcon} from 'lucide-react';
import type {AppTab} from '../routes';
import './guest-showcase.css';

type Slide = [string,string,LucideIcon,string,string?];
const pages: Record<AppTab,Slide> = {
 dashboard:['KapsApp Online','Ders notlarını paylaş, arkadaşlarınla aynı odaya katıl veya birlikte bir maç başlat.',Blocks,'#56e1cd','home'],
 games:['Oyunlar','Arkadaşlarınla birlikte oyna.',Gamepad2,'#add5ff'],
 folders:['Ders klasörleri','Bir konunun notlarını, PDF’lerini ve bağlantılarını aynı klasörde topla. Çalışırken arkadaşlarınla paylaş.',FolderOpen,'#ffcd83','books'],
 subject:['Ders kaynakları','Seçtiğin dersin çalışma notlarına, dosyalarına ve paylaşılan bağlantılarına geri dön.',BookOpen,'#9ae8d8','books'],
 weather:['Hava durumu','Okula çıkmadan önce sıcaklığa, rüzgâra ve saatlik yağış tahminine göz at.',CloudSun,'#8cdbff','weather'],
 'snow-forecast':['Kar tahmini','Tahmin modellerini karşılaştır. Kar yağışı ve birikim beklentisinin nasıl değiştiğini takip et.',Snowflake,'#c7edff','snow'],
 global:['Genel sohbet','Bir soru sor, çalışma grubu bul veya topluluğun sohbetine katıl.',MessagesSquare,'#76eed1','chat'],
 chats:['Mesajlar','Arkadaşlarınla bire bir yazış, grubunda dosya paylaş ve buluşmalarını planla.',Send,'#9ac7ff','chat'],
 voice:['Sesli odalar','Mikrofonunu aç, görüntülü konuş veya ekranını paylaşarak birlikte çalış.',Mic,'#cbb0ff','sound'],
 minecraft:['KapsMC','Minecraft sunucusunun durumunu kontrol et ve bağlantı bilgilerine ulaş.',Server,'#a9ef97','craft'],
 german:['KapsGerman','Almanca kelimelerini konulara göre çalış. Kısa alıştırmalarla öğrendiklerini tekrar et.',Languages,'#ffd38b','books'],
 'ib-m27':['IB M27 sınavları','Mayıs 2027 oturumunda derslerine ait sınav tarihlerini gör ve kalan zamanı planla.',GraduationCap,'#ffcf85','calendar'],
 'ib-calculator':['KapsCulator','Ders sonuçlarını değiştirerek olası IB diploma puanını hesapla.',Calculator,'#9de3ff','calc'],
 agenda:['Ajanda','Ders programını, ödevlerini ve yaklaşan sınavları tek takvimde takip et.',CalendarDays,'#ffb2cc','calendar'],
 announcements:['Duyurular','Topluluk haberlerini, okul etkinliklerini ve önemli tarihleri takip et.',Megaphone,'#ffbc98','news'],
 feed:['Sosyal akış','Arkadaşlarının paylaşımlarını keşfet. Fotoğraf paylaş veya bir tartışmaya katıl.',Newspaper,'#f5b2e1','news'],
 friends:['Arkadaşlar','Arkadaş ekle, isteklerini yönet ve kimlerin çevrim içi olduğunu gör.',Users,'#a0e4cf','people'],
 profile:['Profil','Profilini düzenle, başarımlarına ve oyun istatistiklerine göz at.',Contact,'#cab2ff','people'],
 notifications:['Bildirimler','Mesajları, oyun davetlerini ve topluluk güncellemelerini bir arada takip et.',Bell,'#ffcd86','news'],
 settings:['Ayarlar','Temanı seç, bildirimlerini düzenle ve gizlilik tercihlerini yönet.',SlidersHorizontal,'#bdc6ff','settings'],
 map:['Canlı harita','Konum paylaşımını açan arkadaşlarını haritada gör. Kendi paylaşım tercihlerini sen yönet.',Map,'#88e9d2','map'],
 travel:['Gezi planlama','Gezi rotanı oluştur ve uğramak istediğin durakları sıraya koy.',Plane,'#97dbff','map'],
 'ayvalik-cas':['Ayvalık CAS','Gezi programını, paylaşılan fotoğrafları ve anıları arşivde yeniden keşfet.',Tent,'#ffcb94','map'],
 'new-year-draw':['Yılbaşı çekilişi','Çekiliş heyecanını arkadaşlarınla paylaş ve kendi eşleşmeni gör.',Gift,'#ffadc1','gift'],
 'kapsapp-ai':['KapsAI','Sorularını yaz, bir konunun üzerinden geç veya yeni fikirler üret.',Bot,'#bdb1ff','sound'],
 'ai-checker':['Metin analizi','İngilizce metnini incele. Modelin tahminini bir ipucu olarak değerlendir.',ScanText,'#94e7ff','scan'],
 admin:['KapsApp Online','Hesabınla giriş yap.',Blocks,'#99dfff']
};
const games: Record<string,Slide> = {
 deeporbit:['KAPS — Deep Orbit','Mürettebata katıl, görevleri tamamla ve aranızdaki sabotajcıyı bul.',Orbit,'#b9a5ff','orbit'],
 kapscraft:['KapsCraft 3D','Blokları üst üste koy, ilk sığınağını inşa et ve kendi dünyanı keşfet.',Blocks,'#b4ef91','craft'],
 haxball:['KapsBall','Pas ver, boşluğu yakala ve topu ağlara gönder. Arkadaşlarınla takımını kur.',Goal,'#78edbb','ball'],
 kapchess:['KapChess','Bir sonraki hamleni planla. Arkadaşınla maç yap veya satranç bulmacalarını çöz.',Crown,'#fdd291','chess'],
 kapsguesser:['KapsGuesser','Sokaktaki ipuçlarını incele ve haritada nerede olduğunu tahmin et.',MapPin,'#8bdcff','map'],
 kapsstrike:['KapsStrike 3D','Takımınla bir plan yap ve çok oyunculu arenada raundu kazan.',Crosshair,'#ffb78d','scan'],
 kapinator:['Kapinatör','Aklından bir arkadaşını tut. Soruları yanıtla ve tahmini gör.',Puzzle,'#ffaacc','chat'],
 dungeon:['Zindan Kuşatması','Ekibini kur ve zindanın katlarını birlikte keşfet.',Swords,'#cdb6ff'],
 party:['Party Mode','Mini oyunlarda yarış, turnuva boyunca puan topla.',Trophy,'#ffdc8d'],
 kapstorial:['Kapstorial','Bölgelerini genişlet ve sınırlarını koru.',Map,'#7eead0','map'],
 billiards:['KapsPool','Vuruş açını ayarla ve sekiz top bilardoda rakibinle karşılaş.',Goal,'#96eed5','ball'],
 'gece-nobeti':['Gece Nöbeti','İnkılap tarihi sorularıyla geceyi tamamla.',BookOpen,'#ffc697','books'],
 battleroyale:['Mini Battle Royale','Daralan çemberde sona kalan oyuncu ol.',Gamepad2,'#ffae91'],
 drawguess:['Çiz & Tahmin Et','Bir kelimeyi çizerek anlat veya arkadaşının çizimini tahmin et.',Puzzle,'#eeb2ff'],
 ...Object.fromEntries(Object.entries({okey:'Klasik Okey',okey101:'101 Okey',batak:'Batak',uno:'UNO',blackjack:'Blackjack 21',poker:'Texas Hold’em'}).map(([k,n])=>[k,[n,'Arkadaşlarınla aynı masaya otur ve sıranı bekle.',Dices,'#9ed8ff'] as Slide]))
};
const ids=Object.keys(games);
function Scene({slide:[name,,Icon,,kind]}:{slide:Slide}){
 const tiles=(n:number)=>Array.from({length:n},(_,i)=><i key={i} style={{'--i':i} as CSSProperties}/>);
 return <div aria-hidden="true" className={'ks-art ks-'+(kind||'medal')}>
 <div className="ks-halo"/><div className="ks-object"><Icon size={72} strokeWidth={1.5}/></div>
 {kind==='orbit' && <><div className="ks-planet"/><div className="ks-ring"><i/></div></>}
 {kind==='craft' && <div className="ks-world">{tiles(7)}</div>}
 {kind==='ball' && <div className="ks-field"><i/></div>}
 {kind==='chess' && <div className="ks-board"/>}
 {(kind==='weather'||kind==='snow') && <><div className="ks-sun"/><div className="ks-cloud"/><div className="ks-rain">{tiles(8)}</div></>}
 {kind==='books' && <div className="ks-stack">{tiles(4)}</div>}
 {kind==='chat' && <div className="ks-bubbles"><span>{name==='Genel sohbet'?'Birlikte çalışalım mı?':name==='Kapinatör'?'Hazır mısın?':'Bugün buluşuyor muyuz?'}</span><span>Olur! <Send size={15}/></span><span>{tiles(3)}</span></div>}
 {kind==='sound' && <div className="ks-wave">{tiles(23)}</div>}
 {kind==='map' && <div className="ks-road"><MapPin/><MapPin/></div>}
 {kind==='calendar' && <div className="ks-days">{tiles(21)}</div>}
 {kind==='home' && <div className="ks-home-icons"><BookOpen/><Gamepad2/><MessagesSquare/></div>}
 </div>
}
export default function GuestShowcase({tab,game}:{tab:AppTab,game:string|null}){
 const carousel=tab==='games';
 const [pos,setPos]=useState(()=>Math.max(0,ids.indexOf(game||'')));
 const [running,setRunning]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.reducedMotion!=='true');
 const [automatic,setAutomatic]=useState(!game);
 useEffect(()=>{
   if(!carousel||!running||!automatic)return;
   const timer=setInterval(()=>{if(!document.hidden)setPos(p=>(p+1)%ids.length)},5200);
   return ()=>clearInterval(timer);
 },[carousel,running,automatic]);
 const slide=carousel?games[ids[pos]]:pages[tab];
 const [title,copy,,color]=slide;
 function move(delta:number){setAutomatic(false);setPos(p=>(p+delta+ids.length)%ids.length)}
 return <section className="ks-preview" style={{'--ks':color} as CSSProperties} aria-label={carousel?'Oyunlar':'Bölüm tanıtımı'}>
 <div className="ks-bar"><span>{carousel?'Oyunlar':'KapsApp Online'}</span><button type="button" aria-label={running?'Animasyonu duraklat':'Animasyonu oynat'} onClick={()=>{setRunning(!running);if(!running)setAutomatic(true)}}>{running?<Pause size={16}/>:<Play size={16}/>}</button></div>
 <div key={title} className={'ks-slide'+(running?'':' ks-paused')}><Scene slide={slide}/><div className="ks-caption" aria-live={running&&automatic?'off':'polite'}><h2>{title}</h2><p>{copy}</p></div></div>
 {carousel?<div className="ks-controls"><button type="button" onClick={()=>move(-1)} aria-label="Önceki oyun"><ArrowLeft/></button><select aria-label="Oyun seç" value={ids[pos]} onChange={e=>{setAutomatic(false);setPos(ids.indexOf(e.target.value))}}>{ids.map(id=><option key={id} value={id}>{games[id][0]}</option>)}</select><button type="button" onClick={()=>move(1)} aria-label="Sonraki oyun"><ArrowRight/></button></div>:<nav className="ks-links" aria-label="Diğer bölümler">{[['/oyunlar','Oyunlar','games'],['/dersler','Dersler','folders'],['/genel-sohbet','Sohbet','global'],['/hava-durumu','Hava durumu','weather']].filter(x=>x[2]!==tab).map(([href,label])=><a key={href} href={href}>{label}</a>)}</nav>}
 </section>
}

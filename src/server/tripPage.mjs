export const page = String.raw`<!doctype html>
<html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Özel gezi</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f5ef;color:#143630;font:16px/1.5 system-ui}main,header{max-width:980px;margin:auto;padding:20px}header{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:750;letter-spacing:1px}
section,article{background:white;border:1px solid #dfe6df;border-radius:20px;padding:20px;margin-bottom:14px}section{background:linear-gradient(125deg,#073e39,#126057);color:white;padding:28px}h1,h2,p{margin:0 0 12px}h1{font-size:clamp(28px,6vw,48px);line-height:1.12;letter-spacing:-1px}h2{font-size:20px}small,summary{font-size:14px}button,input,textarea,select{font:inherit;border:1px solid #cfdcd6;border-radius:12px;padding:11px;color:inherit;background:white;max-width:100%}input:not([type=checkbox]),textarea,select{width:100%;margin:6px 0 14px}input[type=checkbox]{width:20px;height:20px;accent-color:#086654;flex-shrink:0}textarea{resize:vertical;min-height:120px}button,summary{cursor:pointer;font-weight:650}button:hover{border-color:#046}button:disabled{opacity:.55}.primary{background:#cefa87;color:#15362a;border:0;padding:12px 20px}#gate{max-width:540px;margin:auto}#msg{position:sticky;top:6px;z-index:2;background:#ffedbb;border-radius:10px;padding:10px}#msg:empty{display:none}.row,nav,label.task{display:flex;gap:8px;align-items:center;flex-wrap:wrap}nav{margin:16px 0}nav button{flex:1;font-size:14px;padding:10px 6px}nav .on{background:#12493f;color:white}label.task{flex-wrap:nowrap;font-weight:700}article p{color:#48635d;margin-top:8px}progress{width:100%;accent-color:#cefa87}a{color:#006452}#list article{overflow-wrap:anywhere}#savebar{position:sticky;bottom:0;background:#f3f5ef;padding:12px 0;justify-content:space-between}#savebar button{background:#114f43;color:white}fieldset{border:0;padding:0;min-width:0;margin:0}body:has(fieldset:disabled){cursor:progress}@media(max-width:520px){main,header{padding:12px}article,section{padding:16px}}
</style>
<header>KAPSAPP / ÖZEL <button id="close">Kilitle ve çık</button></header>
<main><p id="msg" role="status"></p>
<form id="gate" hidden><section><small>ŞİFRELİ ALAN</small><h1>Almanya gezim</h1>Plan, evraklar ve biletler</section>
<article><div id="first"><label>Bu sohbetten aldığın plan kodu<input id="code" autocomplete="off"></label>
<p>Bu kod yalnızca ilk planı getirir. Kasa için ayrı ve benzersiz bir parola belirle. Kaybolursa dosyalar kurtarılamaz.</p></div>
<label>Kasa parolası<input type="password" id="pw" autocomplete="off" minlength="14" required placeholder="En az 14 karakter"></label>
<label id="repeat">Parolayı tekrarla<input type="password" id="pw2" autocomplete="off"></label>
<button class="primary" id="unlock">Kasayı aç</button></article></form>
<fieldset id="vault" hidden>
<section><small>ALMANYA &nbsp; / &nbsp; ÖZEL GEZİ</small><h1 id="title"></h1><div id="count"></div><progress id="progress"></progress></section>
<nav><button class="on">Günler</button><button>Hazırlık</button><button>Belgeler</button></nav>
<div class="panel"><div id="days"></div><article><label>Plan başlığı<input id="heading"></label><label>Rezervasyonlar, bütçe ve notlar<textarea id="notes" rows="6"></textarea></label><button id="add">+ Gün ekle</button></article></div>
<div class="panel" hidden><div id="tasks"></div><article><h2>Resmî bağlantılar</h2>
<a href="https://bundespolizei.de/sicher-auf-reisen/passrechtliche-hinweise/reisen-mit-minderjaehrigen">Alman Federal Polisi</a> · <a href="https://www.mfa.gov.tr/almanya-seyahat-edecek-turk-vatandaslarinin-dikkatine.tr.mfa">Dışişleri</a> · <a href="https://dijital.gib.gov.tr/">Çıkış harcı</a> · <a href="https://www.turkiye.gov.tr/">e-Devlet</a> · <a href="https://www.turkishairlines.com/">THY</a> · <a href="https://www.bahn.de/">DB</a> · <a href="https://cologne-cg.mfa.gov.tr/Mission/Contact">Köln Başkonsolosluğu</a></article></div>
<div class="panel" hidden><article><h2>Şifreli kopyalar</h2><p>Asılları yanında taşı. Gereksiz kimlik verilerini yükleme. İndirilen kopyalar cihazda açık kalır. PDF, JPG veya PNG • dosya başına 8 MiB, toplam 48 MiB.</p><label>Belge türü<select id="type"></select></label><input id="file" type="file" accept="image/png,image/jpeg,application/pdf"><button id="upload" class="primary">Şifrele ve yükle</button></article><div id="list"></div></div>
<div id="savebar" class="row"><small id="state"></small><button id="save">Planı kaydet</button></div></fieldset></main>
<script>
'use strict'
const $=id=>document.getElementById(id), enc=new TextEncoder(),dec=new TextDecoder(),sub=crypto.subtle
const token=localStorage.getItem('lan_token'),base='/api/private-trip/data/'
const tasks=[
['Yeşil pasaport','Giriş • Aslı yanında olsun. Son 10 yılda düzenlenmiş, Schengen çıkışından sonra en az 3 ay geçerli olmalı. 180 günde 90 günü kontrol et. Kısa Almanya ziyareti için vize ve ETIAS gerekmez.'],
['Veli seyahat izni','Öneri • Velayet sahipleri noterde tek başına gidiş, konaklama ve dönüşü yazdırsın. Ad, pasaport bilgileri, güzergâh, tarih ve ulaşılabilir telefonlar yer alsın. Asıl ve Almanca çeviri taşı. Apostili gerekirse teyit et.'],
['Veli kimlik kopyaları','Öneri • İmzalayan velilerin kimlik veya pasaport bilgi sayfaları ve güncel telefonları.'],
['Formül A ve velayet','Öneri • e-Devlet’ten çok dilli doğum kayıt örneği. Tek velayet, vasi veya vefat varsa durumu belgeleyen resmî kayıt.'],
['THY biletleri','Gidiş ve dönüş e-biletini indir. Adı, günleri ve EcoFly bagaj hakkını kontrol et. 17 yaşında tek başına iki yöndeki belge şartını THY ve çıkış polisiyle teyit et.'],
['Otel rezervasyonu','Tüm geceler kendi ismine, açık adres ve telefonla. 17 yaşında yanında yetişkin olmadan giriş ve ödeme için tesisten yazılı onay al.'],
['Otel veli formu','Tesise özel formu velin doldurup imzalasın. Gerekli kimlik kopyasını ve basılı e-postayı al. Noter izni ayrıca dursun.'],
['Çıkış harcı','Muafiyetin yoksa seyahat yılındaki tutarı GİB’den kendi kimlik numaranla öde. Dekontu indir.'],
['Maddi destek','Dönüş, konaklama ve günlük masraflar için çalışan kart, nakit ve gerekirse velinin imzalı destek yazısı ile masraf kanıtı.'],
['Seyahat sağlık sigortası','Öneri • Tek başına seyahat eden 17 yaşındaki yolcuyu kapsayan poliçe, tarih, ülke ve acil yardım numarasını kontrol et.'],
['Öğrenci belgesi ve rota','Destek • Okuldan veya e-Devlet’ten öğrenci belgesi, kampüs randevusu varsa teyit ve basılı gezi planı.'],
['Acil durum ve ulaşım','Almanya’da polis 110, sağlık ve itfaiye 112. Veli ve konsolosluk bilgilerini kâğıda yaz. Trenleri kontrol et. Çevrimdışı kopyaları hazırla.']]
let key,salt,plan,version='new',existing,dirty=false,busy=false,timer
function node(tag,parent,text){const n=document.createElement(tag);parent.append(n);if(text!=null)n.textContent=text;return n}
function notify(t){$('msg').textContent=t}
function lock(){parent.postMessage('private-trip-close',window.origin)}
$('close').onclick=()=>{if(!busy&&(!dirty||confirm('Kaydedilmemiş değişiklikler silinsin mi?')))lock()}
function reset(){clearTimeout(timer);timer=setTimeout(lock,600000)}
for(const ev of ['pointerdown','keydown','scroll'])addEventListener(ev,reset,true)
reset()
addEventListener('storage',()=>{if(localStorage.getItem('lan_token')!==token)lock()})
for(const a of document.links){a.target='_blank';a.rel='noopener noreferrer'}
async function api(id,method='GET',body,v,initial=false){
 if(!token||localStorage.getItem('lan_token')!==token){lock();throw Error('Oturum kapandı.')}
 const headers={Authorization:'Bearer '+token}
 if(body){headers['Content-Type']='application/octet-stream';headers['X-Version']=v}
 const r=await fetch(base+id,{method,headers,body,cache:'no-store',redirect:'error'})
 if(initial&&r.status===404)return null
 if(!r.ok)throw Error(r.status===409?'Kayıt değişti. Notlarını kopyala ve yeniden aç.':r.status===403||r.status===401?'Oturum geçersiz. Tekrar giriş yap.':'İşlem tamamlanmadı ('+r.status+'). Bağlantıyı kontrol et.')
 return r
}
async function run(fn){
 if(busy)return
 busy=true;$('vault').disabled=$('unlock').disabled=true;notify('İşleniyor…')
 try{await fn();notify('')}catch(e){notify(e.name==='OperationError'?'Parola, plan kodu veya dosya doğrulanamadı.':e.message)}
 finally{busy=false;$('vault').disabled=$('unlock').disabled=false}
}
const random=n=>crypto.getRandomValues(new Uint8Array(n))
async function seal(id,bytes){
 const iv=random(12)
 return new Uint8Array(await new Blob([iv,await sub.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},key,bytes)]).arrayBuffer())
}
async function openBytes(id,b){return new Uint8Array(await sub.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:enc.encode(id)},key,b.slice(12)))}
async function save(){
 const b=await seal('plan',enc.encode(JSON.stringify(plan)))
 if(b.length>500000)throw Error('Plan çok uzun.')
 const r=await api('plan','PUT',new Blob([salt,b]),version)
 version=(await r.json()).version
 dirty=false;$('state').textContent='Kaydedildi · '+new Date().toLocaleTimeString('tr')
}
$('save').onclick=()=>run(save)
function change(){dirty=true;$('state').textContent='Kaydedilmedi'}
async function preset(){
 const hex=$('code').value.trim()
 if(!/^[a-f0-9]{32}$/i.test(hex))throw Error('32 karakterlik plan kodunu gir.')
 const k=await sub.importKey('raw',Uint8Array.from(hex.match(/../g),x=>parseInt(x,16)),'AES-GCM',false,['decrypt'])
 const b=Uint8Array.from(atob('dovq0axC1Bob+/FXSSOBbVQOWm4trYCPMsRCKzAyiKLH9Ac8RvvmeS2mTLKAXuvoAMMeXwuIlg+bSvVpqjGoGN9ctPK24YC0YFXGH61yx1V4j8whkoKxqFqHtIoUiBMO5sMi5thoQIXotl9nZJCvz7d9kPqN8O87TDkHhiAd0fPl9BDEqwJIYzdfHYUPOc+/sDs5n7kFg/qahsWNrI2JPcXlmeigWNExFtgzC3t9LHB6h8RC2uMhgKJ2WalAshsGDzyp7Ra6Ut81szB/c4GZsg2chLhSq4iSJqbs8RKnl+j3XIXnrbrR+gTvWnB8+DzqtJtrbk6f7EFO6YaXr0QIpgq4iYa/6yYbAyj/zvu3thumv4wc2x6x3e92S0az9Zn95+fiChqAvFtGZYZpAcxhGL7+jggPzWc9imrf6pDFbS5FFTs/OQsiFCaVhRGJQWANOjKlzpW1aI3nMP93WiJnqZ4gGlLq3L/ecSfHUzwRJxlPUNahyPMWN+cQe9ghIjQi653CLqNMZM2MbvgDpmWQLkIXI3PpKC2iFGR/RNNK6X+Q+kfFxCgZP+L01wc4U5c8mnl03x+0kLJDPChLKddYmHkrGhjuk3/I7IB7vLzbTSZNQThaPDWR7ENx8fqOm2Y5KK0FFR0g2RcRa8lgLGckeg/jiFavrOABhPAgNlQaoeqnbE59SJm459j+U0kdZvFnVUgkOXQ8ziskcPa3j8qeWQXAfklUl5V9a22kmevbEF/cayAiUTavxunCS8UGuDgqqcfJQKo8JyQ/PsddhuY6wA9D7TJHg6NmWgmtNZGLgQ4odpIrLqiKfPs/IDjnMZGu9X4BZPMJeSrml+svUVexmccaKn+bCAxlEmriIj1G5ZY9V7euOmy5O3moh/sycXCkRHskb2z9j4tn5o4t4YJjsaEqrIPNqLOq38ZSs0/TMp2/8SSHGbnTz+LVQU+v6bghNk5QUrd7K4oBxTO2cjOiJe44Cs64WA2n/QpAkENgK0zit+2bjVQP8evZI49TEEfh4a4Wgp7cZL1NtyNmH4aBjxNfuZaF7QaO6jwM1rsj1/0YA6nR7koxQ3cD+jP3Eh3/9fFcPRZYrMxM+tZnU9x/RPB69TDMdBBbrzkfywug7pr7wTLHywKbhquKgN6JJWdHpuz1dUHknr3jciR9+W36Z0YBiqrYrMu7wiB9dpnjUHGBuEsXJAPMCmQQySaRr9OngQAr52Ylse50kHBEOkLoAM7KN8fybsNWR4zXnawVsSxaH3zJhvHx0aJA6TGuxQ1Dq7RtEgXr+DdQ3Sm47Yvfv4RXwJCK1GbNGyk+zFZzB5lFLq+XQHpg4WFcD9wM5LW6U6xQs+IECEBlz7lSdXuDjN3RIgTJsKklquINS9zURyq69wwqXxQP7Zejc0gYdAxZQfIJaTJVtnpiivsZV8vW3SUFilnyv1Rh3oywVSVl+Mx3KOBL6waJ6EYbAfJ4TWA8ITK87XMf08yxPDxFplmxR+LMP+y07fGXnTkJZwKaApE17cA2ljp9XhJFRC+GWSOUgFtPd/LZjVWCLT2ly7XDmcqUUjNBuVBhJJi18gEuhcFZSOAfY63zMXwkGTrp6kzF1FIo1fRXUoX3C6cnAsrab6QcrTLFGEa2Ihe5jHbKLtI5tJTwyRLRk8fz7ef9tcUIxVboa3eMMRSbDkUCkOT12x0pntz4npatuzLx2o5iNgZPc3RTz+sBqoXEgXV/1eLPxI+Rja3S0q954A=='),x=>x.charCodeAt(0))
 return JSON.parse(dec.decode(await sub.decrypt({name:'AES-GCM',iv:b.slice(0,12)},k,b.slice(12))))
}
$('gate').onsubmit=e=>{e.preventDefault();run(async()=>{
 if(!existing&&$('pw').value!==$('pw2').value)throw Error('Parolalar eşleşmiyor.')
 const material=await sub.importKey('raw',enc.encode($('pw').value),'PBKDF2',false,['deriveKey'])
 salt=existing?existing.slice(0,16):random(16)
 key=await sub.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 plan=existing?JSON.parse(dec.decode(await openBytes('plan',existing.slice(16)))):await preset()
 if(!existing)await save()
 $('gate').reset();$('gate').hidden=true;$('vault').hidden=false
 render()
})}
run(async()=>{
 if(!sub)throw Error('Güvenli HTTPS bağlantısı gerekiyor.')
 const r=await api('plan','GET',null,null,true)
 if(r){version=r.headers.get('x-version');existing=new Uint8Array(await r.arrayBuffer());$('first').hidden=$('repeat').hidden=true}
 else $('unlock').textContent='Şifreli kasa oluştur'
 $('gate').hidden=false
})
const tabs=[...document.querySelectorAll('nav button')]
tabs.forEach((b,i)=>b.onclick=()=>{tabs.forEach((t,j)=>t.classList.toggle('on',i===j));document.querySelectorAll('.panel').forEach((p,j)=>p.hidden=i!==j)})
function progress(){
 $('count').textContent=plan.done.length+' / '+tasks.length+' hazırlık tamamlandı'
 $('progress').value=plan.done.length/tasks.length
}
function days(){
 $('days').replaceChildren()
 plan.days.forEach((d,i)=>{
  const a=node('article',$('days'))
  ;['Tarih','Rota','Program'].forEach((s,j)=>{
   const l=node('label',a,s),input=node(j===2?'textarea':'input',l)
   input.value=d[j];input.oninput=()=>{d[j]=input.value;change()}
  })
  node('button',a,'Günü kaldır').onclick=()=>{if(confirm('Bu günü kaldırmak istiyor musun?')){plan.days.splice(i,1);change();days()}}
 })
}
function render(){
 $('title').textContent=$('heading').value=plan.title;$('notes').value=plan.notes
 $('notes').oninput=()=>{plan.notes=$('notes').value;change()}
 $('heading').oninput=()=>{$('title').textContent=plan.title=$('heading').value;change()}
 $('add').onclick=()=>{plan.days.push(['','','']);days();change();$('days').lastChild.querySelector('input').focus()}
 days();progress()
 tasks.forEach(([name,desc],i)=>{
  node('option',$('type'),name)
  const a=node('article',$('tasks')),l=node('label',a);l.className='task'
  const box=node('input',l);box.type='checkbox';box.checked=plan.done.includes(i)
  box.onchange=()=>{plan.done=box.checked?[...plan.done,i]:plan.done.filter(x=>x!==i);progress();change()}
  node('span',l,name);node('p',a,desc)
  node('button',a,'Belge ekle').onclick=()=>{$('type').selectedIndex=i;tabs[2].click();scrollTo(0,0)}
 })
 node('option',$('type'),'Diğer');files()
}
const chunk=740000
function files(){
 $('list').replaceChildren()
 if(!plan.files.length)node('article',$('list'),'Henüz belge yok.')
 plan.files.forEach((f,i)=>{
  const a=node('article',$('list'));node('small',a,f.type);node('h2',a,f.name);node('p',a,Math.ceil(f.size/1024)+' KiB')
  const row=node('div',a);row.className='row'
  node('button',row,'İndir').onclick=()=>run(async()=>{
   const parts=[]
   for(const id of f.ids)parts.push(await openBytes(id,new Uint8Array(await (await api(id)).arrayBuffer())))
   const link=document.createElement('a');link.download=f.name;link.href=URL.createObjectURL(new Blob(parts,{type:'application/octet-stream'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  })
  node('button',row,'Sil').onclick=()=>{if(confirm('Bu belge kalıcı olarak silinsin mi?'))run(async()=>{
   plan.files.splice(i,1)
   try{await save()}catch(e){plan.files.splice(i,0,f);throw e}
   files()
   try{for(const id of f.ids)await api(id,'DELETE')}catch{throw Error('Listeden kaldırıldı. Bazı şifreli parçalar sunucuda kalmış olabilir.')}
  })}
 })
}
$('upload').onclick=()=>run(async()=>{
 const f=$('file').files[0]
 if(!f||!f.size||f.size>8388608||plan.files.reduce((s,x)=>s+x.size,f.size)>50331648||plan.files.length>=40)throw Error('Dosya seç veya boyut sınırını kontrol et. En fazla 40 belge.')
 const b=new Uint8Array(await f.arrayBuffer())
 const kind=[[37,80,68,70,45],[255,216,255],[137,80,78,71,13,10,26,10]].findIndex(sig=>sig.every((x,j)=>b[j]===x))
 if(kind<0)throw Error('PDF, JPG veya PNG seç.')
 const ids=[]
 try{
  for(let i=0;i<b.length;i+=chunk){
   notify('Yükleniyor · '+(ids.length+1)+' / '+Math.ceil(b.length/chunk))
   const id=crypto.randomUUID().replaceAll('-','')
   await api(id,'PUT',await seal(id,b.slice(i,i+chunk)),'new');ids.push(id)
  }
 }catch(e){await Promise.allSettled(ids.map(id=>api(id,'DELETE')));throw e}
 plan.files.push({ids,name:f.name.replace(/\.[^.]*$/,'')+'.'+['pdf','jpg','png'][kind],size:f.size,type:$('type').value})
 try{await save()}catch(e){plan.files.pop();throw e}
 $('file').value='';files()
})
</script></html>`

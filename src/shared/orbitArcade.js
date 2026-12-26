// Server-owned short arcade tasks. Only valid per-action input advances a board.
const specs={
  1:["sweep","Serayı temizle","Yanan sporları sırayla temizle."],
  3:["sorter","Atık ayrıştırma","Kutuyu doğru geri dönüşüm haznesine sürükle."],
  4:["intercept","Meteor savunması","Tarayıcı hedefin üstündeyken ateş et."],
  7:["pulse","Sinyal rölesi","Sarı ışık sırayla yanar. Aktif düğmeye dokun."],
  11:["intercept","Kenetlenme","İşaret yeşile geldiğinde bağlantıyı kilitle."],
  13:["sweep","Biyometrik tarama","Kırmızı uyarı noktalarını temizle."],
  16:["sorter","Numune ayrıştırma","Numuneleri doğru renk ve simgeyle eşleştir."],
  21:["pulse","Rüzgâr istasyonu","Aktif sensöre doğru anda dokun."],
  23:["intercept","Motor ateşleme","Tarayıcı hedefe denk geldiğinde ateşle."],
  24:["sweep","Parazit temizliği","Parazitleri tek tek yok et."],
  25:["sorter","Kargo yükleme","Kargoyu doğru kutuya sürükle."],
  29:["pulse","Radar kalibrasyonu","Sırayla yanan sinyalleri yakala."]
};
export const arcadeInfo=k=>specs[k];
export function arcadeBoard(k, seed, time){
  const spec=specs[k];if(!spec)return null;
  const rand=i=>((Math.imul(seed+1,1103515245)+Math.imul(i+1,2654435761))>>>0);
  const values=Array.from({length:9},(_,i)=>i).sort((a,b)=>rand(a)-rand(b));
  return {type:"arcade",mode:spec[0],k,values,order:values.slice(0,6),at:time,progress:0,mistakes:0,seed:seed%10000};
}
export function arcadeTarget(b,t){
  if(b.mode==="pulse")return ((b.order[b.progress]??0)+Math.floor(Math.max(0,t-b.at)/.85))%9;
  if(b.mode==="intercept")return 20+((b.seed*17+b.progress*29)%61);
  return b.order[b.progress]??0;
}
export function cursor(b,t){return 50+50*Math.sin((t-b.at)*2.8)}
export function arcadeInput(b,i,v,t){
  if(!Number.isInteger(i)||i<0||i>8||!Number.isFinite(t)||t<(b.lastInput??-100)+.10)return false;
  b.lastInput=t;let ok=false;
  // The client displays the latest received server tick. Allow a bounded
  // 200ms history window, including crossing the target between ticks.
  if(b.mode==="intercept")ok=i===0&&[0,.05,.10,.15,.20].some(dt=>Math.abs(cursor(b,Math.max(b.at,t-dt))-arcadeTarget(b,t))<=14);
  else if(b.mode==="sorter")ok=i===arcadeTarget(b,t)%3;
  else if(b.mode==="pulse")ok=t-b.at>=.14&&(i===arcadeTarget(b,t)||i===arcadeTarget(b,Math.max(b.at,t-.20)));
  else ok=i===arcadeTarget(b,t);
  if(ok){b.progress++;if(b.mode==="pulse")b.at=t;}else b.mistakes++;
  return b.progress>=b.order.length;
}

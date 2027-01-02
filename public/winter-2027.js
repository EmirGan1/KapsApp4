(() => {
  const start = Date.parse('2027-01-01T00:00:00+03:00');
  const end = Date.parse('2027-01-31T00:00:00+03:00');
  const root = document.documentElement;
  let timer;
  let snow;
  function sync() {
    clearTimeout(timer);
    const now = Date.now();
    if (now < start || now >= end) {
      stopDrift();
      root.classList.remove('ka-winter');
      snow?.remove();
      snow = undefined;
      return;
    }
    if (!snow) {
      root.classList.add('ka-winter');
      snow = document.createElement('div');
      snow.id = 'ka-snow';
      snow.setAttribute('aria-hidden','true');
      for (let n=0; n<38; n++) {
        const flake = document.createElement('i');
        flake.style.cssText = 'left:'+((n*37)%101)+'%;animation-duration:'+(10+n%11)+'s;animation-delay:-'+(n*1.61%17)+'s;--size:'+(2+n%4)+'px;';
        if (n%7===0) flake.textContent='❄';
        snow.appendChild(flake);
      }
      document.body.appendChild(snow);
      startDrift();
    }
    snow.hidden = document.hidden;
    timer = setTimeout(sync, Math.min(end-now, 3600000));
  }


  const duration=600000;
  const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.reducedMotion==='true';
  let stage, sheet, actor, ctx, hint, width, height, elapsed=0, last, route, tick, frame, state='idle', began, sprites=[], listeners;
  const here=()=>location.pathname+location.search+location.hash;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>1-(1-clamp(x))**3;
  function size(){
    width=innerWidth; height=innerHeight;
    const ratio=Math.min(devicePixelRatio||1,width<720?1.2:1.5,1800/Math.max(width,height));
    for(const canvas of [actor,sheet]){
      canvas.width=Math.ceil(width*ratio);
      canvas.height=Math.ceil((height+(canvas===sheet?100:0))*ratio);
      canvas.style.width=width+'px';
      canvas.style.height=canvas.height/ratio+'px';
      canvas.getContext('2d').scale(ratio,ratio);
    }
    ctx=actor.getContext('2d');
    const c=sheet.getContext('2d');
    // Successive banks have offset ridges and cool shadows.
    for(let n=0;n<6;n++){
      const y=38+n*(height/5);
      c.beginPath();c.moveTo(0,height+100);
      for(let x=0;x<=width+3;x+=3)c.lineTo(x,y+14*Math.sin(x/105+n*2)+8*Math.cos(x/57+n)+2*Math.sin(x/14));
      c.lineTo(width,height+100);c.closePath();
      const g=c.createLinearGradient(0,y-16,0,y+height*.27);
      g.addColorStop(0,'#ffffff');g.addColorStop(.27,'#ecf8ff');g.addColorStop(1,'#c0dff6');
      c.fillStyle=g;c.shadowColor='#699dca55';c.shadowBlur=10;c.fill();c.shadowBlur=0;
    }
    for(let i=0;i<width*height/1100;i++){
      c.fillStyle=i%2?'#ffffffcd':'#6ca3ce32';
      c.beginPath();c.arc(Math.random()*width,68+Math.random()*height,Math.random()*2,0,7);c.fill();
    }
    if(state==='idle') pile();
    else if(state==='waiting'&&reduced())paint(performance.now());
  }
  const controls='button,a[href],[role="button"],[role="tab"],summary';
  const surfaces=controls+',header,nav,aside,article,.ks-preview,.cta,.rounded-3xl,.rounded-2xl.border,.rounded-xl.shadow-sm,[data-snow-edge]';
  let observer,changes;
  const brushed=new Map();
  function watchEdges(){
    const inspect=node=>{
      if(node.nodeType!==1 || !node.isConnected || node.closest('#ka-drift,#ka-snow,.ka-powder'))return;
      if(node.matches(surfaces))observer.observe(node);
      node.querySelectorAll(surfaces).forEach(el=>observer.observe(el));
    };
    observer=new IntersectionObserver(entries=>{
      const updates=[];
      for(const {target:el,isIntersecting,boundingClientRect:r} of entries){
        if(!isIntersecting || !el.isConnected || el.hasAttribute('data-frost'))continue;
        const control=el.matches(controls);
        if(r.width<(control?30:118)||r.height<(control?25:42))continue;
        const css=getComputedStyle(el);
        if(css.display==='inline'||!['none','normal'].includes(getComputedStyle(el,'::before').content))continue;
        const kind=control?'button':'card';
        updates.push([el,kind,css.position==='static',css.overflowY!=='visible'||r.top<4]);
      }
      for(const [el,kind,staticBox,inset] of updates){
        if(staticBox)el.dataset.frostStatic='';
        if(inset)el.dataset.frostInset=kind;
        el.dataset.frost=kind;
      }
    });
    inspect(document.body);
    changes=new MutationObserver(records=>{
      for(const record of records){
        record.addedNodes.forEach(inspect);
        for(const node of record.removedNodes){
          if(node.nodeType!==1||node.isConnected||node.classList.contains('ka-powder'))continue;
          observer.unobserve(node);
          node.querySelectorAll(surfaces).forEach(el=>observer.unobserve(el));
        }
      }
    });
    changes.observe(document.body,{childList:true,subtree:true});
    document.addEventListener('click',scatter,{capture:true,passive:true,signal:listeners.signal});
  }
  function scatter(event){
    const el=event.target.closest?.(controls) || event.target.closest?.('[data-frost]');
    if(!el?.hasAttribute('data-frost') || state!=='idle'||el.hasAttribute('data-brushed'))return;
    const box=el.getBoundingClientRect();
    el.dataset.brushed='';
    brushed.set(el,elapsed);
    if(reduced()||!Element.prototype.animate)return;
    const count=innerWidth<720?9:16;
    if(document.getElementsByClassName('ka-powder').length>=count*3)return;
    for(let n=0;n<count;n++){
      const dot=document.createElement('i'),u=(n+Math.random())/count;
      const x=(u-.5)*78,y=9+Math.random()*24,r=2+Math.random()*4;
      dot.className='ka-powder';
      dot.style.cssText='top:'+box.top+'px;left:'+(box.left+box.width*(.05+.9*u))+'px;width:'+r+'px;height:'+r+'px';
      document.body.appendChild(dot);
      const flight=dot.animate([
        {transform:'translate(0,0)'},
        {transform:'translate('+x*.53+'px,'+(-y)+'px)',offset:.36},
        {transform:'translate('+x+'px,34px) scale(.3)',opacity:0}
      ],{duration:410+Math.random()*260,easing:'ease-out'});
      flight.onfinish=flight.oncancel=()=>dot.remove();
    }
  }
  function banks(t){
    const mobile=width<720;
    const growth=Math.sqrt(t)*.42+.58*t;
    const values={bank:6+growth*(mobile?10:15),ridge:9+growth*(mobile?19:28),lip:4+growth*4,cap:6+growth*9};
    for(const [key,value] of Object.entries(values))root.style.setProperty('--ka-snow-'+key,value.toFixed(3)+'px');
    for(const [el,at] of brushed){
      if(el.isConnected && elapsed>=at && elapsed-at<3000)continue;
      el.removeAttribute('data-brushed');brushed.delete(el);
    }
  }
  function pile(){
    const t=clamp(elapsed/duration);
    banks(t);
    const base=width<720||height<550?43:60;
    sheet.style.transform='translateY('+(height-base-(height+75-base)*(.38*t+.62*t**3))+'px)';
  }
  function reset(){
    cancelAnimationFrame(frame);
    for(const el of document.querySelectorAll('[data-thaw],[data-brushed]')){
      el.removeAttribute('data-thaw');el.removeAttribute('data-brushed');
    }
    brushed.clear();
    elapsed=0;last=performance.now();route=here();state='idle';
    if(!stage)return;
    stage.dataset.phase=state;stage.style.pointerEvents='none';
    hint.hidden=true;actor.hidden=true;sheet.style.maskImage='none';pile();
  }
  function show(){
    if(!stage||state!=='idle'||document.hidden||Date.now()>=end)return false;
    elapsed=duration;pile();state='waiting';stage.dataset.phase=state;
    stage.style.pointerEvents='auto';actor.hidden=false;hint.hidden=false;
    began=performance.now();paint(began);return true;
  }
  function clear(e){
    if(state==='idle'&&e.key==='Escape'){reset();return}
    if(state!=='waiting')return;
    if(e.type==='keydown' && !['Escape','Enter',' '].includes(e.key))return;
    if(e.type==='touchstart')e.preventDefault();
    if(e.type==='keydown'){e.preventDefault();e.stopPropagation()}
    for(const el of document.querySelectorAll('[data-frost]'))el.dataset.thaw='';
    state='clearing';stage.dataset.phase=state;hint.hidden=true;
    cancelAnimationFrame(frame);began=performance.now();paint(began);
  }
  function oval(x,y,rx,ry,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,7);ctx.fill();
  }
  function stroke(points,color,line){
    ctx.beginPath();ctx.lineCap='round';ctx.lineJoin='round';
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.strokeStyle=color;ctx.lineWidth=line;ctx.stroke();
  }
  function monster(x,y,s,t,happy){
    ctx.save();ctx.translate(x,y);ctx.scale(s,s);
    const blue='#244d72',ice='#ace4f8',white='#f9fdff';
    oval(0,133,109,14,'#3e709739');
    for(const d of [-1,1]){
      oval(d*47,111+Math.sin(t*10)*d*5,40,22,blue);
      stroke([[d*67,18],[d*106,58+Math.sin(t*5)*14]],blue,46);
      stroke([[d*67,18],[d*106,58+Math.sin(t*5)*14]],ice,37);
      // Curved horns behind the hood
      ctx.beginPath();ctx.moveTo(d*58,-54);ctx.quadraticCurveTo(d*113,-75,d*83,-139);
      ctx.quadraticCurveTo(d*82,-99,d*39,-90);ctx.closePath();ctx.fillStyle='#ffce81';ctx.fill();ctx.strokeStyle=blue;ctx.lineWidth=4;ctx.stroke();
    }
    oval(0,42,88,80,blue);oval(0,40,83,76,ice);oval(0,54,58,57,white);
    for(let i=0;i<18;i++){
      const a=i*Math.PI/9;oval(Math.cos(a)*72,-41+Math.sin(a)*78,19,20,white);
    }
    oval(0,-40,79,86,white);oval(0,-44,65,73,'#80bed7');
    if(sprites.length){
      ctx.drawImage(sprites[0],-56,-115,112,143);
      ctx.drawImage(sprites[happy||t%3<.14?2:1],-31.56,-80.27,64.65,34.73);
      ctx.drawImage(sprites[happy?4:3],-32.58,-45.54,65.16,42.9);
    }else{
      for(const d of [-1,1])oval(d*23,-50,7,10,blue);
      stroke([[-13,-24],[0,-17],[13,-24]],blue,5);
    }
    stroke([[-63,20],[0,34],[65,19]],'#ed654d',19);
    stroke([[41,28],[70,65],[95,60]],'#ed654d',17);
    ctx.fillStyle=blue;ctx.font='bold 18px system-ui';ctx.textAlign='center';ctx.fillText('UĞUR',0,happy?57:78);
    if(happy){
      stroke([[-105,53],[112,100]],'#a46445',10);
      stroke([[72,91],[79,145],[144,132],[111,100]],'#3177a8',16);
      stroke([[79,145],[144,132]],white,6);
    }
    ctx.restore();
  }
  function paint(now){
    if(!stage)return;
    if(here()!==route||Date.now()>=end){reset();return}
    const quiet=reduced(), t=(now-began)/1000, cx=width/2,cy=height*.46;
    const scale=Math.min(1.35,width/365,height/490);
    ctx.clearRect(0,0,width,height);
    if(state==='waiting'){
      monster(cx,cy+(quiet?0:Math.sin(t*3)*6),scale*(quiet?1:ease(t/.55)),quiet?1:t,false);
    }else if(state==='clearing'){
      if(quiet||t>=2.65){reset();return}
      const p=clamp(t/1.52), radius=Math.hypot(cx,Math.max(cy,height-cy))*p;
      const a=p*8.5;
      const x=cx+Math.cos(a)*Math.min(cx*.64,cx-145*scale,radius)*Math.sin(Math.PI*p);
      const y=cy+Math.sin(a)*Math.min(height*.23,radius)*Math.sin(Math.PI*p);
      // A widening spiral clears the banks outwards, then the ice closes.
      if(p<1){
        const cut=radius*1.08;
        sheet.style.maskImage='radial-gradient(circle at '+cx+'px '+(cy+75)+'px,transparent '+cut+'px,#000 '+(cut+8)+'px)';
        for(let i=0;i<90;i++){
          const angle=i*2.4+t*.4,dist=cut+Math.sin(i*13+t*9)*32;
          oval(cx+Math.cos(angle)*dist,cy+Math.sin(angle)*dist,2+i%6,2+i%6,'#e0f6ffed');
        }
      }else sheet.style.transform='translateY('+height+'px)';
      const crack=clamp((t-1.28)*3.7)*clamp((2.63-t)*4);
      if(crack>0){
        ctx.save();ctx.translate(cx,cy);ctx.scale(scale*crack,scale*crack);
        for(let i=0;i<7;i++){
          ctx.rotate(2*Math.PI/7);
          stroke([[0,0],[63,-14],[96,1],[131,-21],[169,-15]],'#84dcff',3);
          stroke([[96,1],[120,29],[144,31]],'#c9f7ff',2);
        }
        oval(0,0,106,60,'#90e9ff');oval(0,0,99,54,'#152d50');oval(0,0,81,42,'#07162e');
        ctx.restore();
      }
      monster(x,y,scale*(1-ease((t-1.78)/.62)),t,true);
    }else return;
    if(!quiet)frame=requestAnimationFrame(paint);
  }
  function advance(){
    const now=performance.now();
    if(here()!==route)reset();
    if(!document.hidden && state==='idle'){
      elapsed+=Math.max(0,now-last);pile();
      if(elapsed>=duration)show();
    }
    last=now;
  }
  function startDrift(){
    listeners=new AbortController();
    const options={signal:listeners.signal};
    stage=document.createElement('div');stage.id='ka-drift';
    sheet=document.createElement('canvas');actor=document.createElement('canvas');
    hint=document.createElement('button');hint.type='button';hint.textContent='Karları temizle';
    stage.append(sheet,actor,hint);document.body.appendChild(stage);reset();size();
    fetch('/winter-ugur.json',options).then(r=>r.json()).then(data=>Promise.all(data.map(async src=>{
      const image=new Image();image.src=src;await image.decode();return image;
    }))).then(images=>{sprites=images;if(state==='waiting'&&reduced())paint(performance.now())}).catch(()=>{});
    watchEdges();
    tick=setInterval(advance,1000);
    window.addEventListener('resize',size,options);
    for(const name of ['click','pointermove','touchstart'])stage.addEventListener(name,clear,options);
    window.addEventListener('keydown',clear,{...options,capture:true});
    document.addEventListener('visibilitychange',()=>{last=performance.now()},options);
    window.addEventListener('kaps:winter-show',event=>{event.detail.started=show()},options);
    window.addEventListener('kaps:winter-route',reset,options);
  }
  function stopDrift(){
    observer?.disconnect();changes?.disconnect();brushed.clear();
    for(const el of document.querySelectorAll('[data-frost]')){
      for(const key of ['frost','frostStatic','frostInset','brushed','thaw'])delete el.dataset[key];
    }
    for(const key of ['bank','ridge','lip','cap'])root.style.removeProperty('--ka-snow-'+key);
    clearInterval(tick);cancelAnimationFrame(frame);listeners?.abort();stage?.remove();stage=null;
  }
  sync();
  window.addEventListener('pageshow',sync);
  document.addEventListener('visibilitychange',sync);
})();

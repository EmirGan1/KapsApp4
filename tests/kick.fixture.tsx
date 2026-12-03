import '../src/index.css';
import React,{createRef}from'react';import{createRoot}from'react-dom/client';import DerbyDreamCanvas from'../src/components/newYearDraw/DerbyDreamCanvas';
const ref=createRef<any>();document.body.style.cssText='margin:0;background:#070b18';createRoot(document.getElementById('root')!).render(<div style={{position:'relative',width:'100vw',height:'100vh'}}><DerbyDreamCanvas ref={ref}/></div>);(window as any).paint=(u:number)=>ref.current?.renderFrame({mode:'dream',dreamU:u,shatterU:1,wakeupU:0,ambientTime:20,reducedMotion:false});

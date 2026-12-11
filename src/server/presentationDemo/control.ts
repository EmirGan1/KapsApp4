import { request } from 'node:http';
import type { Express, Request } from 'express';
const ORIGIN='https://demo.kapsapp.online';
type Status={active:boolean;expiresAt:number|null};
type Action='status'|'start'|'stop';
export function demoControl(action:Action):Promise<Status> {
  return new Promise((resolve,reject)=>{
    const req=request({socketPath:'/run/kapsapp-presentation-demo/control.sock',path:'/'+action,method:action==='status'?'GET':'POST',timeout:3000},res=>{
      let body='';
      res.setEncoding('utf8');
      res.on('data',c=>{body+=c;if(body.length>2048)req.destroy(new Error('invalid response'));});
      res.on('error',reject);
      res.on('end',()=>{
        try {
          const s=JSON.parse(body);
          if(res.statusCode!==200 || typeof s.active!=='boolean' || (s.active && (!Number.isFinite(s.expiresAt)||s.expiresAt<=Date.now()))) throw new Error('demo unavailable');
          resolve({active:s.active,expiresAt:s.active?s.expiresAt:null});
        }catch(e){reject(e);}
      });
    });
    req.on('timeout',()=>req.destroy(new Error('demo control timeout')));
    req.on('error',reject);req.end();
  });
}
export function registerPresentationDemoControl(app:Express,options:{
  enabled:boolean;
  authenticate:(req:Request)=>Promise<{username?:unknown}|null>;
  control?:(action:Action)=>Promise<Status>;
}) {
  const control=options.control??demoControl;
  app.get('/api/presentation-demo/status',async(_req,res)=>{
    res.set('Cache-Control','no-store');
    if(!options.enabled)return res.json({available:false,active:false});
    try{const s=await control('status');return res.json({available:true,...s,url:s.active?ORIGIN:null});}
    catch{return res.json({available:false,active:false});}
  });
  for(const action of ['start','stop'] as const)app.post('/api/presentation-demo/'+action,async(req,res)=>{
    res.set('Cache-Control','no-store');
    // Never authorize with a claimed username, generic admin role, query/body token or cookie.
    if(typeof req.headers.authorization!=='string'||!/^Bearer [^\s,]+$/.test(req.headers.authorization))return res.status(401).json({error:'Oturum gerekli.'});
    let u:{username?:unknown}|null;
    try{u=await options.authenticate(req);}catch{return res.status(403).json({error:'Yetki doğrulanamadı.'});}
    if(String(u?.username??'').trim().toLowerCase()!=='emirgan')return res.status(403).json({error:'Yalnızca Emirgan hesabı yetkili.'});
    if(!options.enabled)return res.status(503).json({error:'Deneme hizmeti yapılandırılmamış.'});
    try{const s=await control(action);return res.json({available:true,...s,url:s.active?ORIGIN:null});}
    catch{return res.status(503).json({error:'İzole deneme hizmetine erişilemiyor.'});}
  });
}

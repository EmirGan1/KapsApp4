import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {page} from './tripPage.mjs'

// Only encrypted bytes leave the browser. Keep them outside static roots.
export function registerPrivateTrip(app, db, deviceBan, raw) {
  const base = '/api/private-trip'
  const root = path.join(os.homedir(), '.kaps-private-v1')
  const valid = /^(plan|[a-f0-9]{32})$/
  const revision = async file => {
    try { const info=await fs.stat(file,{bigint:true}); return info.ino+'-'+info.mtimeNs }
    catch (e) { if(e.code==='ENOENT') return 'new'; throw e }
  }
  app.use(base, deviceBan, async (req,res,next)=>{
    res.set({'Cache-Control':'private, no-store', 'X-Robots-Tag':'noindex', 'X-Content-Type-Options':'nosniff'})
    const bearer = /^Bearer ([^\s]{12,512})$/.exec(req.headers.authorization || '')
    if(!bearer) return res.sendStatus(401)
    try {
      const result = await db.execute({sql:`SELECT u.id FROM users u JOIN user_sessions s ON u.id=s.user_id
        WHERE s.token=? AND s.expires_at>? AND lower(u.username)='emirgan'
        AND u.status='approved' AND coalesce(u.is_banned,0)=0 AND coalesce(u.isBanned,0)=0`,
        args:[bearer[1],new Date().toISOString()]})
      if(result.rows.length!==1 || !/^\d+$/.test(String(result.rows[0].id))) return res.sendStatus(403)
      res.locals.dir=path.join(root,String(result.rows[0].id))
      next()
    } catch {res.sendStatus(503)}
  })
  app.get(base,(_,res)=>res.json({page}))
  const handle = fn => async(req,res)=>{
    try{
      const dir=res.locals.dir
      await fs.mkdir(dir,{recursive:true,mode:0o700})
      if(req.params.id && !valid.test(req.params.id)) return res.sendStatus(400)
      await fn(req,res,dir,path.join(dir,req.params.id||'plan'))
    }catch(e){if(!res.headersSent) res.sendStatus(e.code==='ENOENT'?404:503);else res.end()}
  }
  app.get(base+'/data/:id',handle(async(req,res,dir,file)=>{
    const f=await fs.open(file,'r')
    try{
      const info=await f.stat({bigint:true})
      res.set('X-Version',info.ino+'-'+info.mtimeNs)
      res.type('application/octet-stream').send(await f.readFile())
    }finally{await f.close()}
  }))
  // Independent immutable file objects. The plan is the encrypted index.
  app.put(base+'/data/:id',raw,handle(async(req,res,dir,file)=>{
    if(!Buffer.isBuffer(req.body)||req.body.length<28) return res.sendStatus(400)
    const tmp=path.join(dir,'.'+randomUUID())
    const lock=path.join(dir,'.write')
    try {await fs.mkdir(lock)} catch(e){if(e.code==='EEXIST')return res.sendStatus(409); throw e}
    try {
      const v=await revision(file)
      if(v!==req.headers['x-version'] || (req.params.id!=='plan' && v!=='new'))return res.sendStatus(409)
      if(v==='new' && (await fs.readdir(dir)).length>600)return res.sendStatus(507)
      await fs.writeFile(tmp,req.body,{mode:0o600,flag:'wx'})
      await fs.rename(tmp,file)
      res.json({version:await revision(file)})
    }finally{
      await fs.rm(tmp,{force:true}).finally(()=>fs.rmdir(lock))
    }
  }))
  app.delete(base+'/data/:id',handle(async(req,res,dir,file)=>{
    if(req.params.id==='plan')return res.sendStatus(400)
    await fs.rm(file,{force:true})
    res.sendStatus(204)
  }))
}

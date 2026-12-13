import { installMods, mods } from './modpack';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { registerStagedUploads } from '../stagedUploads';
import type { Express, RequestHandler } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { MinecraftService, McError } from "./service";

type Schedule = {
  enabled: boolean;
  time: string;
  action: "backup" | "restart";
  lastRun?: string;
};
export function registerMinecraft(
  app: Express,
  authenticate: RequestHandler,
  service = new MinecraftService(),
  readAuthenticate: RequestHandler = authenticate,
) {
  const base = "/api/admin/minecraft";
  let job: {
    action: string;
    state: string;
    message: string;
    startedAt: string;
    endedAt?: string;
  } | null = null;
  let schedule: Schedule = { enabled: false, time: "04:00", action: "backup" };
  let scheduleReady = false;
  const scheduleFile = path.join(service.storage, "schedule.json");
  const saveSchedule = async () => {
    await fs.mkdir(service.storage, { recursive: true, mode: 0o700 });
    await fs.writeFile(scheduleFile + ".tmp", JSON.stringify(schedule), {
      mode: 0o600,
    });
    await fs.rename(scheduleFile + ".tmp", scheduleFile);
  };
  fs.readFile(scheduleFile, "utf8")
    .then((raw) => {
      const saved = JSON.parse(raw);
      if (
        typeof saved.enabled === "boolean" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(saved.time) &&
        ["backup", "restart"].includes(saved.action)
      )
        schedule = saved;
    })
    .catch((e) => {
      if (e.code !== "ENOENT")
        console.error("[minecraft] Schedule could not be read");
    })
    .finally(() => {
      scheduleReady = true;
    });
  const actor = (req: any) => String(req.adminUser?.username || "unknown");
  // The existing admin middleware authenticates the session; infrastructure control is owner-only.
  app.use(base, authenticate, (req: any, res, next) => {
    const user = req.adminUser;
    if (
      Number(user?.is_banned) === 1 ||
      user?.isBanned === true ||
      (String(user?.username).toLowerCase() !== "emirgan" &&
        String(user?.role).toUpperCase() !== "ROOT")
    )
      return res
        .status(403)
        .json({
          error: "MC sunucu yönetimi yalnızca Emirgan / ROOT için açık.",
        });
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const wrap =
    (fn: (req: any, res: any) => Promise<unknown>): RequestHandler =>
    async (req, res) => {
      try {
        await fn(req, res);
      } catch (e: any) {
        const status =
          e instanceof McError
            ? e.status
            : e.code === "ENOENT"
              ? 404
              : e.code === "EACCES" || e.code === "EPERM"
                ? 503
                : 500;
        res
          .status(status)
          .json({
            error:
              e instanceof McError
                ? e.message
                : status === 404
                  ? "Dosya bulunamadı. Sunucu kurulumu ve klasör izinlerini kontrol edin."
                  : status === 503
                    ? "Sunucu dosya veya servis izni eksik. Kurulum rehberini kontrol edin."
                    : "İşlem tamamlanamadı. Sunucu bağlantısını, disk alanını ve servis izinlerini kontrol edin.",
          });
      }
    };
  let publicCache: { at: number; data: any } | null = null;
  let publicPending: Promise<any> | null = null;
  app.get('/api/minecraft/status', readAuthenticate, wrap(async (_req,res) => {
    if(!publicCache || Date.now()-publicCache.at>5000) {
      if(!publicPending) publicPending=(async()=>{
        const [status,props,icon]=await Promise.all([service.status(),service.props().catch(()=>null),service.serverIcon().catch(()=>null)]);
        const data={name:'KapsMC',address:status.address,state:status.state,players:status.online,maxPlayers:status.maxPlayers,
          description:(props?.motd||'KapsMC topluluk sunucusu').replace(/§[0-9a-fk-or]/gi,''),
          whitelist:props?props['white-list']==='true':null,edition:'Java + Bedrock Edition',bedrockAddress:'82.153.241.189',
          icon:icon?'data:image/png;base64,'+icon.toString('base64'):null,time:status.time};
        publicCache={at:Date.now(),data};return data;
      })().finally(()=>{publicPending=null;});
      await publicPending;
    }
    res.setHeader('Cache-Control','no-store');res.json(publicCache!.data);
  }));
  app.get(base+'/icon', wrap(async (_req,res)=>{const image=await service.serverIcon();res.json({dataUrl:image?'data:image/png;base64,'+image.toString('base64'):null});}));
  const iconUpload=multer({storage:multer.memoryStorage(),limits:{fileSize:512*1024,files:1,fieldSize:1024}}).single('file');
  app.post(base+'/icon', (req,res,next)=>iconUpload(req,res,error=>error?res.status(400).json({error:'Görsel 512 KB altında bir PNG olmalı.'}):next()),wrap(async(req,res)=>{
    if(!req.file)throw new McError('Görsel seçin.');
    await service.audit(actor(req),'icon','Sunucu listesi görseli');
    const result=await service.saveServerIcon(req.file.buffer);publicCache=null;res.json(result);
  }));
  const incoming=path.join(service.storage,'imports');
  const worldUpload=multer({storage:multer.diskStorage({
    destination:(_req,_file,cb)=>{void fs.mkdir(incoming,{recursive:true,mode:0o700}).then(()=>cb(null,incoming),error=>cb(error,incoming));},
    filename:(_req,_file,cb)=>cb(null,randomUUID()+'.zip'),
  }),limits:{fileSize:300*1024*1024,files:1,fieldSize:8192}}).single('file');
  const receiveWorld=registerStagedUploads(app,incoming,async(req:any)=>({id:req.adminUser?.id??actor(req)}),base+'/staged-world');
  app.get(base+'/mods',wrap(async(_req,res)=>res.json(await mods(service))));
  const receivePack=registerStagedUploads(app,incoming,async(req:any)=>({id:req.adminUser?.id??actor(req)}),base+'/staged-mods');
  app.post(base+'/mods/import',wrap(async(req,res)=>{
    await receivePack(req,res,req.adminUser?.id??actor(req),worldUpload,async error=>{
      const archive=req.file?.path;
      if(error || !archive) return res.status(400).json({error:'En fazla 300 MB ZIP veya MRPACK seçin.'});
      try {
        if(req.body.confirm!=='MODLARI DEĞİŞTİR') throw new McError('Kurulum onayı eksik.');
        await service.stopped();
        const result=await queue(actor(req),'Mod paketi',async()=>{
          try {return await installMods(service,archive);}
          finally {await fs.rm(archive,{force:true});}
        });
        res.status(202).json(result);
      } catch(e:any) {
        await fs.rm(archive,{force:true});
        res.status(e instanceof McError?e.status:500).json({error:e instanceof McError?e.message:'Paket işlemi başlatılamadı.'});
      }
    });
  }));
  app.post(base+'/worlds/import',wrap(async(req,res)=>{
    await receiveWorld(req,res,req.adminUser?.id??actor(req),worldUpload,async error=>{
      if(error)return res.status(400).json({error:'Dünya yüklenemedi. En fazla 300 MB ZIP seçin.'});
      const archive=req.file?.path;
      if(!archive)return res.status(400).json({error:'Dünya ZIP dosyası seçin.'});
      try {
        if(req.body.confirm!=='DÜNYAYI DEĞİŞTİR')throw new McError('Dünya değiştirme onayını yazın.');
        const result=await queue(actor(req),'Dünya değişimi',async()=>{
          try{return await service.importWorld(archive);}finally{await fs.rm(archive,{force:true});publicCache=null;}
        });
        res.status(202).json(result);
      } catch(error:any) {await fs.rm(archive,{force:true});res.status(error instanceof McError?error.status:500).json({error:error instanceof McError?error.message:'Dünya yüklemesi başlatılamadı.'});}
    });
  }));
  const mutate = async (
    req: any,
    action: string,
    detail: string,
    fn: () => Promise<unknown>,
  ) => {
    // If persistent audit cannot be written, do not execute an infrastructure mutation.
    await service.audit(actor(req), action, detail);
    return fn();
  };
  const queue = async (
    owner: string,
    action: string,
    fn: () => Promise<any>,
  ) => {
    if (job?.state === "running" || service.busy)
      throw new McError("Başka bir işlem devam ediyor.", 409);
    await service.audit(owner, action, "Başlatıldı");
    if (job?.state === "running" || service.busy) throw new McError("Başka bir işlem devam ediyor.", 409);
    job = {
      action,
      state: "running",
      message: "İşlem devam ediyor.",
      startedAt: new Date().toISOString(),
    };
    const current = job;
    void fn()
      .then((result) => {
        current.state = "success";
        current.message = result.message || "Tamamlandı.";
      })
      .catch((e) => {
        current.state = "error";
        current.message =
          e instanceof McError
            ? e.message
            : "İşlem başarısız. Disk alanını ve sunucu izinlerini kontrol edin.";
      })
      .finally(async () => {
        current.endedAt = new Date().toISOString();
        await service.audit(owner, action, current.message).catch(() => {});
      });
    return { message: "İşlem başlatıldı. İlerleme panelde gösteriliyor." };
  };
  app.get(
    base + "/status",
    wrap(async (_req, res) => res.json({ ...(await service.status()), job })),
  );
  app.get(
    base + "/logs",
    wrap(async (_req, res) => res.json({ text: await service.logs() })),
  );
  app.post(
    base + "/power",
    wrap(async (req, res) =>
      res.json(
        await mutate(req, "power", String(req.body.action), () =>
          service.power(req.body.action),
        ),
      ),
    ),
  );
  app.post(
    base + "/command",
    wrap(async (req, res) =>
      res.json(
        await mutate(
          req,
          "command",
          String(req.body.command).split(" ")[0],
          () =>
            service.exclusive("Konsol komutu", async () => ({
              output: await service.command(req.body.command),
            })),
        ),
      ),
    ),
  );
  app.get(
    base + "/settings",
    wrap(async (_req, res) => res.json(await service.settings())),
  );
  app.put(
    base + "/settings",
    wrap(async (req, res) =>
      res.json(
        await mutate(req, "settings", "Sunucu ayarları", () =>
          service.saveSettings(req.body.values, req.body.revision),
        ),
      ),
    ),
  );
  app.get(
    base + "/players",
    wrap(async (_req, res) => res.json(await service.players())),
  );
  app.post(
    base + "/players",
    wrap(async (req, res) =>
      res.json(
        await mutate(
          req,
          "player",
          `${req.body.action}: ${req.body.name}`,
          () =>
            service.exclusive("Oyuncu işlemi", () =>
              service.playerAction(req.body.action, req.body.name),
            ),
        ),
      ),
    ),
  );
  app.get(
    base + "/files",
    wrap(async (_req, res) => res.json(await service.files())),
  );
  app.get(
    base + "/file",
    wrap(async (req, res) =>
      res.json(await service.file(String(req.query.name || ""))),
    ),
  );
  app.put(
    base + "/file",
    wrap(async (req, res) =>
      res.json(
        await mutate(req, "file", String(req.body.name), () =>
          service.saveFile(req.body.name, req.body.content, req.body.revision),
        ),
      ),
    ),
  );
  app.get(
    base + "/worlds",
    wrap(async (_req, res) => res.json(await service.worlds())),
  );
  app.get(
    base + "/plugins",
    wrap(async (_req, res) => res.json(await service.plugins())),
  );
  app.post(
    base + "/plugins/toggle",
    wrap(async (req, res) =>
      res.json(
        await mutate(req, "plugin", String(req.body.name), () =>
          service.togglePlugin(req.body.name),
        ),
      ),
    ),
  );
  app.get(
    base + "/backups",
    wrap(async (_req, res) => res.json(await service.backups())),
  );
  app.post(
    base + "/backups",
    wrap(async (req, res) =>
      res
        .status(202)
        .json(
          await queue(actor(req), "Yedekleme", () => service.createBackup()),
        ),
    ),
  );
  app.post(
    base + "/backups/restore",
    wrap(async (req, res) => {
      if (req.body.confirm !== "GERİ YÜKLE")
        throw new McError("Geri yüklemeyi onaylayın.");
      res
        .status(202)
        .json(
          await queue(actor(req), "Geri yükleme", () =>
            service.restore(req.body.name),
          ),
        );
    }),
  );
  app.get(
    base + "/backups/download",
    wrap(async (req, res) => {
      const filename = await service.backupPath(String(req.query.name || ""));
      await service.audit(actor(req), "download", path.basename(filename));
      res.download(filename);
    }),
  );
  app.get(
    base + "/history",
    wrap(async (_req, res) => res.json(await service.history())),
  );
  app.get(
    base + "/schedule",
    wrap(async (_req, res) => {
      if (!scheduleReady) throw new McError("Zamanlama yükleniyor.", 503);
      res.json(schedule);
    }),
  );
  app.put(
    base + "/schedule",
    wrap(async (req, res) => {
      if (!scheduleReady) throw new McError("Zamanlama yükleniyor.", 503);
      const { enabled, time, action } = req.body;
      if (
        typeof enabled !== "boolean" ||
        typeof time !== "string" ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        !["backup", "restart"].includes(action)
      )
        throw new McError("Geçersiz zamanlama.");
      await service.audit(
        actor(req),
        "schedule",
        `${enabled} ${time} ${action}`,
      );
      const previous = schedule;
      schedule = { ...schedule, enabled, time, action };
      try {
        await saveSchedule();
      } catch (e) {
        schedule = previous;
        throw e;
      }
      res.json({
        message: "Günlük zamanlama kaydedildi. Saat dilimi: İstanbul.",
      });
    }),
  );
  let ticking = false;
  const timer = setInterval(async () => {
    if (
      !scheduleReady ||
      !schedule.enabled ||
      ticking ||
      service.busy ||
      job?.state === "running"
    )
      return;
    const parts = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date());
    const day = parts.slice(0, 10),
      time = parts.slice(11, 16);
    if (time !== schedule.time || schedule.lastRun === day) return;
    ticking = true;
    try {
      schedule.lastRun = day;
      await saveSchedule();
      await queue("scheduler", schedule.action, async () => {
        if (schedule.action === "restart") return service.power("restart");
        // Automatic snapshots only run while stopped; never disconnect players silently.
        return service.createBackup();
      });
    } catch {
      console.error("[minecraft] Scheduled operation failed");
    } finally {
      ticking = false;
    }
  }, 15000);
  timer.unref();
  return () => clearInterval(timer);
}

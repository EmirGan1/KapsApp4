import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { McError, type MinecraftService } from "./service";

// Keep ZIP parsing, decompression and downloads outside the web process.
// Never extract arbitrary paths or launch any uploaded installer.
const worker = String.raw`
import sys, os, json, re, hashlib, stat, zipfile, urllib.request, resource
resource.setrlimit(resource.RLIMIT_AS,(512*1024**2,512*1024**2))
resource.setrlimit(resource.RLIMIT_CPU,(120,120))
archive, target = sys.argv[1:]
names=set()
total=0
def check(ok,message):
 if not ok: raise ValueError(message)
class Direct(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args): return None
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),Direct())
def save(name,stream,digest=None):
 global total
 check(re.fullmatch(r'[A-Za-z0-9_+\[\](). -]{1,180}\.jar',name,re.I) and not name.startswith(('.',' ')), 'Geçersiz mod adı.')
 check(name.lower() not in names and len(names)<400,'Yinelenen mod adı veya 400 mod sınırı aşıldı.')
 names.add(name.lower())
 h=hashlib.sha512()
 file=os.path.join(target,name)
 with open(file,'xb') as out:
  while True:
   b=stream.read(131072)
   if not b: break
   total+=len(b)
   check(total<=1024**3 and out.tell()+len(b)<=200*1024**2,'Paket açılınca 1 GB veya tek mod 200 MB sınırını aşıyor.')
   h.update(b)
   out.write(b)
 if digest: check(h.hexdigest()==digest,'Modrinth dosya özeti uyuşmuyor.')
 with zipfile.ZipFile(file) as jar:
  check(any(x in jar.NameToInfo for x in ('fabric.mod.json','quilt.mod.json','META-INF/mods.toml','META-INF/neoforge.mods.toml','mcmod.info')), 'Mod tanımı bulunamadı. Yalnızca mod JAR dosyalarını ekleyin.')
def install():
 check(os.stat(archive).st_size<=300*1024**2,'En fazla 300 MB yükleyin.')
 with zipfile.ZipFile(archive) as z:
  check(len(z.infolist())<=12000,'Çok fazla dosya.')
  for f in z.infolist():
   parts=f.filename.rstrip('/').split('/')
   check(not f.flag_bits&1 and stat.S_IFMT(f.external_attr>>16) in (0,stat.S_IFREG,stat.S_IFDIR) and not any(x in ('','.','..') for x in parts) and not re.search(r'[:\\\x00-\x1f]',f.filename),'Güvensiz arşiv yolu veya şifreli dosya.')
  index='modrinth.index.json'
  if index in z.NameToInfo:
   check(z.getinfo(index).file_size<=4194304,'Paket dizini çok büyük.')
   data=json.loads(z.read(index))
   check(data.get('game')=='minecraft' and data.get('formatVersion')==1,'Modrinth biçimi desteklenmiyor.')
   for item in data['files']:
    if not re.fullmatch('mods/[^/]+[.]jar',item['path'],re.I) or item.get('env',{}).get('server')=='unsupported': continue
    url=next((x for x in item['downloads'] if re.fullmatch(r'https://cdn\.modrinth\.com/data/[A-Za-z0-9]+/versions/[A-Za-z0-9]+/[^/?#\\\s]+',x)),None)
    digest=item['hashes']['sha512']
    check(url and re.fullmatch('[0-9a-f]{128}',digest),'Modrinth CDN bağlantısı veya SHA-512 bilgisi eksik.')
    with opener.open(url,timeout=25) as stream: save(item['path'][5:],stream,digest)
  nested=any('/mods/' in '/'+n for n in z.NameToInfo)
  for f in z.infolist():
   if f.is_dir() or not f.filename.lower().endswith('.jar'): continue
   parts=f.filename.split('/')
   if index in z.NameToInfo:
    if parts[:-1] not in (['overrides','mods'],['server-overrides','mods']): continue
   elif not (len(parts)==1 and not nested or len(parts) in (2,3) and parts[-2]=='mods'): continue
   with z.open(f) as stream: save(parts[-1],stream)
 check(names,'Pakette sunucu modu yok. ZIP içinde mods/ klasörü veya doğrudan mod JAR dosyaları olmalı.')
 print(json.dumps(len(names)))
try: install()
except ValueError as e:
 print(json.dumps(str(e)[:180]) if type(e) is ValueError else '"Paket dizini okunamadı."')
except Exception:
 print('"Paket okunamadı. ZIP içeriğini ve Modrinth erişimini kontrol edin."')
`;

export async function mods(service:MinecraftService) {
  try {
    const dir=await service.safe('mods');
    return (await fs.readdir(dir,{withFileTypes:true})).filter(e=>e.isFile() && /\.jar$/i.test(e.name)).map(e=>e.name).sort();
  } catch(e:any) { if(e.code==='ENOENT') return []; throw e; }
}

export async function installMods(service:MinecraftService, archive:string) {
  return service.exclusive('Mod paketi kuruluyor', async()=>{
    await service.stopped();
    if ((await fs.lstat(service.root)).isSymbolicLink()) throw new McError('Sunucu dizinini kontrol edin.');
    const dest=path.join(service.root,'mods');
    const existing=await fs.lstat(dest).catch(e=>{if(e.code!=='ENOENT') throw e;return null;});
    if(existing && !existing.isDirectory()) throw new McError('mods için gerçek bir klasör gerekli.');
    const level=path.resolve(service.root,(await service.props())['level-name']||'world');
    if(level===dest || level.startsWith(dest+path.sep) || (existing && (await fs.readdir(dest)).includes('level.dat')))
      throw new McError('mods klasörü dünya verisi içeriyor. İşlem iptal edildi.');
    const space=await fs.statfs(service.root);
    if(space.bavail*space.bsize<1.25*1024**3) throw new McError('Kurulum için en az 1,25 GB boş alan gerekli.');
    const stage=await fs.mkdtemp(path.join(service.root,'.panel-world-mods-'));
    const next=path.join(stage,'next'), old=path.join(stage,'previous');
    let preserve=false;
    try {
      await fs.mkdir(next,{mode:0o755});
      const {stdout}=await promisify(execFile)('python3',['-I','-c',worker,archive,next],{timeout:600000,maxBuffer:32768})
        .catch(()=>{throw new McError('Python 3 çalıştırılamadı veya paket işlemi zaman aşımına uğradı.');});
      const count=JSON.parse(stdout);
      if(!Number.isInteger(count)||count<1) throw new McError(String(count));
      const owner=existing || await fs.stat(service.root);
      // Respect the original Minecraft service account when the panel has permission.
      for(const item of [...(await fs.readdir(next)).map(name=>path.join(next,name)),next]) {
        if(process.getuid?.()===0) await fs.chown(item,owner.uid,owner.gid);
        await fs.chmod(item,item===next ? 0o755 : 0o644);
      }
      service.busy='Mevcut sunucunun tam yedeği alınıyor';
      const backup=await service.makeBackup();
      service.busy='Modlar yerleştiriliyor';
      await service.stopped();
      if(existing) await fs.rename(dest,old);
      try { await fs.rename(next,dest); }
      catch(e) {
        if(existing) await fs.rename(old,dest).catch(()=>{preserve=true;throw new McError('Eski modlar '+old+' konumunda. Sunucuyu başlatmadan önce geri yükleyin.');});
        throw e;
      }
      return {message:count+' mod kuruldu. Sunucu kapalı. Yedek '+backup.name};
    } finally {if(!preserve) await fs.rm(stage,{recursive:true,force:true});}
  });
}

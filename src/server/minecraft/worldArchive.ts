import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { McError } from './service';
const exec = promisify(execFile);
// ZIP parsing/extraction runs in a separate, bounded-memory process, not the web event loop.
const script = String.raw`
import sys,zipfile,pathlib,stat,shutil,json,gzip,io,struct,os
archive,output=sys.argv[1:3]
uid,gid,dirmode=map(int,sys.argv[3:6])
MAX=4*1024**3
with zipfile.ZipFile(archive) as z:
 infos=z.infolist()
 if not infos or len(infos)>100000: raise ValueError('ZIP boş veya çok fazla dosya içeriyor')
 names={};total=0
 for f in infos:
  name=f.filename
  p=pathlib.PurePosixPath(name)
  mode=stat.S_IFMT(f.external_attr>>16)
  if not name or name.startswith('/') or '\\' in name or ':' in name or any(x in ('..','.') for x in name.rstrip('/').split('/')) or any(ord(c)<32 for c in name) or mode not in (0,stat.S_IFREG,stat.S_IFDIR) or f.flag_bits&1:
   raise ValueError('Güvensiz veya şifreli ZIP içeriği')
  normalized=str(p)
  if normalized in names: raise ValueError('ZIP içinde yinelenen yol')
  names[normalized]=f;total+=f.file_size
  if total>MAX or f.file_size>512*1024**2 or f.file_size>max(1024**2,f.compress_size*250): raise ValueError('ZIP açılmış boyut sınırını aşıyor')
 candidates=[pathlib.PurePosixPath(n).parent for n,f in names.items() if pathlib.PurePosixPath(n).name=='level.dat' and not f.is_dir() and not pathlib.PurePosixPath(n).parent.name.endswith(('_nether','_the_end'))]
 if len(candidates)!=1: raise ValueError('ZIP tek bir Java dünyası içermeli; level.dat bulunamadı veya birden fazla dünya var')
 world=candidates[0];prefix='' if str(world)=='.' else str(world)+'/'
 siblings={}
 if prefix:
  for key,suffix in [('nether','_nether'),('end','_the_end')]:
   candidate=str(world.parent/(world.name+suffix))+'/'
   if any(n.startswith(candidate) for n in names): siblings[key]=candidate
 # Check the Java gzip NBT container and root Data compound, rejecting Bedrock saves.
 level=names[prefix+'level.dat']
 if level.file_size>8*1024**2: raise ValueError('level.dat çok büyük')
 raw=z.read(level)
 with gzip.GzipFile(fileobj=io.BytesIO(raw)) as g: data=g.read(8*1024**2+1)
 if len(data)>8*1024**2: raise ValueError('level.dat açılmış boyutu çok büyük')
 pos=0
 def take(n):
  global pos
  if n<0 or pos+n>len(data): raise ValueError('Bozuk level.dat')
  b=data[pos:pos+n];pos+=n;return b
 def num(fmt): return struct.unpack('>'+fmt,take(struct.calcsize('>'+fmt)))[0]
 def text(): return take(num('H')).decode('utf-8',errors='replace')
 def payload(t,depth=0):
  if depth>64: raise ValueError('NBT çok derin')
  if t in (1,2,3,4,5,6): take({1:1,2:2,3:4,4:8,5:4,6:8}[t]);return
  if t in (7,11,12): take(num('i')*{7:1,11:4,12:8}[t]);return
  if t==8: text();return
  if t==9:
   subtype=num('B');n=num('i')
   if n<0 or n>len(data) or (subtype==0 and n): raise ValueError('Bozuk NBT listesi')
   for _ in range(n): payload(subtype,depth+1)
   return
  if t==10:
   fields={}
   while True:
    child=num('B')
    if child==0:return fields
    name=text();value=payload(child,depth+1);fields[name]=(child,value)
  else: raise ValueError('Bilinmeyen NBT etiketi')
 if num('B')!=10: raise ValueError('Java Edition level.dat gerekli')
 text();root=payload(10)
 if root.get('Data',(None,))[0]!=10 or pos!=len(data): raise ValueError('Geçerli Java Edition dünya verisi gerekli')
 mappings={'overworld':prefix,**siblings}
 if any(key in siblings and any(n.startswith(prefix+dim+'/') for n in names) for key,dim in [('nether','DIM-1'),('end','DIM1')]): raise ValueError('Boyutlar hem dünya içinde hem ayrı klasörde; ZIP düzenini düzeltin')
 free=shutil.disk_usage(output).free
 if free<total+256*1024**2: raise ValueError('Dünya için yeterli boş disk alanı yok')
 count=0
 for n,f in names.items():
  if f.is_dir():continue
  if '__MACOSX' in pathlib.PurePosixPath(n).parts or pathlib.PurePosixPath(n).name=='.DS_Store':continue
  match=next(((key,n[len(pre):]) for key,pre in mappings.items() if n.startswith(pre)),None)
  if not match: raise ValueError('ZIP dünya dışı sunucu dosyaları içeriyor')
  key,relative=match
  target=pathlib.Path(output)/key/relative
  target.parent.mkdir(parents=True,exist_ok=True)
  with z.open(f) as src,open(target,'xb') as dst: shutil.copyfileobj(src,dst,256*1024)
  os.chmod(target,0o640);count+=1
 for folder,dirs,files in os.walk(output):
  for item in [folder]+[os.path.join(folder,n) for n in files]:
   st=os.stat(item)
   if st.st_uid!=uid or st.st_gid!=gid: os.chown(item,uid,gid)
   os.chmod(item,dirmode if os.path.isdir(item) else dirmode & 0o666)
 print(json.dumps({'files':count,'bytes':total,'dimensions':list(mappings)}))
`;
export async function prepareWorldArchive(archive: string, stage: string, uid: number, gid: number, mode: number) {
  try {
    const { stdout } = await exec('python3', ['-I', '-c', script, archive, stage, String(uid), String(gid), String(mode & 0o777)], { timeout: 10 * 60 * 1000, maxBuffer: 256 * 1024 });
    return JSON.parse(stdout) as { files: number; bytes: number; dimensions: string[] };
  } catch (error: any) {
    if (error.code === 'ENOENT') throw new McError('Dünya aktarımı için VDS’de Python 3 kurulmalı.', 503);
    throw new McError('Dünya ZIP dosyası doğrulanamadı. Uyumlu Java dünyası, tek level.dat ve yeterli disk alanı gerekli. Güvensiz/bozuk arşivler kabul edilmez.');
  }
}

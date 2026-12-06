import { inflate } from 'node:zlib';
import { promisify } from 'node:util';
import { McError } from './service';
const decompress = promisify(inflate);
function crc32(data: Buffer) { let crc=0xffffffff;for(const b of data){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0; }
export async function validateServerIcon(data: Buffer) {
  const bad=()=>new McError('64×64 piksel, geçerli PNG görseli gerekli.');
  if(data.length>512*1024 || !data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw bad();
  let pos=8,header=false,ended=false,channels=0;const image:Buffer[]=[];
  while(pos+12<=data.length){
    const size=data.readUInt32BE(pos),type=data.toString('ascii',pos+4,pos+8);
    if(size>data.length-pos-12 || crc32(data.subarray(pos+4,pos+8+size))!==data.readUInt32BE(pos+8+size))throw bad();
    const chunk=data.subarray(pos+8,pos+8+size);
    if(!header){if(type!=='IHDR'||size!==13||chunk.readUInt32BE(0)!==64||chunk.readUInt32BE(4)!==64||chunk[8]!==8||chunk[10]||chunk[11]||chunk[12])throw bad();channels=({0:1,2:3,3:1,4:2,6:4} as any)[chunk[9]];if(!channels)throw bad();header=true;}
    else if(type==='IHDR')throw bad();
    if(type==='IDAT')image.push(chunk);
    pos+=size+12;
    if(type==='IEND'){if(size!==0)throw bad();ended=true;break;}
  }
  if(!ended||pos!==data.length||!image.length)throw bad();
  try {const raw=await decompress(Buffer.concat(image),{maxOutputLength:64*(64*4+1)});if(raw.length!==64*(64*channels+1))throw bad();for(let y=0;y<64;y++)if(raw[y*(64*channels+1)]>4)throw bad();}catch{throw bad();}
}

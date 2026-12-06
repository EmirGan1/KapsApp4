/** Crop the selected image to the Minecraft list icon format; no upload of the large original is needed. */
export async function minecraftIcon(file: File): Promise<{ file: File; preview: string }> {
  if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw new Error('20 MB altında bir görsel seçin.');
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();image.src=url;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
    const context=canvas.getContext('2d');if(!context)throw new Error('Görsel hazırlanamadı.');
    const edge=Math.min(image.naturalWidth,image.naturalHeight);
    context.drawImage(image,(image.naturalWidth-edge)/2,(image.naturalHeight-edge)/2,edge,edge,0,0,64,64);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG oluşturulamadı.')),'image/png'));
    return {file:new File([blob],'server-icon.png',{type:'image/png'}),preview:canvas.toDataURL('image/png')};
  }finally{URL.revokeObjectURL(url);}
}

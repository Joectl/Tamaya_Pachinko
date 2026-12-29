// Convert our native vector crest into multi-resolution Windows icon resources.
const fs=require('node:fs'), path=require('node:path');
const sharp=require('../pool-service/node_modules/sharp');
(async()=>{
 const image=fs.readFileSync(path.resolve('web','mark.svg'));
 const sizes=[16,20,24,32,40,48,64,96,128,256],icons=[];
 for(const n of sizes){
   const png=await sharp(image,{density:400}).resize(n,n).png().toBuffer();
   icons.push(png);
 }
 const head=Buffer.alloc(6+16*icons.length);
 head.writeUInt16LE(1,2);head.writeUInt16LE(icons.length,4);
 let offset=head.length;
 icons.forEach((buf,i)=>{
   const k=6+i*16;
   head[k]=head[k+1]=sizes[i]===256?0:sizes[i];
   head.writeUInt16LE(1,k+4);head.writeUInt16LE(32,k+6);
   head.writeUInt32LE(buf.length,k+8);head.writeUInt32LE(offset,k+12);offset+=buf.length;
 });
 fs.writeFileSync('native/tamaya.ico',Buffer.concat([head,...icons]));
})();


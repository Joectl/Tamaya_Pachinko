import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
const types={
 '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
 '.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2',
 '.ogg':'audio/ogg','.txt':'text/plain; charset=utf-8'
};
const keys=readdirSync('web',{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
 .map(e=>(e.parentPath+'/'+e.name).replaceAll('\\','/').replace(/^web\//,'')).sort();
let id=200,table='',rc=readFileSync('native/metadata.rc','utf8')+'\n';
for(const key of keys){
 if(!/^[a-z0-9_./-]+$/i.test(key)||!types[extname(key)])throw Error('Unexpected asset: '+key);
 table+='{L"/'+key+'", L"'+types[extname(key)]+'", '+id+'},\n';
 rc+=id+' RCDATA "web/'+key+'"\n';
 id++;
}
writeFileSync('build/assets.h','static constexpr Asset kAssets[] = {\n'+table+'};\n');
writeFileSync('build/assets.rc',rc);
console.log('Packed '+keys.length+' files in Win32 resources.');


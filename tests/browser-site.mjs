// Read-only deployment check. Never issue a player token or submit a shot.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {chanceRates,rulesVersion,validPool,potText} from '../web/progressive.mjs';

const host=new URL(process.argv[2]);
const dir=new URL('../pool-service/public/',import.meta.url);
async function get(path){
  const r=await fetch(new URL(path,host),{cache:'no-store',signal:AbortSignal.timeout(20000)});
  assert.equal(r.status,200,path+' returned '+r.status);
  assert.equal(new URL(r.url).origin,host.origin,path+' redirected off-site');
  return r;
}
const root=await get('/');
assert.equal(new URL(root.url).pathname,'/play');
const html=await root.text();
for(const name of ['launch','machines','online','pots','knob','reserve'])
  assert.ok(html.includes('id="'+name+'"'),'missing '+name);
assert.ok(html.includes('href="/hall"')&&html.includes('src="browser.mjs"'));
assert.ok(!html.includes('id="diagnostics"')&&!html.includes('id="debug"')&&!html.includes('id="dgGive"'));
assert.ok(html.includes('Online match')&&html.includes('href="match.css"')&&!html.includes('Online duel'));
const verifyPage=await (await get('/verify')).text();
assert.ok(verifyPage.includes('id="verifyCode"')&&verifyPage.includes('src="verify.mjs"'));
const hall=await (await get('/hall')).text();
assert.ok(hall.includes('<h1>Solo jackpots</h1>'));
assert.match(hall,/href="\/"[^>]*>.*Play now<\/a>/s);
const data=await (await get('/api/pool')).json();
assert.equal(data.v,rulesVersion);
assert.deepEqual(data.rates,chanceRates);
assert.ok(validPool(data.pool));
console.log('Play and hall connected. Rules',data.v,'JP',potText(data.pool.jp),'EXJP',potText(data.pool.ex));

const files=readdirSync(dir,{recursive:true}).map(s=>s.replaceAll('\\','/'))
  .filter(s=>/\.(m?js|css|woff2|webp|ogg|svg|txt)$/.test(s));
let count=0;
async function verify(){
  while(files.length){
    const file=files.pop(),r=await get('/'+file);
    const type=r.headers.get('content-type')||'';
    if(/\.m?js$/.test(file))assert.match(type,/javascript|ecmascript/i,file+' '+type);
    if(file.endsWith('.css'))assert.match(type,/text\/css/i,file+' '+type);
    const source=readFileSync(new URL(file,dir));
    const served=Buffer.from(await r.arrayBuffer());
    const matched=/\.(m?js|css|txt|svg)$/.test(file)
      ?source.toString().replaceAll('\r\n','\n')===served.toString().replaceAll('\r\n','\n')
      :source.equals(served);
    assert.ok(matched,'Unexpected contents for '+file);
    count++;
  }
}
await Promise.all(Array.from({length:4},verify));
console.log(count,'browser resources match this build.');

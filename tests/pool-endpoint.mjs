// Run against a local, disposable hall only. The test uses real virtual balls.
import assert from 'node:assert/strict';
import {chanceRates,rulesVersion,validAward,SPIN_CAPACITY} from '../web/progressive.mjs';
const host=new URL(process.argv[2]);
assert.equal(host.hostname,'127.0.0.1');
const url=new URL('/api/pool',host);
async function send(m){
  const r=await fetch(url,{method:m?'POST':'GET',headers:{Origin:'https://tamaya.invalid','Content-Type':'text/plain;charset=UTF-8'},body:m?JSON.stringify({...m,v:rulesVersion}):undefined});
  const txt=await r.text();
  if(r.status!==200)throw Error(r.status+' '+txt.slice(0,180));
  assert.equal(r.headers.get('access-control-allow-origin'),'https://tamaya.invalid');
  return JSON.parse(txt);
}
const {pool:start,rates,v}=await send();
assert.equal(v,rulesVersion);
assert.deepEqual(rates,chanceRates);
assert.deepEqual([rates[0].jp,rates[0].upgrade,rates[0].ex],[195,725,1080]);
const opened=await Promise.all([send({action:'open'}),send({action:'open'})]);
const play=(p,seq,outcomes)=>({action:'play',token:opened[p].token,seq,outcomes});
const first=play(0,1,'RMHHHMMDH'),second=play(1,1,'ABMHHCM');
const [a,b]=await Promise.all([send(first),send(second)]);
for(const x of [a,b]){
  assert.equal(x.awards.length,1);
  assert.equal(x.progress,0);
}
const dragon=a.awards[0];
assert.match(dragon.reels,/^[0-9]{3}$/);
if(dragon.kind==='medium')assert.equal(dragon.value,Number(dragon.reels));
const again=await send(first);
assert.deepEqual(again.awards,a.awards);
const final=(await send()).pool;
assert.equal(final.hits-start.hits,10);
assert.equal(final.misses-start.misses,5);
assert.equal(final.version-start.version,2);
console.log('API passed. Two independent players, five misses, two draws, one retry.');
// A rush can fill the active turn and all ten reserve lights. The next
// catch is a normal hit. Only accepted turns may later earn a JP Chance.
const turns=SPIN_CAPACITY+1;
const rush=await send(play(0,2,'R'.repeat(turns)+'H'));
assert.equal(rush.progress,turns);
assert.equal(rush.awards.length,0);
const qualify=play(0,3,'D');
const draw=await send(qualify),retry=await send(qualify);
assert.equal(draw.progress,SPIN_CAPACITY);
assert.equal(draw.awards.length,1);
assert.equal(draw.awards[0].board,0);
assert.ok(validAward(draw.awards[0]));
assert.deepEqual(retry.awards,draw.awards);
assert.equal(retry.progress,draw.progress);
assert.equal(retry.pool.version,draw.pool.version);
const finished=await send(play(0,4,'E'.repeat(SPIN_CAPACITY)));
assert.equal(finished.progress,0);
assert.equal(finished.awards.length,0);
assert.equal(finished.pool.hits-final.hits,turns+1);
assert.equal(finished.pool.chances-final.chances,1);
assert.equal(finished.pool.misses,final.misses);
console.log('Rush reserve passed. One 777, ten saved turns, one overflow, no duplicate credit.');
for(const path of ['/','/hall.html','/hall-display.css','/hall-display.mjs','/art/banners.webp']){
  const r=await fetch(new URL(path,host));
  assert.equal(r.status,200,path+' returned '+r.status);
  console.log(path,'200',r.headers.get('content-type'),(await r.arrayBuffer()).byteLength,'bytes');
}

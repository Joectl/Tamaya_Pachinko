// Remote verification uses read-only requests, independent blank seats and
// an invalid empty batch. It never adds a ball to a player's live jackpot.
import assert from 'node:assert/strict';
import {validPool,rulesVersion} from '../web/progressive.mjs';
const host=new URL(process.argv[2]);
assert.equal(host.protocol,'https:');
const endpoint=new URL('/api/pool',host);
async function request(data,expected=200){
  const r=await fetch(endpoint,{method:data?'POST':'GET',headers:{Origin:'https://tamaya.invalid','Content-Type':'text/plain;charset=UTF-8'},signal:AbortSignal.timeout(11000),redirect:'manual',body:data?JSON.stringify({v:rulesVersion,...data}):undefined});
  console.log(data?.action||'view',r.status,r.headers.get('content-type'),r.headers.get('access-control-allow-origin'));
  assert.equal(r.status,expected);
  const cors=r.headers.get('access-control-allow-origin');
  assert.ok(cors==='https://tamaya.invalid'||cors==='*');
  const body=await r.json();assert.equal(body.v,rulesVersion);
  return body;
}
const before=(await request()).pool;
assert.ok(validPool(before));
console.log('Public JP',before.jp,'EXJP',before.ex,'version',before.version);
const first=await request({action:'open'}),second=await request({action:'open'});
assert.ok(first.token&&first.token.length===72&&second.token&&second.token.length===72&&second.token!==first.token);
assert.ok(validPool(first.pool)&&validPool(second.pool));
const invalid=await request({action:'play',token:first.token,outcomes:'',seq:1},400);
assert.equal(invalid.error,'bad');
const after=(await request()).pool;assert.ok(after.version>=before.version);
const root=await fetch(host,{signal:AbortSignal.timeout(11000)});
assert.equal(root.status,200);
assert.ok((await root.text()).includes('Shared jackpots'));
console.log('Anonymous API and display live.',root.url);


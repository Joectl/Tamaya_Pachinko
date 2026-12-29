import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {basePool,settle,resolveChance,ballCount,RATE_SCALE,chanceRates,rulesVersion,validAward,dragonTicketCount,dragonTicket,ordinaryDragon,ordinaryStopCount} from '../web/progressive.mjs';
import {HallLedger} from '../web/hall.mjs';
import {Store} from '../server/host.mjs';
import {processMessage,snapshot,servePool} from '../pool-service/lib/service.mjs';
const sql=readFileSync(new URL('../pool-service/drizzle/0000_icy_franklin_richards.sql',import.meta.url),'utf8');
const db=()=>new Store(':memory:',sql);
const {jp:firstUpgrade,upgrade,ex:firstNumber}=chanceRates[0];
const firstSum=firstUpgrade+upgrade;
const seat=async store=>(await processMessage(store,{action:'open',v:rulesVersion})).token;
const play=(token,seq,outcomes)=>({token,v:rulesVersion,action:'play',seq,outcomes});
const fixed=(...rolls)=>n=>{
  const value=rolls.shift();assert.ok(value>=0&&value<n,'unexpected random roll');return value;
};

test('The online server and cabinet build use identical draw rules',()=>{
  assert.equal(readFileSync(new URL('../web/progressive.mjs',import.meta.url),'utf8'),
    readFileSync(new URL('../pool-service/lib/progressive.mjs',import.meta.url),'utf8'));
});
test('Miss contributions are exact and separate pot resets round down only at payout',()=>{
  const initial=basePool();
  const first=settle(initial,0,'M'.repeat(39));
  assert.deepEqual([first.pool.jp,first.pool.ex,first.awards.length],[1001.95,5009.75,0]);
  const next=settle(first.pool,first.progress,'RDMMMM',fixed(0));
  assert.deepEqual(next.awards,[{kind:'JP',stage:'JP',value:1001,board:0,reels:'777'}]);
  assert.deepEqual([next.pool.jp,next.pool.ex,next.progress],[1000.20,5010.75,0]);
  const last=settle(next.pool,0,'OVM',fixed(chanceRates[1].jp,4));
  assert.deepEqual(last.awards,[{kind:'EXJP',stage:'EXJP',value:5010,board:1}]);
  assert.deepEqual([last.pool.jp,last.pool.ex,last.pool.jpWins,last.pool.exWins],[1000.25,5000.25,1,1]);
  assert.deepEqual(initial,basePool());
});
test('Repeated fractional deposits never drift across an integer boundary',()=>{
  let p=basePool();
  for(let i=0;i<2500;i++)p=settle(p,0,'M'.repeat(40)).pool;
  assert.deepEqual([p.jp,p.ex,p.misses],[6000,30000,100000]);
  assert.equal(settle(p,0,'WK',fixed(1)).awards[0].value,6000);
  assert.equal(settle(p,0,'ABC',fixed(chanceRates[3].jp,2)).awards[0].value,30000);
});
test('Plain catches cannot trigger a draw. Each cabinet requires its own prerequisite.',()=>{
  const p=basePool();
  for(const s of ['H'.repeat(40),'VVDKK','REWL','AABB','OOOOO','WR','RRRR','ABC'.slice(0,2)]){
    assert.equal(settle(p,0,s,fixed()).awards.length,0);
  }
  const first=settle(p,0,'RAOWB');
  assert.equal(first.awards.length,0);
  const after=settle(first.pool,first.progress,'DVCVKKD',()=>0);
  assert.deepEqual(after.awards.map(x=>x.board),[0,1,3,2]);
  assert.equal(after.progress,0);
  assert.equal(after.pool.hits,8);
  assert.equal(ballCount('RAOWBDVCVKKD'),8);
});
test('Solo and duel progress remain separate, and a rematch clears the duel',()=>{
  const a=settle(basePool(),0,'RABWO!rabwo');
  const b=settle(a.pool,a.progress,'dcvk',()=>0);
  assert.deepEqual(b.awards.map(x=>x.board),[0,3,1,2]);
  assert.ok(b.awards.every(x=>x.duel===true));
  assert.deepEqual(settle(basePool(),0,'RDrd',()=>0).awards.map(a=>!!a.duel),[false,true]);
  const c=settle(b.pool,b.progress,'rawo!bcdkv',fixed());
  assert.equal(c.awards.length,0);
  assert.deepEqual(settle(c.pool,c.progress,'DCKV',()=>0).awards.map(x=>x.board),[0,3,2,1]);
});
test('An active spin plus ten reserves can each earn a draw',()=>{
  for(const [start,stop,board] of [['R','D',0],['W','K',2]]){
    const a=settle(basePool(),0,start.repeat(11));
    const b=settle(a.pool,a.progress,stop.repeat(12),()=>0);
    assert.equal(b.awards.length,11);
    assert.ok(b.awards.every(x=>x.board===board));
    assert.equal(b.pool.hits,11);
    assert.equal(b.progress,0);
  }
});
test('Every basis point of the four independent prize tables maps to the advertised outcome',()=>{
  assert.equal(RATE_SCALE,10000);
  assert.deepEqual(chanceRates[0],{jp:195,upgrade:725,ex:1080,small:9080,medium:8920});
  for(let i=0;i<4;i++){
    const r=chanceRates[i],total={JP:0,EXJP:0,small:0,medium:0};
    let up=0;
    for(let k=0;k<10000;k++){
      const a=resolveChance(basePool(),i,fixed(k,0,0));
      assert.ok(validAward(a));
      if(a.stage==='EXJP')up++;
      else total[a.kind]++;
      const b=resolveChance(basePool(),i,fixed(r.jp,k,0));
      assert.equal(b.stage,'EXJP');
      total[b.kind]++;
    }
    assert.deepEqual([total.JP,up,total.small,total.EXJP,total.medium],[r.jp,r.upgrade,r.small,r.ex,r.medium]);
    assert.equal(total.JP+up+total.small,10000);
    assert.equal(total.medium+total.EXJP,10000);
    assert.ok(Object.values(total).every(v=>v>0));
    if(i>0){
      for(const [j,x] of [3,5,8].entries())assert.equal(resolveChance(basePool(),i,fixed(9999,j)).value,x);
      for(const [j,x] of [25,40,60].entries())assert.equal(resolveChance(basePool(),i,fixed(r.jp,9999,j)).value,x);
    }
  }
  assert.equal(settle(basePool(),0,'RD'.repeat(20),()=>0).awards.length,20);
});

test('All 998 ordinary Dragon JP stops pay the digit sum and all 999 EXJP stops pay the three-digit number',()=>{
  for(const ex of [false,true]){
    const count=ex?999:998,seen=new Set();
    for(let k=0;k<count;k++){
      const p=basePool(),a=resolveChance(p,0,ex?fixed(firstSum-1,firstNumber,k):fixed(firstSum,k));
      const {reels,value}=a;
      assert.ok(validAward(a));
      assert.equal(a.kind,ex?'medium':'small');
      assert.match(reels,/^[0-9]{3}$/);
      assert.notEqual(reels,'777');
      if(!ex)assert.notEqual(reels,'999');
      assert.equal(value,ex?Number(reels):[...reels].reduce((x,y)=>x+Number(y),0));
      assert.ok(!seen.has(reels));
      seen.add(reels);
      assert.deepEqual(p,{...basePool(),chances:1});
    }
    assert.equal(seen.size,count);
    assert.equal(seen.has('999'),ex);
    for(let n=0;n<=999;n++)
      assert.equal(seen.has(String(n).padStart(3,'0')),n!==777&&(ex||n!==999));
    assert.equal(seen.has('776'),true);
    assert.equal(seen.has('778'),true);
  }
});

test('Third-reel weighting preserves all legal stops and the exact conditional value of both draws',t=>{
  for(const ex of [false,true]){
    const n=ordinaryStopCount(ex),count=dragonTicketCount(ex),stops=new Map();
    let base=0,total=0,front=0,previous=0;
    const miss=s=>s[0]===s[1]&&s[2]!==s[0];
    for(let j=0;j<count;j++){
      const original=ordinaryDragon(ex,j%n);
      const rolls=ex?[firstUpgrade,firstNumber,j]:[firstSum,j];
      const a=resolveChance(basePool(),0,limit=>{
        assert.equal(limit,rolls.length===1?count:RATE_SCALE);
        return rolls.shift();
      });
      assert.equal(rolls.length,0);
      assert.ok(validAward(a));
      assert.equal(a.kind,ex?'medium':'small');
      if(!ex)assert.equal(a.value,original.value);
      if(j<n)assert.equal(a.reels,original.reels);
      stops.set(a.reels,(stops.get(a.reels)||0)+1);
      base+=original.value;total+=a.value;
      previous+=+miss(original.reels);front+=+miss(a.reels);
    }
    assert.equal(stops.size,n);assert.equal(total,base);
    assert.equal(stops.has('777'),false);assert.equal(stops.has('999'),ex);
    assert.equal(front,ex?380:813);assert.ok(front>2*previous);
    if(ex)for(let d=0;d<10;d++)if(d!==7)assert.equal(stops.get('77'+d),26);
    for(const k of [-1,count,0.1,Infinity,NaN])assert.throws(()=>dragonTicket(ex,k));
    t.diagnostic((ex?'EXJP':'JP')+' ordinary outcomes · first pair '+(100*previous/count).toFixed(3)+'% → '+(100*front/count).toFixed(3)+'% · exact total '+total+'/'+count);
  }
});

test('777 wins either pot, 999 advances only on JP, special stops never pay twice',()=>{
  const paid=rolls=>settle(basePool(),0,'M'.repeat(23)+'RD',fixed(...rolls));
  for(const [rolls,kind,reels,value,jp,ex] of [
    [[firstUpgrade-1],'JP','777',1001,1000,5005.75],
    [[firstUpgrade,firstNumber-1],'EXJP','777',5005,1001.15,5000],
    [[firstSum-1,firstNumber,998],'medium','999',999,1001.15,5005.75],
    [[firstUpgrade,firstNumber,0],'medium','000',0,1001.15,5005.75],
    [[firstUpgrade,firstNumber,7],'medium','007',7,1001.15,5005.75],
    [[firstUpgrade,firstNumber,99],'medium','099',99,1001.15,5005.75],
    [[firstUpgrade,firstNumber,776],'medium','776',776,1001.15,5005.75],
    [[firstUpgrade,firstNumber,777],'medium','778',778,1001.15,5005.75],
    [[firstUpgrade,firstNumber,405],'medium','405',405,1001.15,5005.75],
    [[firstSum,284],'small','284',14,1001.15,5005.75],
    [[firstSum,0],'small','000',0,1001.15,5005.75],
    [[firstSum,1],'small','001',1,1001.15,5005.75],
    [[firstSum,70],'small','070',7,1001.15,5005.75],
    [[firstSum,997],'small','998',26,1001.15,5005.75]
  ]){
    const {pool,awards}=paid(rolls);
    assert.equal(awards.length,1);
    const a=awards[0];
    assert.deepEqual([a.kind,a.reels,a.value,pool.jp,pool.ex,pool.chances],[kind,reels,value,jp,ex,1]);
    assert.ok(validAward(a));
  }
});

test('Dragon receipts bind the exact three digits on retries and reject invalid reel labels',async t=>{
  const store=db();t.after(()=>store.close());
  const token=await seat(store),event=play(token,1,'RDRDrd');
  const a=await processMessage(store,event,fixed(9999,284,firstUpgrade,firstNumber,405,firstUpgrade,0));
  assert.deepEqual(a.awards.map(k=>[k.reels,k.value]),[['284',14],['405',405],['777',5000]]);
  assert.deepEqual(await processMessage(store,event,fixed()),a);
  const totals=await snapshot(store);
  assert.deepEqual([totals.chances,totals.match.chances],[2,1]);
  assert.equal(validAward({...a.awards[0],value:15}),false);
  assert.equal(validAward({...a.awards[0],reels:'999',value:27}),false);
  assert.equal(validAward({...a.awards[0],reels:'<b>'}),false);
  assert.equal(validAward({...a.awards[1],reels:'777',value:777}),false);
  assert.equal(validAward({...a.awards[1],reels:'015',value:15}),true);
  assert.equal(validAward({...a.awards[1],reels:'015',value:5}),false);
  assert.equal(validAward({...a.awards[1],reels:'15',value:15}),false);
  assert.equal(validAward({board:0,kind:'small',stage:'JP',value:8}),true);
});
test('Zero and padded stops survive receipt replay and consume one chance each without resetting either pot',async t=>{
  const store=db();t.after(()=>store.close());
  const token=await seat(store),msg=play(token,1,'MMMMRDRDrd');
  const first=await processMessage(store,msg,fixed(firstUpgrade,firstNumber,0,firstUpgrade,firstNumber,1,firstUpgrade,firstNumber,7));
  assert.deepEqual(first.awards.map(x=>[x.reels,x.value]),[['000',0],['001',1],['007',7]]);
  assert.ok(first.awards.every(validAward));
  const zero=first.awards[0];
  for(const fields of [{reels:'000',value:1},{reels:'00'},{reels:'0'},{reels:undefined},{reels:'007'},
      {kind:'EXJP',reels:'777'},{board:1},{stage:'JP',kind:'medium'},{value:-1},{value:null}])
    assert.equal(validAward({...zero,...fields}),false);
  assert.equal(first.progress,0);
  assert.deepEqual(first.pool,{...basePool(),chances:2,hits:2,misses:4,jp:1000.2,ex:5001,version:1,
    match:{...basePool(),jp:1000.2,ex:5001,chances:1,hits:1,version:1}});
  assert.deepEqual(await processMessage(store,msg,fixed()),first);
  assert.deepEqual((await processMessage(store,play(token,2,'D'),fixed())).awards,[]);
  const totals=await snapshot(store);
  assert.deepEqual([totals.chances,totals.match.chances],[2,1]);
});
test('An interrupted version 1.1 receipt keeps its original prize and reserved turn after upgrading',async t=>{
  const store=db();t.after(()=>store.close());
  const token=await seat(store),pending=play(token,1,'MRDR');
  const committed=await processMessage(store,pending,fixed(9999,0));
  const {pool,...receipt}=committed;
  const historical={board:0,stage:'JP',kind:'small',value:8};
  // v3 stored only the payout, with one more accepted spin in this seat.
  store.prepare('UPDATE seats SET receipt=? WHERE seq=1').bind(JSON.stringify({...receipt,awards:[historical]})).run();
  const again=await processMessage(store,pending,fixed());
  assert.deepEqual(again.awards,[historical]);
  assert.ok(again.awards.every(validAward));
  assert.deepEqual(again.pool,pool);
  assert.equal(again.progress,1);
  const next=await processMessage(store,play(token,2,'D'),fixed(firstUpgrade,firstNumber,405));
  assert.equal(next.progress,0);
  assert.deepEqual(next.awards,[{board:0,stage:'EXJP',kind:'medium',reels:'405',value:405}]);
  assert.equal(next.pool.chances,2);
  assert.equal(next.pool.misses,1);
  assert.equal(next.pool.hits,2);
});
test('A retry returns the same weighted 776 and 778 receipts without re-drawing or resetting either meter',async t=>{
  const store=db();t.after(()=>store.close());
  const token=await seat(store),pending=play(token,1,'MRDRD');
  // Both indices come from the weighted block, outside the ordinary
  // enumeration. The EXJP receipt must credit the number actually shown.
  const first=await processMessage(store,pending,fixed(firstSum,3392,firstUpgrade,firstNumber,1647));
  assert.deepEqual(first.awards,[
    {board:0,stage:'JP',kind:'small',reels:'776',value:20},
    {board:0,stage:'EXJP',kind:'medium',reels:'778',value:778}
  ]);
  assert.equal(first.progress,0);
  assert.deepEqual(first.pool,{...basePool(),hits:2,misses:1,chances:2,jp:1000.05,ex:5000.25,version:1});
  assert.deepEqual(await processMessage(store,pending,fixed()),first);
  assert.deepEqual(await snapshot(store),first.pool);
});

test('Rejecting an outdated client keeps the last receipt and pending Dragon turn intact',async t=>{
  const store=db();t.after(()=>store.close());
  const token=await seat(store),pending=play(token,1,'MRDR');
  const original=await processMessage(store,pending,fixed(firstUpgrade,firstNumber,111));
  // This settled result must not be redrawn with the new probability table.
  const stale={...play(token,2,'D'),v:9};
  assert.equal((await processMessage(store,stale,fixed())).error,'bad');
  assert.deepEqual(await processMessage(store,pending,fixed()),original);
  assert.deepEqual(original.awards,[{board:0,stage:'EXJP',kind:'medium',reels:'111',value:111}]);
  assert.equal(original.progress,1);
  // The held turn uses the current upgrade interval after reconnecting.
  const next=await processMessage(store,play(token,2,'D'),fixed(firstUpgrade+1,firstNumber,7));
  assert.equal(next.progress,0);
  assert.deepEqual(next.awards,[{board:0,stage:'EXJP',kind:'medium',reels:'007',value:7}]);
  assert.deepEqual([next.pool.chances,next.pool.jp,next.pool.ex],[2,1000.05,5000.25]);
});

test('Personal mechanism progress is separate from other players and survives cabinet switches',async t=>{
  const d=db();t.after(()=>d.close());
  const [x,y]=await Promise.all([seat(d),seat(d)]);
  const first=await processMessage(d,play(x,1,'RABCW'),fixed(9999,2));
  const second=await processMessage(d,play(y,1,'O'+'M'.repeat(23)));
  assert.equal(first.awards[0].board,3);assert.equal(second.awards.length,0);
  const third=await processMessage(d,play(x,2,'VDL'),fixed(2));
  assert.deepEqual(third.awards,[{stage:'JP',kind:'JP',value:1001,board:0,reels:'777'}]);
  const fourth=await processMessage(d,play(y,2,'MMV'),fixed(chanceRates[1].jp,2));
  assert.deepEqual(fourth.awards,[{stage:'EXJP',kind:'EXJP',value:5006,board:1}]);
  assert.equal(fourth.pool.ex,5000);assert.equal(fourth.pool.jp,1000.10);
});
test('A pair of concurrent jackpot wins can only claim the grown amount once',async t=>{
  const d=db();t.after(()=>d.close());
  const [x,y]=await Promise.all([seat(d),seat(d)]);
  await processMessage(d,play(x,1,'M'.repeat(20)));
  const reqs=[play(x,2,'RD'),play(y,1,'OV')];
  const two=await Promise.all(reqs.map(m=>processMessage(d,m,()=>0)));
  assert.deepEqual(two.map(v=>v.awards[0].value).sort((a,b)=>a-b),[1000,1001]);
  const repeat=await Promise.all(reqs.map(m=>processMessage(d,m,fixed())));
  assert.deepEqual(repeat.map(v=>v.awards),two.map(v=>v.awards));
  const p=await snapshot(d);
  assert.deepEqual([p.version,p.jp,p.ex,p.jpWins,p.exWins,p.misses,p.hits],[3,1000,5005,2,0,20,3]);
});
test('Contended retries and receipt reuse never add or redraw the same ball twice',async t=>{
  const d=db();t.after(()=>d.close());
  const players=await Promise.all(Array.from({length:10},()=>seat(d)));
  const packets=players.map((k,i)=>play(k,1,'OVM'.repeat(i+1)));
  const results=await Promise.all([...packets,...packets].map(async m=>{
    for(let i=0;i<8;i++){
      const v=await processMessage(d,m,n=>n-1);
      if(v.error!=='busy')return v;
    }
    throw Error('No progress');
  }));
  for(const r of results)assert.equal(r.error,undefined);
  const p=await snapshot(d);
  assert.deepEqual([p.hits,p.misses,p.version,p.jp,p.ex],[110,55,10,1002.75,5013.75]);
  for(const [i,k] of players.entries()){
    assert.equal(results[i].awards.length,i+1);
    assert.equal(results[i].progress,0);
    assert.deepEqual(results[i].awards,results[i+10].awards);
    assert.equal((await processMessage(d,play(k,1,'M'))).error,'conflict');
    assert.equal((await processMessage(d,play(k,3,'M'))).error,'conflict');
  }
  assert.deepEqual(await snapshot(d),p);
});
test('Pot, progress and exact award receipt persist through a database restart',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'tamaya-tests-')),file=join(dir,'db.sqlite');
  let d=new Store(file,sql);
  try{
    const token=await seat(d),msg=play(token,1,'MMMMMOVAB');
    const before=await processMessage(d,msg,fixed(chanceRates[1].jp,9999,1));
    assert.ok(before.progress>0);assert.equal(before.awards[0].value,40);
    d.close();d=new Store(file,sql);
    assert.deepEqual(await processMessage(d,msg,fixed()),before);
    const next=await processMessage(d,play(token,2,'C'),fixed(chanceRates[3].jp,1));
    assert.equal(next.awards[0].value,5001);
    assert.equal(next.pool.jp,1000.25);
  }finally{
    d.close();unlinkSync(file);rmdirSync(dir);
  }
});
test('Anonymous hall snapshot can transfer to a new owner and settle a pending retry',async()=>{
  const ledger=new HallLedger({pool:basePool(),players:[]});
  const token=crypto.randomUUID()+crypto.randomUUID();
  const first=await ledger.apply(play(token,1,'MMMMMWKR'),fixed(chanceRates[2].jp,2));
  assert.equal(first.awards[0].value,5001);
  const state=structuredClone(ledger.snapshot());
  assert.equal(JSON.stringify(state).includes(token),false);
  const next=new HallLedger({pool:basePool(),players:[]});
  assert.ok(next.adopt(state));assert.equal(next.adopt(state),false);
  const retry=await next.apply(play(token,1,'MMMMMWKR'),fixed());
  assert.deepEqual(retry.awards,first.awards);
  const win=await next.apply(play(token,2,'MD'),fixed(0));
  assert.equal(win.awards[0].value,1000);
  assert.deepEqual([win.pool.jp,win.pool.ex,win.pool.jpWins,win.pool.exWins],[1000,5000.25,1,1]);
});
test('Invalid data and test instructions cannot award or advance a live pool',async t=>{
  const d=db();t.after(()=>d.close());
  const token=await seat(d);
  for(const m of [null,{},play(token,0,'H'),play(token,1,'X'),play(token,1,'M'.repeat(41)),
    {v:rulesVersion,action:'force',award:'EXJP'},{...play(token,1,'RDWK'),v:9},{...play(token,1,'RDWK'),v:8},{...play(token,1,'RDWK'),v:7},{...play(token,1,'RDWK'),v:6},{...play(token,1,'RDWK'),v:5},{...play(token,1,'RDWK'),v:4},{...play(token,1,'RDWK'),v:3},play('x',1,'HHHHH')])assert.equal((await processMessage(d,m)).error,'bad');
  assert.deepEqual(await snapshot(d),basePool());
  await processMessage(d,play(token,1,'M'.repeat(40)));
  const slow=await processMessage(d,play(token,2,'M'.repeat(40)));
  assert.equal(slow.error,'slow');assert.equal((await snapshot(d)).misses,40);
});
test('Web API has versioned responses and handles desktop CORS',async t=>{
  const d=db();t.after(()=>d.close());
  const send=(origin,method,body)=>servePool(new Request('https://site.example/api/pool',
    {headers:{origin},method,body:body&&JSON.stringify(body)}),d);
  for(const origin of ['https://tamaya.invalid','https://site.example','http://127.0.0.1:8787']){
    const pre=await send(origin,'OPTIONS');
    assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),origin);
    const reply=await send(origin,'GET');
    assert.deepEqual(await reply.json(),{v:rulesVersion,pool:basePool(),rates:chanceRates});
  }
  assert.equal((await send('https://unrelated.example','GET')).status,403);
  assert.equal((await send('https://tamaya.invalid','POST',{action:'open',v:rulesVersion})).status,200);
  assert.equal((await send('https://tamaya.invalid','POST',{action:'open',v:1})).status,400);
});


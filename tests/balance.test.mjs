// Rebuild the published report from the independently seeded physics runs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {estimate,read,compare,model,increment,mixBounds,hall,score} from '../tools/balance.mjs';
import {experiment} from '../tools/strategies.mjs';
import {sample,tasksFor} from '../tools/measure.mjs';
import {MACHINES,fixtures,DRAGON_777_RATE,DRAGON_TRIPLE,wheelValues,KOI_CHANCE} from '../web/machines.mjs';
import {Simulation} from '../web/sim.mjs';
import {chanceRates,JP_STEP,EXJP_STEP,SPIN_CAPACITY} from '../web/progressive.mjs';
import {strategies} from '../web/strategy.mjs';
import {inGame,report} from '../tools/report.mjs';
import {candidates} from '../tools/strategy_comparison.mjs';
import {suggest} from '../tools/calibrate.mjs';
import {nearby,leaders,confirm} from '../tools/shortlist.mjs';

const path=f=>new URL('../'+f,import.meta.url);
const load=key=>read(path('build/'+key+'.json'));
const samples=['check-a','check-b'].map(load),scan=load('sweep');
const guide=readFileSync(path('docs/Balance.txt'),'utf8');
const rows=estimate(samples);

test('Every slow-roll sample finishes without an abrupt impulse or forced recovery',()=>{
  const rolling=load('rolling'),old=load('rolling-baseline');
  assert.equal(rolling.length,8);
  const input=({i,seed,single,shots})=>({i,seed,single,shots});
  assert.deepEqual(old.map(input),rolling.map(input));
  assert.ok(old.some(r=>r.slowReversals>0));
  for(const batch of [rolling,old]){
    const sum=k=>batch.reduce((n,r)=>n+r[k],0).toLocaleString('en-US');
    for(const k of ['samples','slowReversals'])assert.ok(guide.includes(sum(k)));
    assert.ok(guide.includes(Math.max(...batch.map(r=>r.maxSpeedChange)).toFixed(1)));
  }
  for(const i of [0,1,2,3])for(const single of [false,true]){
    const x=rolling.find(v=>v.i===i&&v.single===single);
    assert.equal(x.shots,18000);
    assert.ok(x.samples>0&&x.maxSpeedChange<90);
    assert.equal(x.kicks,0);assert.equal(x.slowReversals,0);assert.equal(x.recovered,0);
  }
});
test('Physics records cover all 101 power settings, cadence variants and independent checks',()=>{
  const uniqueSeeds=new Set();
  for(const [j,data] of [scan,...samples].entries()){
    assert.deepEqual(data.fixtures,fixtures);
    assert.deepEqual(data.chanceRates,chanceRates);
    assert.deepEqual(data.machines,MACHINES.map(m=>m.name));
    const spec=experiment(['sweep','check-a','check-b'][j],data.config.jobs);
    assert.deepEqual(data.config,spec);
    const tasks=tasksFor(spec);
    assert.equal(data.rows.length,tasks.length);
    for(const [k,r] of data.rows.entries()){
      assert.ok(!uniqueSeeds.has(r.seed));
      uniqueSeeds.add(r.seed);
      assert.deepEqual({i:r.i,seed:r.seed,policy:r.policy,count:r.shots},tasks[k]);
      assert.ok(r.hits>0&&r.hits<r.shots);
      assert.ok(r.draws<=r.hits&&r.peak<=SPIN_CAPACITY);
      assert.equal(r.normal+r.featureShots,r.shots);
      assert.equal(r.hits,r.catches.reduce((s,x)=>s+x,0));
      assert.ok(r.spins<=r.hits);
      assert.ok(r.recovered<=r.shots/10000);
      if(j)assert.deepEqual(r.policy,strategies[r.i]);
    }
  }
  for(let i=0;i<4;i++){
    const batch=scan.rows.filter(r=>r.i===i);
    assert.equal(new Set(batch.filter(r=>Object.keys(r.policy).length===1).map(r=>r.policy.power)).size,101);
    assert.ok(batch.some(r=>r.policy.single)&&batch.some(r=>r.policy.pace>1));
    const x=batch.find(r=>JSON.stringify(r.policy)===JSON.stringify(strategies[i]));
    assert.ok(x);
    // Same engine, same clock, same random seed, same physics outcomes.
    assert.deepEqual(sample(i,x.policy,x.shots,x.seed),x);
  }
});
test('Additional strategies use fresh seeds and the same engine, odds and per-shot price',()=>{
  const extra=['nearby','leaders','confirm'].map(load);
  const seeds=new Set([scan,...samples].flatMap(x=>x.rows.map(r=>r.seed)));
  for(const [index,file] of extra.entries()){
    const spec=load(['nearby-config','leaders-config','confirm-config'][index]);
    assert.deepEqual(file.config,spec);
    assert.deepEqual(file.fixtures,fixtures);
    assert.deepEqual(file.chanceRates,chanceRates);
    const tasks=tasksFor(file.config);
    assert.equal(file.rows.length,tasks.length);
    for(const [k,x] of file.rows.entries()){
      assert.ok(!seeds.has(x.seed));seeds.add(x.seed);
      assert.deepEqual({i:x.i,seed:x.seed,policy:x.policy,count:x.shots},tasks[k]);
      assert.equal(x.normal+x.featureShots,x.shots);
      assert.equal(x.hits,x.catches.reduce((s,t)=>s+t,0));
      assert.ok(x.draws<=x.hits&&x.peak<=SPIN_CAPACITY);
    }
  }
  const results=candidates(extra.slice(0,2),samples);
  const confirmed=candidates([extra[2]],samples).flat();
  assert.deepEqual(extra[0].config.policies,nearby());
  assert.deepEqual(extra[1].config.policies,leaders(scan,samples));
  assert.deepEqual(extra[2].config.policies,confirm(extra.slice(0,2),samples));
  const sameGuide=c=>JSON.stringify(c.policy)===JSON.stringify(strategies[c.i]);
  const leading=results.flatMap(list=>[list.find(sameGuide),list.find(c=>!sameGuide(c))]);
  assert.ok(leading.every(Boolean));
  assert.equal(new Set(confirmed.map(c=>JSON.stringify([c.i,c.policy]))).size,8);
  assert.equal(confirmed.length,8);
  for(const i of [0,1,2,3]){
    const own=confirmed.find(c=>c.i===i&&sameGuide(c));
    const alt=confirmed.find(c=>c.i===i&&!sameGuide(c));
    assert.ok(own&&alt);
    assert.ok(guide.includes('Alternate settings')&&guide.includes(MACHINES[i].name.padEnd(17)+alt.policy.power+'%'));
    assert.ok(alt.policy.active!==alt.policy.power||alt.policy.clear||alt.policy.colors);
    assert.ok(own.total>=.98&&own.total<=1,own.i+' held-out guide '+own.total);
    assert.ok(guide.includes((own.total*100).toFixed(2)+'%'));
    assert.ok(guide.includes((alt.total*100).toFixed(2)+'%'));
  }
  for(const item of confirmed){
    assert.equal(item.shots,item.i===0?10000000:3000000);
    assert.ok(leading.some(x=>x.i===item.i&&JSON.stringify(x.policy)===JSON.stringify(item.policy)));
  }
  assert.equal(results.flat().reduce((n,e)=>n+e.shots,0),15000000);
  for(const [i,choices] of results.entries()){
    assert.equal(choices.length,10);
    assert.equal(choices.filter(e=>e.shots===250000).length,5);
    assert.equal(choices.filter(e=>e.shots===500000).length,5);
    for(const c of choices){
      assert.equal(c.baseline,rows[i].total);
      assert.ok(Number.isFinite(c.se)&&c.se>0);
      assert.ok(c.seconds>0);
    }
  }
});
test('All archived spins replay from their original seeds and every regular payout reconciles',()=>{
  assert.equal(DRAGON_TRIPLE,33);
  for(const doc of [scan,...samples,...['nearby','leaders','confirm'].map(load)]){
    for(const r of doc.rows){
      if(r.i===0||r.i===2){
        // The symbol stream is separate from board motion. Re-run every
        // awarded turn, including turns taken from the ten-slot reserve.
        const sim=new Simulation(r.i,r.seed);
        let value=0,draws=0;
        for(let j=0;j<r.spins;j++){
          sim.startSpin();
          if(r.i===0){
            const [a,b,c]=sim.spin.symbols;
            const paid=a===b&&b===c?(a===7?0:33):a===b||b===c||a===c?4:0;
            assert.equal(sim.spin.prize,paid);
            value+=paid;
            if(a===7&&b===7&&c===7)draws++;
          }else{
            const stop=wheelValues[sim.spin.slot];
            if(stop===KOI_CHANCE)draws++;else value+=stop;
          }
        }
        assert.equal(r.draws,draws);assert.equal(r.spinPaid,value);
        if(r.i===0){
          assert.equal(r.catches[2],r.spins+r.overflow);
          assert.equal(r.prizes,3*(r.catches[0]+r.catches[1])+2*r.spins+7*r.overflow+value);
        }else{
          assert.equal(r.hits,r.spins+r.overflow);
          assert.equal(r.prizes,r.hits+5*r.overflow+value);
        }
      }else if(r.i===1){
        assert.equal(r.catches[2],r.draws);
        assert.equal(r.prizes,2*r.hits+16*r.draws);
      }else{
        const catches=r.hits-r.rush/5;
        const extra=r.prizes-r.rush-8*r.draws-catches;
        assert.ok(Number.isInteger(catches)&&catches>=0);
        assert.ok(extra>=0&&extra<=2*catches&&extra%2===0);
      }
    }
  }
});
test('The in-game panel and player guide match both batches, the actual clocks and current rates',()=>{
  const embedded=readFileSync(path('web/estimates.mjs'),'utf8');
  assert.equal(embedded.replaceAll('\r\n','\n'),inGame(rows));
  assert.equal(guide.replaceAll('\r\n','\n'),report(samples,scan));
});
test('Four independent launch strategies pass the long-run target and reproduce the printed returns',()=>{
  assert.equal(rows.length,4);
  for(const r of rows){
    const line=guide.split(/\r?\n/).find(t=>t.trim().startsWith(r.name+' '));
    assert.ok(line,r.name);
    assert.ok(line.includes((r.total*100).toFixed(2)+'%'),line);
    assert.ok(r.total>=.98&&r.total<=1,r.name+' '+r.total);
    assert.ok(r.solo>=.98&&r.solo<=1,r.name+' alone '+r.solo);
    assert.ok(r.low>=.98&&r.high<=1,r.name+' interval '+r.low+' to '+r.high);
    assert.ok(r.shots>=4000000&&r.stats.draws>0&&r.stats.hits>r.stats.draws);
  }
});
test('The new guide records START and rush catches, extra turns and full reserves',()=>{
  const {stats}=rows[0];
  const [side,start]=fixtures[0];
  assert.deepEqual(side,[35]);assert.deepEqual(start,[34,36,3.6]);
  assert.equal(stats.shots,20000000);
  assert.deepEqual(rows.map(r=>r.shots),[20000000,10000000,10000000,10000000]);
  assert.ok(stats.rushHolds>0&&stats.rushHolds<=stats.draws);
  assert.ok(stats.pausedStarts>0&&stats.pausedStarts<=stats.rush/2);
  assert.ok(stats.pausedTicks>stats.rushHolds*8*180);
  assert.ok(stats.pausedTicks<stats.rushHolds*30*180);
  for(const value of [stats.rushHolds,stats.pausedStarts])assert.ok(guide.includes(value.toLocaleString('en-US')));
  assert.ok(stats.rush>0&&stats.rush/2<=stats.catches[2]);
  assert.ok(stats.overflow<=stats.catches[2]&&stats.peak<=SPIN_CAPACITY);
  assert.ok(guide.includes(stats.overflow.toLocaleString('en-US')));
  assert.ok(guide.includes((stats.rush/2).toLocaleString('en-US')));
  assert.equal(DRAGON_777_RATE,.05);
  assert.equal(stats.catches[2],stats.spins+stats.overflow);
  for(const n of [stats.catches[2],stats.spins])
    assert.ok(guide.includes((n/stats.shots*100).toFixed(2)+'%'));
  assert.ok(guide.includes((chanceRates[0].upgrade*chanceRates[0].ex/1000000)+'%'));
  for(const r of chanceRates)for(const n of [r.jp,r.upgrade,r.ex]){
    assert.ok(guide.includes((n/100).toFixed(2)+'%'));
  }
});

test('The paired bonus comparison changes only the Dragon clock for the same million shots',()=>{
  const p=load('rush-comparison');
  assert.deepEqual(p.current,fixtures[0][1]);
  assert.deepEqual(p.rates,chanceRates[0]);
  assert.deepEqual(p.after,samples[0].rows.filter(r=>r.i===0).slice(0,5));
  assert.equal(p.before.length,p.after.length);
  let catches=0,spins=0,shots=0;
  for(const [i,a] of p.before.entries()){
    const b=p.after[i];assert.equal(a.i,0);
    assert.deepEqual([a.policy,a.seed,a.shots],[b.policy,b.seed,b.shots]);
    assert.equal(a.hits,a.catches.reduce((n,v)=>n+v,0));
    assert.equal(a.catches[2],a.spins+a.overflow);
    assert.equal(a.pausedTicks,0);
    assert.ok(b.pausedTicks>0&&b.rushHolds>0&&b.pausedStarts>0);
    shots+=a.shots;
    catches+=b.catches[2]-a.catches[2];
    spins+=b.spins-a.spins;
  }
  assert.equal(shots,1000000);
  assert.ok(catches>0&&spins>0);
  for(const group of [p.before,p.after]){
    for(const item of [r=>r.catches[2],r=>r.rush/2,r=>r.spins,r=>r.overflow]){
      const amount=group.reduce((n,r)=>n+item(r),0);
      assert.ok(guide.includes(amount.toLocaleString('en-US')));
    }
  }
  assert.ok(guide.includes(catches.toLocaleString('en-US')+' more balls'));
  assert.ok(guide.includes(spins.toLocaleString('en-US')+' extra turns'));
});

test('The offline tuning calculation proposes legal whole basis points on all four cabinets',()=>{
  const {candidates:tables,projected,bounds}=suggest(samples.flatMap(x=>x.rows));
  assert.equal(tables.length,4);
  for(const [i,r] of tables.entries()){
    assert.ok(Object.values(r).every(n=>Number.isInteger(n)&&n>0&&n<10000));
    assert.ok(r.jp+r.upgrade<10000);
    assert.ok(Math.abs(projected[i].total-.9895)<.003);
    assert.ok(bounds[i].min>=.98&&bounds[i].max<=1);
  }
});
test('Any mix of recommended play stays within the modelled payout target',()=>{
  const bounds=mixBounds(rows);
  for(const [i,r] of rows.entries()){
    assert.ok(bounds[i].min>=.98&&bounds[i].max<=1,r.name);
    for(const mix of [rows,...rows.map(x=>[x]),[rows[0],rows[1],rows[1],rows[3]]]){
      const v=score(r,hall(mix)).total;
      assert.ok(v>=bounds[i].min-1e-12&&v<=bounds[i].max+1e-12);
    }
  }
});
test('The two progressives pay the pool of miss contributions, minus less than one ball per win',()=>{
  for(const group of [rows,compare(samples,undefined,true)]){
    const sum=f=>group.reduce((s,r)=>s+f(r),0);
    const incoming=sum(r=>r.misses*(JP_STEP+EXJP_STEP)/100);
    const paid=sum(r=>r.growth),wins=sum(r=>r.jpWins+r.exWins);
    assert.ok(paid<=incoming&&paid>incoming-wins);
  }
  assert.equal(increment(0,.01,JP_STEP),0);
  assert.ok(Math.abs(increment(.9,.01,25)-1/((1+.01/.9)**4-1))<1e-10);
});
test('Exact reel means include ordinary spins, chances and every numeric Koi slice once',()=>{
  const spin={shots:1,hits:1,prizes:33,spinPaid:33,spins:1,draws:1};
  const d=model({...spin,i:0}),k=model({...spin,i:2});
  assert.equal(d.entries,DRAGON_777_RATE);
  assert.ok(Math.abs(d.base-3.64)<1e-12);
  assert.equal(k.base,5.8);assert.equal(k.entries,.1);
  const {jp,upgrade,ex}=chanceRates[0];
  assert.equal(d.jpWins,.05*(jp/10000));
  assert.equal(d.exWins,.05*(upgrade/10000)*(ex/10000));
});

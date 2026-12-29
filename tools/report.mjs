// Generate the in-game estimates and the detailed player report from the
// same fixed-strategy runs. This is a build tool. It never runs in a game.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {MACHINES,STEP,fixtures} from '../web/machines.mjs';
import {chanceRates,rateText,RATE_SCALE,JP_BASE,EXJP_BASE,JP_STEP,EXJP_STEP,dragonTicket,dragonTicketCount} from '../web/progressive.mjs';
import {advice,strategies} from '../web/strategy.mjs';
import {candidates} from './strategy_comparison.mjs';
import {stageTiming} from '../web/timing.mjs';
import {read,estimate,hall,mixBounds,combine} from './balance.mjs';

const count=n=>n.toLocaleString('en-US');
const pct=n=>(100*n).toFixed(2)+'%';
function frontPairs(ex){
  let front=0;
  const count=dragonTicketCount(ex);
  for(let j=0;j<count;j++){
    const {reels:s}=dragonTicket(ex,j);
    if(s[0]===s[1]&&s[2]!==s[0])front++;
  }
  return pct(front/count);
}
const line=(name,...v)=>'  '+name.padEnd(16)+v.map(x=>String(x).padStart(9)).join('  ');
const wrap=(t,indent='')=>{
  const rows=[];
  let current=indent;
  for(const word of t.split(/\s+/)){
    if(current.length+1+word.length>73){rows.push(current);current=indent}
    current+=(current===indent?'':' ')+word;
  }
  return [...rows,current].join('\n');
};
function describeTrial(i,p){
  const dial=p.power+'%';
  if(p.single)return dial+', one ball at a time';
  if(p.resumeAt===0)return dial+', wait until the festival ends to fire again';
  if(p.active!=null){
    const timer=i===0?'rush':'wing time';
    const power=dial+', switch to '+p.active+'% when more than '+(p.delay||0)+' s of '+timer+' remains';
    return power+(p.clear?'. At '+dial+', let each ball clear the upper field first.':'');
  }
  return dial+', continuous fire';
}
export function inGame(rows){
  if(rows.length!==MACHINES.length||rows.some((r,i)=>r.i!==i||!Number.isSafeInteger(r.shots)||r.shots<1))
    throw Error('Expected one measured result per machine');
  return '// Display only. Recompute from the archived trials with node tools/report.mjs.\n'+
    'export const sampleSizes=Object.freeze('+JSON.stringify(rows.map(x=>x.shots))+');\n'+
    'export const estimates=Object.freeze('+JSON.stringify(rows.map(x=>pct(x.total)))+');\n';
}
export function report(samples,scan){
  const rows=estimate(samples),pool=hall(rows);
  const groups=samples.reduce((n,d)=>n+d.config.repeat,0);
  const launches=scan.rows.reduce((n,d)=>n+d.shots,0);
  const total=rows.reduce((n,d)=>n+d.shots,0);
  const potValue=(n,base)=>count(Math.round(n+base));
  const bounds=mixBounds(rows);
  const {upgrade,ex}=chanceRates[0];
  const dragon=rows[0].stats;
  const rolls=read(new URL('../build/rolling.json',import.meta.url));
  const oldRolls=read(new URL('../build/rolling-baseline.json',import.meta.url));
  const motionLine=(version,list)=>line(version,count(list.reduce((n,r)=>n+r.samples,0)),
    Math.max(...list.map(r=>r.maxSpeedChange)).toFixed(1),count(list.reduce((n,r)=>n+r.slowReversals,0)));
  const motionShots=rolls.reduce((n,r)=>n+r.shots,0);
  const paired=read(new URL('../build/rush-comparison.json',import.meta.url));
  const left=combine(paired.before),right=combine(paired.after);
  if(JSON.stringify(paired.rates)!==JSON.stringify(chanceRates[0])||
      JSON.stringify(paired.current)!==JSON.stringify(fixtures[0][1])||
      JSON.stringify(paired.after)!==JSON.stringify(samples[0].rows.filter(r=>r.i===0).slice(0,5)))
    throw Error('Run node tools/compare_rush.mjs to update the rush timer comparison');
  const reaches=(upgrade*ex*100/RATE_SCALE**2).toFixed(6).replace(/0+$/,'').replace(/\.$/,'');
  const control=read(new URL('../build/confirm.json',import.meta.url));
  const checks=candidates([control],samples);
  const followup=(name,shots,guide,alt)=>'  '+name.padEnd(17)+shots.padStart(11)+guide.padStart(11)+alt.padStart(12);
  const alternateSettings=[];
  const repeat=[followup('Machine','Shots each','Guided','Alternate'),...checks.map((list,i)=>{
    const own=list.find(x=>JSON.stringify(x.policy)===JSON.stringify(strategies[i]));
    const other=list.find(x=>x!==own);
    if(!own||!other||own.shots!==other.shots)throw Error('Need both control strategies for '+i);
    alternateSettings.push('  '+MACHINES[i].name.padEnd(17)+wrap(describeTrial(i,other.policy),' '.repeat(19)).trimStart());
    return followup(MACHINES[i].name,count(own.shots),pct(own.total),pct(other.total));
  })].join('\n');
  const instructions=MACHINES.map((m,i)=>'  '+m.name+'\n'+wrap(advice(i),'    ')).join('\n\n');
  const secs=(board,ex,pair=false)=>(stageTiming({board,stage:ex?'EXJP':'JP',
    kind:ex?'medium':'small',reels:pair?'776':'405'},ex).duration/1000).toFixed(1)+' s';
  const activity=[line('Machine','Sec/shot','Hit rate','JP draws¹'),
    ...rows.map(r=>line(r.name,(r.stats.ticks*STEP/r.shots).toFixed(2),pct(1-r.misses),(1000*r.entries).toFixed(2)))].join('\n');
  const tables=[
    [line('Machine','Return','95% low','95% high','Alone'),
      ...rows.map(r=>line(r.name,...[r.total,r.low,r.high,r.solo].map(pct)))],
    [line('Machine','Regular','Ordinary','Seeds','Growth'),
      ...rows.map(r=>line(r.name,...[r.base,r.minor,r.fixed-r.base-r.minor,r.growth].map(pct)))],
    [line('Machine','Win JP','Upgrade','Win EXJP'),
      ...chanceRates.map((r,i)=>line(MACHINES[i].name,...[r.jp,r.upgrade,r.ex].map(n=>(n/100).toFixed(2)+'%')))],
    [line('Machine','JP Chance','EXJP'),
      ...MACHINES.map((m,i)=>line(m.name,secs(i,false),secs(i,true))),
      line('Dragon, pair',secs(0,false,true),secs(0,true,true))]
  ].map(t=>t.join('\n'));
  return `TAMAYA PACHINKO   •   Return by machine   •   Version 1.6.0
===========================================================

Each solo shot costs one virtual ball. A 99% return means an average of
99 balls paid back for every 100 launched over the long run. The target
is 98–100% using the best strategies found in testing. All play is free.

${tables[0]}

Return assumes equal numbers of shots on the four machines, with every
player using the recommended strategy with standard effects. Alone
models a hall with just that cabinet. Both columns include JP and EXJP.
The middle columns give a 95% sampling interval for the mixed hall
estimate. An individual game can fall well outside this range, especially
when a jackpot is won. The current pot sizes and how others play matter.

WHAT IF ONE MACHINE IS MORE POPULAR?
-------------------------------------
${[line('Machine','Low','High'),...rows.map((r,i)=>line(r.name,pct(bounds[i].min),pct(bounds[i].max)))].join('\n')}

This second table allows any mix of play on the four machines. It
assumes each player still uses the recommended settings. The numbers
bound the model estimates as the mix changes. They exclude sampling
uncertainty and short-term swings in the live pots.

Each pot's wins per miss in a mixed hall must lie between the lowest
and highest individual rates. A higher win rate means fewer misses
between resets. We applied the two extremes separately to both pots
to get conservative bounds.

HOW TO PLAY THE TESTED STRATEGIES
---------------------------------
Press T in solo play or choose How to play > Strategy > Start guided
launch. This uses the same power and timing rules as the tests. Press T
again to stop. For manual play, try these settings.

${instructions}

${activity}

¹ Expected JP Chances per 1,000 shots. Hit rate counts balls that enter
any prize pocket. Sec/shot measures the average launch interval. Koi has
the slowest recommended pace because each shot waits for a clear board.
The return target is per ball. Playing faster can change the hit rate.

CRIMSON DRAGON    •    RUSH DURING BONUS DRAWS
------------------------------------------------
The gate opens for 10 seconds on any regular triple except 777.
A regular 777 starts JP Chance. If rush is active when 777 lands,
the clock pauses at the exact time left and the gate stays open.
A 999 upgrade keeps the clock paused through EXJP Chance. The timer
and regular spins resume when the last result closes.

Each START pays 2 balls and earns a spin, even while the bonus plays.
When 10 extra spins are waiting, the next START pays 7 balls in total.
The START opening is ${fixtures[0][1][0]} units wide. Its pin sits ${fixtures[0][1][1]} units above it.

  Guided shots               ${count(dragon.shots)}
  START catches during rush  ${count(dragon.rush/2)}
  Rush pauses                ${count(dragon.rushHolds)}
  START catches in a pause   ${count(dragon.pausedStarts)}
  Full-reserve catches       ${count(dragon.overflow)}
  Turns earned               ${count(dragon.spins)}
  START catches per shot     ${pct(dragon.catches[2]/dragon.shots)}
  Reel spins per shot        ${pct(dragon.spins/dragon.shots)}

We replayed ${count(right.shots)} guided shots with the rush clock running
through each bonus. Both runs use the same physics, starting seeds,
power strategy, chance odds and queue rules. Only the clock changes.

                              Running       Paused
  START catches per shot      ${pct(left.catches[2]/left.shots).padStart(7)}      ${pct(right.catches[2]/right.shots).padStart(7)}
  Reel spins per shot         ${pct(left.spins/left.shots).padStart(7)}      ${pct(right.spins/right.shots).padStart(7)}
  All START catches           ${count(left.catches[2]).padStart(7)}      ${count(right.catches[2]).padStart(7)}
  START catches during rush   ${count(left.rush/2).padStart(7)}      ${count(right.rush/2).padStart(7)}
  Spins earned                ${count(left.spins).padStart(7)}      ${count(right.spins).padStart(7)}
  Full-reserve catches        ${count(left.overflow).padStart(7)}      ${count(right.overflow).padStart(7)}

With the clock paused, START caught ${count(right.catches[2]-left.catches[2])} more balls over these
${count(right.shots)} shots. That gave ${count(right.spins-left.spins)} extra turns and ${count(right.overflow-left.overflow)} more catches
with all ten slots full. Both kinds of catch affect the return.

INDEPENDENT STRATEGY CHECK
--------------------------
${repeat}

Alternate settings
${alternateSettings.join('\n')}

For each cabinet we compared guided play with the highest-scoring
alternative from its longer trials. The two strategies faced the same
estimated jackpot values. This set of shots has separate seeds and
can differ from the main return table. Small differences can arise
by chance.

Check Settings > My records or the Solo return line in F3 to see your
own results since version 1.3 began tracking them. Free refills, debug
play and matches are excluded. Regular prizes and confirmed solo jackpot
awards count. An unpaid draw can affect the total when it settles.

WHERE THE RETURN COMES FROM
---------------------------
${tables[1]}

Regular includes pocket prizes, spins, the wheel, reserve overflow and
feature payouts. Ordinary covers the non-jackpot prizes in both bonus
stages. Seeds count the ${count(JP_BASE)} balls in every JP and ${count(EXJP_BASE)} in every EXJP
after a reset. Growth covers the rest of those winnings. Values are
rounded independently and may differ slightly from the total.

Every miss adds ${(JP_STEP/100).toFixed(2)} to JP and ${(EXJP_STEP/100).toFixed(2)} to EXJP. Each jackpot pays whole
balls rounded down and resets only the pot that was won. In this model
the average JP pays about ${potValue(pool.jp,JP_BASE)} balls and the average EXJP pays about
${potValue(pool.ex,EXJP_BASE)}. Actual jackpots start at their seed amounts and keep growing
until someone wins them.

BONUS ODDS
----------
${tables[2]}

Win JP and Upgrade are separate outcomes of a JP Chance. Win EXJP is
conditional on reaching EXJP Chance. Fixed odds never change with a
player's past results, balance or the size of either jackpot.

Every Dragon reel runs from 0 to 9. A pair on a regular spin pays 4.
Every triple except 777 pays 33 and opens the gate for 10 seconds.
The 5% of spins showing 777 earn only JP Chance, with no payout or rush
from the reels. In JP Chance, 777 wins JP and 999 advances to EXJP
Chance. All other stops pay the digit sum, including 000 for zero.
In EXJP Chance, 777 wins EXJP. Every other stop from 000 to 999 pays
the number shown, including zero. From a Dragon JP Chance, the
probability of winning EXJP is
${rateText(upgrade)} × ${rateText(ex)} = ${reaches}%.

Three quarters of regular pairs match on reels one and two. The share
of ordinary stops matching on only those two reels is ${frontPairs(false)} for JP
Chance and ${frontPairs(true)} for EXJP Chance. Every legal result remains possible.
The weights preserve each JP digit sum and the EXJP average by moving
equal weight from higher and lower prices. The average ordinary awards
are 13,452 / 998 balls in JP Chance and 498,723 / 999 in EXJP Chance.

Sakura qualifies at V with the wings open. Koi qualifies only on the
one gold slice among ten. Neko qualifies when all three colors light.
Ordinary JP Chance awards on those machines are 3, 5 or 8 balls. Ordinary
EXJP Chance awards are 25, 40 or 60. Each set has three equally likely
prizes. The different probabilities reflect how often each machine
triggers a chance and how much its other prizes pay.

BONUS ANIMATIONS
----------------
${tables[3]}

The last row shows a Dragon draw where the first two reels match. Only
the final reel takes longer. On a regular spin, the third reel then
slows for 3.20 seconds after the second stop. This applies equally to
a pair and a triple. The wheel and other mechanisms use their usual
timing.

These are seconds of motion in solo play. The Dragon rules card and
the result displays take additional time. Upgrades play both stages.
Matches use faster animations. Reduced effects gives a brief still reveal.
A shorter draw leaves fewer opportunities for START catches while
rush is paused. The estimates use the full display sequence.

HOW THE ESTIMATES WERE CHECKED
-------------------------------
${wrap('A separate test used '+count(launches)+' shots across '+count(scan.rows.length)+' combinations of machine, power and timing. It included every integer dial setting from 0% to 100%, slower shots, single balls and responses to board state. Short runs can produce lucky high scores. The recommended settings performed well over long runs. A different way of timing shots could do better.')}

${wrap('The estimates above use '+count(total)+' shots in '+count(groups)+' independently seeded groups. Each group ran '+count(rows[0].shots/groups)+' shots on Dragon and '+count(rows[1].shots/groups)+' on each other machine. Dragon has more shots to measure the effect of repeated rushes. Each machine has the same weight in the shared hall calculation. The actual 180 Hz physics engine tracked collisions, gates, reserved spins, draw times, rushes and festivals. All balls and pending spins settled at the end of each session.')}

We also compared 40 strategies over 15,000,000 shots, split between
promising settings and the leaders from the short runs. We then ran
eight further checks totaling 38,000,000 shots. Each cabinet had
one guided run and one run at its leading alternative, both using
fresh seeds.

Version 1.6.0 uses fresh physics runs on all four machines. Balls that
roll slowly along a guide keep moving under gravity and friction. A
random push can no longer reverse their direction. The open tulip
arms on Lucky Neko have a shallower angle. Both changes affect how
often balls reach pockets. We set fixed bonus rates for the resulting
catch frequencies, including the extra entries during Dragon pauses.

We checked ${count(motionShots)} shots in each version with the same seeds and
launch settings. A slow step begins below 25 units per second. We
compared velocity before and after one physics step, before collisions
with other balls. A sharp reversal means the velocity changed by more
than 90 units per second in a tick and turned more than 90 degrees.

${line('Game','Steps','Peak','Reversals')}
${motionLine('1.5.0',oldRolls)}
${motionLine('1.6.0',rolls)}

The table counts only slow steps. Peak is the largest velocity change
in units per second. A ball can contribute several steps. Real impacts
can still send a ball back the way it came.

The model uses exact probability averages for reel, wheel and bonus
prizes to reduce the effect of rare wins on estimates. Actual spin stops
still trigger timed features and affect later shots. Each Dragon spin
averages 3.64 regular balls and each Koi turn averages 5.80 before bonus
draws. Measured V catches and completed color sets determine the entry
rates for Sakura and Neko.

The model mixes shots at random. If m is the miss rate and w is the win
rate of a pot, its mean whole-ball growth per win is

  1 / ((1 + w/m)^k - 1)     k = 20 for JP and 4 for EXJP.

This sums the probabilities of at least k, 2k, 3k, ... misses before a
win. The interval uses a jackknife estimate of sampling error, omitting
one group at a time and recalculating both pot averages. It covers
simulation uncertainty under these assumptions. Network delays and
different player behavior can change actual results.

The source ZIP contains the counts and the programs to reproduce them.
From the extracted source folder, run the following with Node.js 24.

  node tools/strategies.mjs report
  node tools/strategy_comparison.mjs
  node --test tests/balance.test.mjs
`;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const checks=['check-a','check-b'].map(k=>read('build/'+k+'.json'));
  const rows=estimate(checks);
  if(rows.some(r=>r.low<.98||r.high>1||r.solo<.98||r.solo>1))throw Error('Outside the return target');
  const guide=report(checks,read('build/sweep.json'));
  writeFileSync('docs/Balance.txt',guide);
  writeFileSync('web/estimates.mjs',inGame(rows));
  console.log(rows.map(r=>r.name+' '+pct(r.total)).join(' · '));
}


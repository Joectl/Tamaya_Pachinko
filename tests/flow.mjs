import {Simulation} from '../web/sim.mjs';
import {STEP} from '../web/machines.mjs';
const shots=Number(process.argv[2]||500);
const points=process.argv.slice(3).map(Number);
for(let i=0;i<4;i++){
  const sim=new Simulation(i,23232);
  const b=sim.board;
  console.log(b.m.name,b.pegs.length,'pins',b.pockets.map(p=>p.type).join(' / '));
  for(const power of (points.length?points:[0,20,40,60,70,80,90,100])){
    const s=new Simulation(i,17891);
    let max=0,total=0,n=0;
    while(s.shots<shots){
      if(s.ready)s.fire(power);
      s.step();max=Math.max(s.balls.length,max);total+=s.balls.length;n++;
    }
    for(let j=0;j<210/STEP&&(s.balls.length||s.spin||s.queue);j++)s.step();
    if(s.hits+s.missed!==shots||s.balls.length||s.spin||s.queue)throw Error('Unsettled game');
    const pct=x=>(100*x/shots).toFixed(1);
    console.log(power+'%',s.catches.map(pct).join(' / '),'hits',pct(s.hits),'payout',pct(s.prizes),'bonus',s.jackpots,'fallbacks',s.recovered,'max',max,'meanTime',(total/n*s.cooldown*STEP).toFixed(1));
  }
}


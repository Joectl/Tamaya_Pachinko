// All boards use millimetre-like playfield units. The centre is (500,500).
export const C = 500, RIM = 400, RAIL = 382, FIELD = 364, BALL = 8.65;
export const STEP = 1/180, ROUND = 60, SETTLE = 8, TAU = 2 * Math.PI;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
export const roundPos = (a,r) => [C + Math.cos(a)*r, C + Math.sin(a)*r];
export const KOI_CHANCE='JP Chance';
export const wheelValues = Object.freeze([KOI_CHANCE, 3, 6, 2, 25, 3, 5, 2, 8, 4]);
// Keep the visible clock consistent on the reels and the bonus overlay.
export const dragonSeconds=seconds=>(seconds>0?Math.max(.1,seconds):0).toFixed(1);
export const DRAGON_777_RATE=1/20;
export const DRAGON_TRIPLE=33;
export const DRAGON_LOCKS=Object.freeze([1.08,1.50,1.99]);
export const DRAGON_REACH_LOCK=4.70;
export const dragonPair=digits=>digits[0]===digits[1];
export const dragonLock=(i,paired)=>i===2&&paired?DRAGON_REACH_LOCK:DRAGON_LOCKS[i];
export const dragonDuration=digits=>dragonLock(2,dragonPair(digits))+.05;
export function dragonPrize([a,b,c]){
  if(a===b&&b===c)return a===7?0:DRAGON_TRIPLE;
  return a===b||a===c||b===c?4:0;
}
export const MACHINES = [
  { id:'dragon', name:'Crimson Dragon', jp:'紅龍', kind:'Digital reels', number:1,
    art:[612,622,517], bright:'#ff4125', dark:'#690912', trim:'#ffcb62', glow:'#ff4920',
    hint:'Land in START to spin. Only 777 earns a JP Chance.',
    goal:'Hit START to spin the reels',
    rules:[
      ['START', 'Guide a ball past the brass pin into the wider START pocket for 2 balls and a spin. The reserve holds 10 extra spins. At capacity, a new qualifying catch pays 5 extra balls.'],
      ['Reel wins', 'Each reel runs from 0 to 9. A pair pays 4 balls. Only 777 starts JP Chance, about once every 20 spins. It pays no extra balls and never starts or resets rush.'],
      ['JP Chance', '777 wins JP. 999 opens EXJP Chance. All other spins pay the sum of the digits, so 284 pays 14 balls.'],
      ['EXJP Chance', '777 wins EXJP. Every other result from 000 to 999 pays its numeric value. For example, 007 pays 7 balls and 000 pays none.'],
      ['Matching reels', 'When the first two match, the last reel slows under the lights. This works on regular spins and in both bonuses. Three in four regular pairs match on the left.'],
      ['Dragon rush', 'Every triple except 777 pays 33 balls and opens the wide START gate for 10 seconds. Each START catch still pays 2 balls and gives a spin. JP Chance and EXJP Chance pause the rush timer and reserved spins. START stays open. The countdown resumes after the result. Side pockets pay 3.']
    ]},
  { id:'kitsune', name:'Sakura Moon', jp:'桜月', kind:'Hanemono', number:2,
    art:[600,602,482], bright:'#fc51bb', dark:'#460943', trim:'#ffe09e', glow:'#fa5bde',
    hint:'Catch an OPEN pocket to unfold the wings, then guide a second ball into V.',
    goal:'Hit OPEN, then aim for V',
    rules:[
      ['OPEN', 'The two pink side pockets and the lower pocket pay 2 balls and open the wings for 7 seconds.'],
      ['V pocket', 'The gold wings guide a second ball into V. Catch it in time to win 18 balls.'],
      ['Chain', 'Another OPEN catch during the window resets the timer. A V win closes the wings.']
    ]},
  { id:'tide', name:'Koi Current', jp:'鯉波', kind:'Prize wheel', number:3,
    art:[617,601,481], bright:'#32d7ff', dark:'#003769', trim:'#ffe194', glow:'#00cfff',
    hint:'Hit SPIN. Only the gold JP Chance slice unlocks the jackpot wheel.',
    goal:'Hit SPIN to turn the wheel',
    rules:[
      ['SPIN', 'Catch the central pocket or either blue side pocket for 1 ball and a turn of the wheel.'],
      ['Gold pointer', 'Win the number of balls under the pointer, up to 25. Only the gold JP Chance slice opens the jackpot wheel.'],
      ['Reserve', 'Up to 10 extra spins can wait. At capacity, each additional SPIN catch pays 5 extra balls.']
    ]},
  { id:'neko', name:'Lucky Neko', jp:'招き猫', kind:'Classic tulips', number:4,
    art:[610,592,497], bright:'#4ee5a1', dark:'#084c34', trim:'#ffdf8d', glow:'#ffd15c',
    hint:'Catch a ball in each of the three tulip colors to open every flower.',
    goal:'Collect all three tulip colors',
    rules:[
      ['Tulips', 'A closed flower has a narrow mouth. Hit it for 1 ball and open the next color for 7 seconds.'],
      ['Wide catch', 'An open flower pays 3 balls. Light red, blue and amber in any order to win 8 more.'],
      ['Festival', 'All five flowers open for 10 seconds. Each catch pays 5 balls during the festival.']
    ]}
];

export const COLORS = ['#ff3a3a', '#3daaff', '#ffbb2c'];
function pointSegmentDistance(x,y,s){
  const dx=s.x2-s.x1, dy=s.y2-s.y1;
  const p=clamp(((x-s.x1)*dx+(y-s.y1)*dy)/(dx*dx+dy*dy),0,1);
  return Math.hypot(x-(s.x1+p*dx),y-(s.y1+p*dy));
}

// Each row gives the clear mouth of each pocket and the centre height
// and radius of its optional brass pin. The mounts keep their full width
// so that the surrounding nail pattern is independent of the aperture.
export const fixtures=[
  // Dragon START has a wider throat with one regular brass nail above it.
  [[35],[34,36,3.6]],
  [[18.75,27,3.6],[18],[21]],
  [[25],[25.25,32,3.6]],
  [[22,32,11],[21,27.5,6.5],[22,32,11]]
];
export function makeBoard(index) {
  const m=MACHINES[index], pegs=[], rails=[], pockets=[], wheels=[];
  const rail=(x1,y1,x2,y2, r=4, kind='guide')=>rails.push({x1,y1,x2,y2,r,kind});
  const pair=(a,b,c,d,r,kind)=>{
    rail(a,b,c,d,r,kind);rail(1000-a,b,1000-c,d,r,kind);
  };
  const wheel=(x,y,r=22)=>wheels.push({x,y,r});
  const cup=(x,y,w,type,label,shade=m.bright,tint=0)=>pockets.push({x,y,w,type,label,shade,tint,id:pockets.length});
  const twins=(x,y,w,t,l,s,c)=>{cup(x,y,w,t,l,s,c);cup(1000-x,y,w,t,l,s,c)};
  let obstacle=null;
  // Dead-end rubber bumper in the upper right forces powerful shots off the rail.
  rail(744,225,734,282,6,'stop');
  if(index===0 || index===1){
    // A sloping roof above the LCD divides the stream. The back of each cabinet
    // is solid so even a ball reflected upwards by a windmill can't enter it.
    const W=index===0?182:162, shoulder=index===0?345:341;
    const y=index===0?305:288, base=index===0?533:510;
    const points=[[500,y],[500+W-17,shoulder-10],[500+W,shoulder+13],
      [500+W,base-36],[500+W-26,base],[500-W+26,base],[500-W,base-36],
      [500-W,shoulder+13],[500-W+17,shoulder-10]];
    for(let i=0;i<points.length;i++)rail(...points[i],...points[(i+1)%points.length],4,'screen');
    obstacle={points,W,y,base};
  }
  if(index===0){
    wheel(236,427,24); wheel(764,427,24);
    pair(167,500,214,540,4);
    pair(258,556,331,595,5);
    pair(365,609,397,618,4);
    twins(257,678,35,'return','3','#ffb324');
    cup(500,698,39,'start','START','#ff3422');
    pair(336,726,370,738,3.5);
  }else if(index===1){
    wheel(238,384,23);wheel(762,384,23);
    wheel(395,554,18);wheel(605,554,18);
    pair(193,463,283,506,4);
    pair(240,646,355,712,4.5);
    twins(324,589,24,'open','OPEN','#ff6fcf');
    cup(500,660,36,'wing','V','#ffcf54');
    cup(500,772,34,'open','OPEN','#ff6fcf');
  }else if(index===2){
    obstacle={x:500,y:410,r:142};
    wheel(266,455,26);wheel(734,455,26);
    pair(201,332,261,360,4);
    pair(190,552,257,583,4);
    pair(314,606,402,644,5);
    twins(248,635,30,'wheel','SPIN','#30cbff');
    cup(500,739,28.5,'wheel','SPIN','#16daff');
  }else{
    wheel(500,325,29);wheel(241,529,21);wheel(759,529,21);
    twins(306,405,24,'tulip','梅',COLORS[0],0);
    cup(500,548,24,'tulip','福',COLORS[1],1);
    twins(375,685,24,'tulip','菊',COLORS[2],2);
    pair(201,428,231,463,3.5);
    pair(380,501,423,526,3.5);
    pair(243,607,284,641,3.5);
    pair(425,737,470,747,3.5);
  }
  // Pins need at least a ball's diameter of clearance from every neighbouring
  // piece of hardware. Curved and staggered rows vary with the cabinet.
  function peg(x,y, gold=false, r=3.6){
    if (Math.hypot(x-500,y-500)>FIELD-2*BALL-r-4) return;
    if (index<2 && x>C-obstacle.W-4 && x<C+obstacle.W+4 &&
        y>obstacle.y+Math.abs(x-500)*.18-5 && y<obstacle.base+6) return;
    if(index===2 && Math.hypot(x-500,y-410)<obstacle.r+26)return;
    if (rails.some(q=>pointSegmentDistance(x,y,q)<r+q.r+2*BALL+2))return;
    if (wheels.some(q=>Math.hypot(x-q.x,y-q.y)<q.r+2*BALL+r+5))return;
    if (pockets.some(q=>{
      const dx=Math.abs(x-q.x),dy=y-q.y;
      const wing=q.type==='wing'||q.type==='start'||q.type==='tulip';
      return dx < q.w/2+(wing ? (q.type==='tulip'?49:84):29) && dy>-(wing?47:31) && dy<54;
    }))return;
    if (pegs.some(q=>(x-q.x)**2+(y-q.y)**2<(q.r+r+2*BALL+1.7)**2))return;
    pegs.push({x,y,r,gold,id:pegs.length});
  }
  const gap=[36,37,35,40][index], step=[34,40,34,38][index];
  for(let row=0;row<20;row++){
    const base=184+row*step;
    if(base>784)break;
    for(let j=-11;j<=11;j++){
      const u=j+(row%2?0.5:0);
      let x=C+u*gap, y=base;
      if(index===0){
        if(base<316)y+=Math.abs(u)*5;
        else y+=Math.cos(u*.65)*7;
        if(base>625) y+=Math.abs(u)*2.1;
      }else if(index===1){
        y+=10*Math.sin((Math.abs(u)+row*.72)*.99);
        x+=Math.sin(row*.7)*4;
      }else if(index===2){
        if(base<590)y+=Math.abs(u)*7;
        else y+=16*Math.cos(u*.81);
      }else{
        y+=4*Math.cos(u)*Math.sin(row);
      }
      if(y<799)peg(x,y,(row%4===1 && Math.abs(u)<6)||Math.abs(u)===6);
    }
  }
  // Extra brass pins at the final drain.
  for(const s of [-1,1])for(let i=0;i<5;i++)peg(500+s*(54+i*29),809-(i*i*2.8),true);
  for(const p of pockets){
    const [width,height,r]=fixtures[index][index===3?p.tint:Math.max(0,p.id-1)];
    p.w=width;
    if(height)pegs.push({x:p.x,y:p.y-height,r,gold:true,id:pegs.length});
  }
  return {m,index,pegs,rails,pockets,wheels,obstacle};
}


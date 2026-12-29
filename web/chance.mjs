// Each draw is a presentation of one already committed result. The arm,
// reel and wheel animations have no authority to create or re-roll a prize.
import {MACHINES,TAU,clamp} from './machines.mjs';
import {reveal,dragonGuide,dragonExGuide,chanceRates,rateText,RATE_SCALE} from './progressive.mjs';
import {lighting,backdrop,marquee,railLights,titleWings,reelLights,contact} from './chance-lights.mjs';
import {stageTiming} from './timing.mjs';
import {stops,stageProgress,bonusRemaining,bonusBrake,detent} from './reels.mjs';
import {digit} from './displays.mjs';
import {brass,brassBand,steelBand,metal,font,ui,star,glow,bulb,screw,pin,sphere,
  rect,path,disk,ring,lin,radial,type,line,containArt} from './finish.mjs';
const $=id=>document.getElementById(id);
const cap=x=>clamp(x,0,1);
const smooth=x=>{x=cap(x);return x*x*(3-2*x)};
const ice=['#ffeaff','#dab0ff','#ffffff','#ac67ef','#591578','#eeadff','#fff1ff','#81399e','#511159'];
const bottom=['#671709','#5b1135','#062b5e','#03372d'];
const plaque=(g,points,paint,stroke,w)=>path(g,points,paint,stroke,w);
const slab=(x,y,w,h,d)=>[[x+d,y],[x+w-d,y],[x+w,y+d],[x+w,y+h-d],[x+w-d,y+h],[x+d,y+h],[x,y+h-d],[x,y+d]];
function lettering(g,s,x,y,h,ex=false){
  const grad=lin(g,x,y-h*.39,x,y+h*.43,ex?
    ['#fff','#fff0ff','#dc80ff','#d0a1ff','#ffedff']:['#fff9c8','#fff8de','#ffcb56','#ff9c22','#ffec8d']);
  type(g,s,x,y+3,h,'#712909',800,font,'center','#1d0811',7.5);
  type(g,s,x,y,h,grad,800,font,'center',ex?'#441158':'#67200b',4.3);
}
function trim(g,i,art,ex,f){
  const band=ex?ice:brassBand;
  g.save();
  plaque(g,slab(8,7,824,465,64),metal(g,410,236,.3,band),'#24090a',6);
  plaque(g,slab(16,15,808,449,57),'#190d1a','#fff3aa',2.6);
  plaque(g,slab(23,22,794,435,56),lin(g,11,100,790,432,band),'#100511',3);
  plaque(g,slab(30,29,780,421,54),'#0e0416','#ffc95d',1.5);
  g.clip();
  if(i===0)containArt(g,art.ryu,28,25,786,434,1.09,.5);
  else containArt(g,art.banners,28,25,786,434,1.02,.74,i);
  const shade=ex?'#401058':bottom[i];
  g.fillStyle=lin(g,0,28,0,450,[shade+'c5',shade+'80','#0b030e66','#0b020da3',shade+'f9']);
  g.fillRect(20,14,810,456);
  g.fillStyle=radial(g,420,230,477,['#13071335','#0c07103b','#0d0617bc']);g.fillRect(10,15,820,456);
  backdrop(g,f);
  g.restore();
  for(let k=0;k<2;k++)for(let j=0;j<2;j++){
    const x=k?768:72,y=j?415:64;
    screw(g,x,y,9);
  }
}
const dropPhase=(ex,a)=>Math.min(1,a/.935)*(ex?9:7);
const chase=(p,ex,a)=>Math.floor(((ex?36:30)+p.index+.01)*(1-(1-cap(a/.925))**1.38));
function dragon(g,p,ex,a,guide,f){
  // Every regular and bonus strip cycles through the same ten digits.
  const face=(value,x,y,z=0)=>digit(g,value,x,y,1.60+.08*z);
  const ribbon=ex?ice:brassBand;
  const grad=lin(g,0,133,0,352,ribbon);
  rect(g,124,137,592,216,27,grad,'#4d0b07',5);
  rect(g,135,147,570,196,20,'#2a050c','#fff2cb',2.5);
  for(let j=0;j<3;j++){
    const x=420+(j-1)*184,stop=stops[j];
    const symbol=Number(p.digits[j]);
    rect(g,x-87,155,174,178,15,lin(g,0,150,0,335,
        ex?['#130423','#57228d','#2c0a3a']:['#22010b','#821b0d','#3c0711']),'#f4b653',2.4);
    g.save();g.beginPath();g.rect(x-86,155,172,178);g.clip();
    if(guide){
      lettering(g,'?',x,242,129,ex);
    }else if(a<stop){
      // The final symbol travels to the center of each window with the
      // same reel motion as the other symbols. All faces are playable.
      const pos=-bonusRemaining(j,a,ex,p.digits[0]===p.digits[1]);
      const offset=pos-Math.floor(pos);
      for(let k=-1;k<=1;k++){
        const index=((symbol+Math.floor(pos)-k)%10+10)%10;
        face(index,x,243+(k+offset)*170);
      }
      g.fillStyle=lin(g,0,154,0,333,['#190322e1','#fdea9f11','#170316d2']);g.fillRect(x-87,155,174,178);
    }else{
      const z=Math.sin(Math.min(1,(a-stop)/.13)*Math.PI);
      face(symbol,x,243,z);
    }
    g.fillStyle=lin(g,x-92,140,x+8,261,['#fff6dc30','#ffffff00']);
    path(g,[[x-89,155],[x+87,155],[x+87,197],[x-87,241]],g.fillStyle);
    g.restore();
    bulb(g,x,143,7,'#ffee65',a>=stop);
    bulb(g,x,346,7,'#ffe99e',a>=stop);
  }
  reelLights(g,f,stops.filter(stop=>a>=stop).length,p.digits[0]===p.digits[1]);
}
function petal(g,x,y,a,r,c){
  g.save();g.translate(x,y);g.rotate(a);
  g.beginPath();g.moveTo(0,0);
  g.bezierCurveTo(-r*.9,-r*.7,-r*.37,-r*1.3,0,-r*.84);
  g.bezierCurveTo(r*.44,-r*1.3,r*.91,-r*.55,0,0);
  g.fillStyle=lin(g,0,0,0,-r,[c,'#ffcdde','#fff5e4']);g.fill();
  g.strokeStyle='#ffbddd';g.lineWidth=1.2;g.stroke();g.restore();
}
function sakuraNodes(p,ex){
  const route=[
    [[461,165],[379,165],[300,170],[340,205],[296,205],[260,237]],
    [[379,165],[461,165],[540,170],[493,205],[419,202],[374,237]],
    [[379,165],[461,165],[540,170],[493,205],[544,205],[580,237]]
  ][p.index];
  if(ex)route.splice(2,0,...route.slice(0,2));
  return [[420,129],...route,[217+203*p.index,282]];
}
function sakura(g,p,ex,a,t,fx){
  const xs=[217,420,623],choices=ex?['25','EXJP','60']:['5','JP','EX'];
  if(p.small)choices[p.index]=p.pick;
  for(const [x,y,r] of [[130,171,29],[690,160,38],[109,291,21],[730,290,19]]){
    for(let j=0;j<5;j++)petal(g,x,y,t*.44+j*TAU/5,r,'#ed478f');
    bulb(g,x,y,5,'#fff69c');
  }
  // A sequence of short ballistic arcs. Each pin sits precisely one ball
  // radius below the contact point, with a final drop between two wings.
  const end=xs[p.index],nodes=sakuraNodes(p,ex);
  for(const [x,y] of [[300,170],[379,165],[461,165],[540,170],[296,205],[340,205],[419,202],[493,205],[544,205],[260,237],[374,237],[489,237],[580,237]]){
    pin(g,{x,y:y+21,r:6.5,gold:true});
  }
  for(let j=0;j<3;j++){
    const x=xs[j],selected=j===p.index&&a>.93,ready=smooth((a-.31)/.4);
    if(selected)glow(g,x,308,105,'#ff87ce',.82);
    for(const d of [-1,1]){
      g.save();g.translate(x+d*53,302);g.scale(d,1);
      g.rotate(-1.4+ready*(selected?1.02:.61));
      path(g,[[-4,0],[14,-18],[49,-13],[58,-6],[24,5],[7,9]],lin(g,0,-20,0,10,brassBand),'#5f142d',3);
      path(g,[[3,-3],[16,-14],[45,-11],[49,-7],[23,0]],'#ec3a96','#fffabd',1.5);
      screw(g,2,-2,5.6);g.restore();
    }
    plaque(g,slab(x-62,293,124,63,14),lin(g,0,292,0,355,brassBand),'#210116',3);
    rect(g,x-53,300,106,47,9,selected?'#faf4c0':'#48132e','#e49a58',2.2);
    type(g,choices[j],x,323,choices[j].length===4?34:47,selected?'#52030d':'#ffecad',800);
  }
  const f=dropPhase(ex,a),j=Math.min(nodes.length-2,Math.floor(f)),u=f-j;
  const [x0,y0]=nodes[j],[x1,y1]=nodes[j+1];
  const height=j===0?9:y1===282?17:22+5*Math.cos(j*2.6);
  const x=x0+(x1-x0)*u,y=y0+(y1-y0)*u-height*4*u*(1-u);
  if(j>0&&u<.34)glow(g,x0,y0+21,26,'#fff4ac',(1-u/.34)*.82);
  if(j>0&&u<.69)contact(g,x0,y0+21,18,fx,1-u/.69);
  if(a<.94){
    if(!fx.quiet){
      for(let k=9;k>0;k--){
        const s=u-k*.024;if(s<0)continue;
        const px=x0+(x1-x0)*s,py=y0+(y1-y0)*s-height*4*s*(1-s);
        glow(g,px,py,16-k,fx.c.light,.56-.052*k);
      }
    }
    sphere(g,x,y,15.4,t*4,'#ff64ab');
  }
  else star(g,end,276,16,'#fffba9',t);
}
// The jackpot and upgrade arcs have the same proportions as the published
// odds. The remaining arc is divided equally among the three regular awards.
function koiTurns(p,ex,a){
  const r=chanceRates[2],low=r.small/(RATE_SCALE*3),mid=r.medium/(RATE_SCALE*3);
  const list=ex?[['EXJP',r.ex/RATE_SCALE,'#ae41de'],['25',mid,'#017292'],['40',mid,'#163784'],['60',mid,'#096baa']]:
    [['JP',r.jp/RATE_SCALE,'#ffc429'],['3',low,'#008fa5'],['EX',r.upgrade/RATE_SCALE,'#9436d6'],['8',low,'#004bb4'],['5',low,'#016592']];
  let offset=0,target=0;
  for(const [s,k] of list){if(s===p.pick)target=offset+k*.5;offset+=k}
  return {list,turns:((ex?8:6)-target)*(1-(1-a)**2.2)};
}
function koi(g,p,ex,a,t,art,fx,duel){
  const r=chanceRates[2],{list,turns}=koiTurns(p,ex,a);
  const rotation=TAU*turns;
  g.save();g.translate(420,240);
  const edge=ex?ice:brass;
  disk(g,0,0,143,metal(g,0,0,.2,edge),'#27130c',4);
  disk(g,0,0,135,'#09172f','#fee78e',2);
  for(let i=0;i<32;i++){
    const u=i*TAU/32;
    bulb(g,129*Math.cos(u),129*Math.sin(u),3.5,ex?'#e695ff':'#82ffff',(i+Math.floor(t*10))%5<3);
  }
  g.save();g.rotate(rotation-Math.PI/2);
  for(const [s,k,c] of list){
    const theta=k*TAU;
    g.beginPath();g.moveTo(0,0);g.arc(0,0,120,0,theta);g.closePath();
    g.fillStyle=radial(g,0,0,119,['#0d163f',c,c,s==='JP'?'#fff5a1':'#1e2c52']);g.fill();
    g.strokeStyle='#fff2c5';g.lineWidth=2;g.stroke();
    g.rotate(theta);
  }
  for(const [s,k] of list){
    const theta=k*TAU;
    g.save();g.rotate(theta*.5);
    g.translate(83,0);g.rotate(Math.PI/2);
    if(s==='JP'||s==='EXJP'){
      // Keep the exact arc at the rim. The medallion gives a narrow
      // jackpot slice a legible name without inflating its odds.
      disk(g,0,0,ex?29:26,metal(g,0,0,0,ex?ice:brassBand),'#261028',2.5);
      disk(g,0,0,ex?25:22,ex?'#611585':'#ffcf4e','#fffad7',1.6);
      type(g,s,0,.5,ex?21:29,ex?'#fffaff':'#64100a',800);
    }else type(g,s,0,0,39,'#fff7d5',800,font,'center','#190c37',3.25);
    g.restore();g.rotate(theta);
  }
  g.restore();
  disk(g,0,0,50,metal(g,0,0,t*.1,brass),'#05031d',2);
  disk(g,0,0,43,'#102448','#fffac4',1.8);
  g.save();g.beginPath();g.arc(0,0,40,0,TAU);g.clip();
  if(a>.965)lettering(g,p.pick,0,0,p.pick.length>=4?25:43,ex||p.pick==='EX');
  else containArt(g,art.banners,-44,-44,88,88,1,.73,2);
  g.restore();
  path(g,[[0,-100],[-18,-131],[-13,-147],[13,-147],[18,-131]],lin(g,-18,0,18,0,brassBand),'#341203',3);
  path(g,[[0,-108],[-11,-132],[11,-132]],'#ed3217','#fff6ad',1.4);
  screw(g,0,-140,5);g.restore();
  contact(g,420,111,13,fx,fx.hit);
  if(fx.landed)contact(g,420,240,50,fx,fx.impact);
  for(const d of [-1,1]){
    const x=420+243*d;
    for(let j=0;j<4;j++){
      const y=178+j*41+6*Math.sin(t*2+j);
      ring(g,x,y,10+(j%3)*4,1.9,'#b2f9ffd4');
      ring(g,x,y,7+(j%3)*4,2,'#fff',3.45,4.25);
    }
    const left=d<0;
    const title=left?(ex?'WIN EXJP':'WIN JP'):(ex?(duel?'POINTS':'BALLS'):'EX CHANCE');
    const tone=left&&!ex?'#ffdb79':ex&&!left?'#96f5ff':'#edbdff';
    rect(g,x-77,194,154,94,14,'#120d24f8',tone,2.4);
    type(g,title,x,220,27,tone,700);
    type(g,rateText(ex?(left?r.ex:r.medium):(left?r.jp:r.upgrade)),x,257,40,'#fff6e9',800);
  }
}
function lucky(g,p,ex,a,t,fx){
  const hues=['#ed302c','#238df0','#ffaf15'];
  const n=chase(p,ex,a)%3;
  const open=smooth((a-.91)/.09);
  const choices=ex?['25','EXJP','60']:['5','JP','EX'];
  if(p.small)choices[p.index]=p.pick;
  for(let j=0;j<3;j++){
    const x=420+(j-1)*222,y=235,c=hues[j],selected=n===j;
    if(selected)glow(g,x,y,143,c,.76);
    const gap=j===p.index?open:0;
    disk(g,x,y,85,metal(g,x,y,.5,brass),'#2f0a05',3.1);
    disk(g,x,y,77,'#27100b','#fff5b5',1.8);
    for(let k=0;k<16;k++){
      const b=TAU*k/16;
      bulb(g,x+69*Math.cos(b),y+69*Math.sin(b),4,c,selected);
    }
    disk(g,x,y,58,radial(g,x,y,58,[selected?'#fff9e4':'#fff0bf',selected?'#ffd978':'#c18742','#793318']),'#fff7b8',2.5);
    if(a<.76){
      type(g,['福','吉','運'][j],x,y+2,61,'#9c2711',800,'"Yu Gothic","Meiryo",serif');
    }else type(g,choices[j],x,y,choices[j].length===4?36:55,'#832009',800,font,'center','#ffecab',2);
    for(const d of [-1,1]){
      g.save();g.translate(x+d*36,y+70);g.scale(d,1);g.rotate(-.015+gap*.49);
      g.beginPath();g.moveTo(-18,0);g.bezierCurveTo(10,-7,33,-44,36,-88);
      g.bezierCurveTo(95,-23,36,25,-15,19);g.closePath();
      g.fillStyle=lin(g,7,0,64,-36,[c,'#ffeed5',c,'#62200e']);g.fill();
      g.lineWidth=4.5;g.strokeStyle=lin(g,0,-30,49,-80,brassBand);g.stroke();
      screw(g,7,4,6.2);g.restore();
    }
    plaque(g,slab(x-56,310,112,39,13),lin(g,x,310,x,348,brassBand),'#381a0c',2);
    bulb(g,x,328,12,c,selected);
    if(selected)contact(g,x,y,78,fx,Math.max(fx.hit,fx.impact));
  }
}
function choice(award,ex){
  const upgrade=!ex&&award.stage==='EXJP';
  const small=!upgrade&&(award.kind==='small'||award.kind==='medium');
  const pick=upgrade?'EX':small?String(award.value):award.kind;
  const index=upgrade?2:small?(award.value===60||award.value===8?2:0):1;
  // JP draws always reserve the right gate for an upgrade.
  const digits=award.board===0?(upgrade?'999':award.reels):null;
  return {pick,small,upgrade,digits,index:small&&!ex?0:index};
}
function dragonResult(award,upgrade){
  if(upgrade)return '999 · EXJP Chance earned';
  const {kind,reels,value}=award;
  if(kind==='small')return [...reels].join(' + ')+' = '+value+(value===1?' ball':' balls');
  if(kind==='medium')return reels+' pays '+value+(value===1?' ball':' balls');
  return '777 wins '+kind+' · +'+value.toLocaleString('en-US')+' balls';
}
function draw(g,art,award,f,duel,test){
  const {ex,u,t,guide,won}=f;
  const i=award.board,p=choice(award,ex);
  g.setTransform(1.5,0,0,1.5,0,0);g.clearRect(0,0,840,480);
  g.lineJoin='round';trim(g,i,art,ex,f);
  if(won)glow(g,420,398,255,ex?'#be58ff':'#fdbc37',.56);
  if(i===0)dragon(g,p,ex,u,guide,f);
  else if(i===1)sakura(g,p,ex,u,t,f);
  else if(i===2)koi(g,p,ex,u,t,art,f,duel);
  else lucky(g,p,ex,u,t,f);
  marquee(g,f);
  const top=(ex?'EXJP':'JP')+(won?' WIN':' CHANCE');
  const peak=i===2;
  const label=i===0?(guide?(ex?'EXJP REELS  000–999':'JP BONUS REELS'):'BONUS SPIN'):reveal[i].toUpperCase();
  const balls=duel?(award.value===1?' POINT':' POINTS'):(award.value===1?' BALL':' BALLS');
  const unit=test?' TEST'+balls:balls;
  const amount=(award.value===0?'':'+')+award.value.toLocaleString('en-US')+unit;
  let bottomLabel=u<1?label:p.upgrade?'EXJP CHANCE EARNED':amount;
  if(f.brake)bottomLabel='FINAL REEL';
  if(i===0&&u===1&&p.small&&!ex)bottomLabel=[...p.digits].join(' + ')+' = '+award.value+balls;
  const headY=peak?61:79;
  const headSize=(peak?58:70)*(1+(won?.09:.045)*f.impact);
  titleWings(g,f,top,headY,headSize);
  lettering(g,top,420,headY,headSize,ex);
  lettering(g,bottomLabel,420,peak?414:402,peak?50:56,ex||u===1&&p.upgrade);
  if(u===1){
    for(const x of [109,728]){
      star(g,x,390,11+5*Math.sin(t*5),ex?'#f3cfff':'#fff9cc',.3+t*.65);
    }
  }
}
export class ChanceShow{
  constructor(api){
    this.api=api;this.el=$('award');this.context=$('chanceArt').getContext('2d');
    this.lights=$('chanceLights');this.rail=this.lights?.getContext('2d');
    this.frame=0;
  }
  cancel(){
    if(this.frame)this.api.endCues?.();
    if(this.lights)this.lights.hidden=true;
    cancelAnimationFrame(this.frame);this.frame=0;this.el.hidden=true;
    $('dragonKey').hidden=true;delete this.el.dataset.win;delete this.el.dataset.reels;delete this.el.dataset.reach;
    $('awardText').textContent='';
  }
  start(award,test,done){
    this.cancel();
    const {board:i,kind}=award,major=kind==='JP'||kind==='EXJP';
    // A receipt already settled by an older hall is still paid at its
    // original value. Never invent new digits for those historical prizes.
    if(i===0&&!award.reels){this.api.celebrate(award,major);done();return}
    const quiet=this.api.quiet(),duel=!!award.duel;
    this.el.classList.toggle('duelAward',duel);
    this.el.hidden=false;this.el.dataset.board=MACHINES[i].id;
    const stage=ex=>{
      const upgrade=!ex&&award.stage==='EXJP';
      let start=performance.now(),previous=start;
      const timing=stageTiming(award,ex,quiet,duel);
      const {lead,duration,hold,reach}=timing;
      const pick=choice(award,ex);
      this.el.dataset.stage=ex?'EXJP':'JP';
      this.el.dataset.phase=lead?'guide':'draw';
      $('dragonKey').hidden=i!==0;
      if(i===0){
        delete this.el.dataset.reels;
        const rate=chanceRates[i];
        $('dragonTarget').textContent=ex?'Win EXJP':'Win JP';
        $('dragonRate').textContent=rateText(ex?rate.ex:rate.jp);
        $('advanceRate').textContent=rateText(rate.upgrade);
        $('otherRate').textContent=rateText(ex?rate.medium:rate.small);
        $('otherRule').textContent=ex?'Win that number':'Add the digits';
      }
      $('awardText').textContent=MACHINES[i].name+' · '+(ex?'EXJP':'JP')+' Chance'+
        (i===0?'. '+(ex?dragonExGuide:dragonGuide):'');
      let settled=false,spinning=false,beat=0,tooth=0,hitTime=-Infinity,entered=false,frozen=false;
      const route=i===1?sakuraNodes(pick,ex):null;
      const cue=(name,number=0,pan=0,progress=0)=>this.api.cue?.(name,{i,ex,number,quiet,pan,progress});
      const render=now=>{
        // A solo player should get the full reading time after closing help
        // or returning to the game. Online match timing stays independent.
        if(!duel&&!test&&(document.hidden||$('sheet').open||!$('pauseShade').hidden)){
          if(!frozen){this.api.endCues?.();frozen=true}
          start+=now-previous;previous=now;
          this.frame=requestAnimationFrame(render);return;
        }
        frozen=false;
        start+=Math.max(0,now-previous-250);previous=now;
        const dt=Math.max(0,now-start),guide=dt<lead;
        const u=stageProgress(dt-lead,timing);
        if(!entered){entered=true;cue('enter')}
        if(!guide&&!spinning){
          spinning=true;this.el.dataset.phase='draw';cue('draw');
        }
        const still=quiet||this.api.quiet();
        const left=i===0?bonusRemaining(2,u,ex,reach):0;
        const braking=!still&&reach&&u>=stops[1]&&u<stops[2];
        if(braking&&!this.el.dataset.reach)this.el.dataset.reach='active';
        else if(!braking&&this.el.dataset.reach)delete this.el.dataset.reach;
        if(!still&&!guide){
          const hit=i===0?stops.filter(stop=>u>=stop).length:
            i===1?Math.floor(dropPhase(ex,u)):
            i===2?Math.floor(koiTurns(pick,ex,u).turns*4):chase(pick,ex,u);
          const changed=hit!==beat;
          if(changed){
            beat=hit;hitTime=dt;
            cue('hit',beat,route?(route[beat][0]-420)/310:0);
            if(reach&&beat===2)cue('pair');
            if(reach&&beat===3)cue('latch');
          }
          if(i===0){
            // Pre-lock clicks follow the ordinary strip in either case.
            const pass=detent(reach&&hit<2?bonusRemaining(2,u,ex,false):left);
            if(tooth>0&&pass!==tooth&&!changed&&hit<3)cue(braking?'brake':'tooth',pass,0,bonusBrake(u));
            tooth=pass;
          }
        }
        if(u===1&&!settled){
          settled=true;this.el.dataset.phase=upgrade?'upgrade':'result';
          if(!upgrade)this.el.dataset.win=kind;
          if(i===0)this.el.dataset.reels=upgrade?'999':award.reels;
          const label=i===0?dragonResult(award,upgrade):upgrade?'Upgrade to EXJP Chance':kind+' · +'+award.value+' balls';
          $('awardText').textContent=duel?label.replace(/ball(s?)/,'point$1'):label;
          cue(upgrade?'upgrade':major?'win':award.value?'pay':'empty');
          if(!upgrade)this.api.celebrate(award,major);
        }
        const fx=lighting(i,ex,still?0:dt*.001,still&&u<1?0:u,guide||still&&u<1,
          still,(dt-lead-duration)*.001,(dt-hitTime)*.001,major&&!upgrade,upgrade);
        if(braking)fx.brake={progress:bonusBrake(u),left};
        draw(this.context,this.api.art(),award,fx,duel,test);
        if(this.rail){
          this.lights.hidden=still;
          if(!still)railLights(this.rail,fx,this.api.board?.()??i);
        }
        if(dt>=lead+duration+hold){
          if(upgrade){stage(true);return}
          this.cancel();done();return;
        }
        this.frame=requestAnimationFrame(render);
      };
      render(start);
    };
    stage(false);
  }
}

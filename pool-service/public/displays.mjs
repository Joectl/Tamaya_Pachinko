import {TAU,COLORS,wheelValues,KOI_CHANCE,dragonPair,dragonSeconds,clamp,roundPos} from './machines.mjs';
import {brass,steel,brassBand,steelBand,gold,font,ui,lin,radial,metal,disk,ring,rect,path,line,type,star,glow,bulb,screw,offsetShadow,containArt} from './finish.mjs';
import {SPIN_CAPACITY} from './progressive.mjs';
import {reelPosition,regularTracking} from './reels.mjs';
import {brakeFrame} from './chance-lights.mjs';
import {stagePath} from './cabinet.mjs';

const red=['#ffef9e','#ff6238','#fb1606','#d00500','#860000','#ff0c00','#ff4311','#b00000'];
const blue=['#d8ffff','#31f4ff','#0098ff','#0045af','#081576','#0266d7','#4cebff','#0147be'];
const dyeGold=['#fff','#fff482','#ffd02c','#e78100','#ae3900','#ffaf10','#fff567','#fb8200'];
const violet=['#ffffff','#f8bcff','#db66f7','#9c29d1','#532376','#c955ee','#e295ff','#781392'];
const symbolCache=new Map();
function makeDigit(n){
  const canvas=document.createElement('canvas');canvas.width=276;canvas.height=246;
  const g=canvas.getContext('2d');
  g.scale(2,2);g.translate(67,56);g.transform(1.3,0,-.103,1,0,0);
  g.font='800 115px '+font;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  const pos=3;
  const below=lin(g,0,-42,0,47,['#663712','#a05a00','#e79000','#4d1c03','#844007','#481501']);
  const outer=lin(g,0,-44,0,50,['#ffffec','#f6e042','#f9a40f','#fff69e','#dc7a05','#ffda3b','#fff5af','#be4b00']);
  const face=lin(g,0,-46,0,48,n===7?red:n===9?violet:n%2?blue:dyeGold);
  const stroke=(col,w,y=0,x=0)=>{g.lineWidth=w;g.strokeStyle=col;g.strokeText(n,x,pos+y)};
  stroke('#150406',16,4.4,1);stroke(below,13,4);
  stroke('#fffcd6',12);stroke(outer,10.3);stroke('#671802',6.6);stroke('#fffabe',4.35);
  stroke('#661102',2.45,1);
  g.fillStyle=face;g.fillText(n,0,pos);
  g.globalCompositeOperation='source-atop';
  path(g,[[-52,-38],[58,-51],[50,-28],[-56,-6]],'rgba(255,255,225,.2)');
  return canvas;
}
export function digit(g,n,x,y,sz=1){
  if(!symbolCache.has(n))symbolCache.set(n,makeDigit(n));
  g.drawImage(symbolCache.get(n),x-67*sz,y-56*sz,138*sz,123*sz);
}
function leds(g,x,y,count,lit,color='#ff3027',space=22){
  const w=count*space+10;
  rect(g,x-w/2,y-10,w,20,9,lin(g,0,y-9,0,y+10,['#613314','#18090a','#2c1711','#d38a27']),lin(g,0,y-9,0,y+8,brass),1.6);
  for(let i=0;i<count;i++)bulb(g,x+(i-(count-1)/2)*space,y,5.1,Array.isArray(color)?color[i]:color,Array.isArray(lit)?lit[i]:i<lit);
}
function magic(g,t,count,x,y,w,h,color,amplitude){
  g.save();
  for(let i=0;i<count;i++){
    const p=((i*1.658+t*(.18+(i%7)/18))%1);
    const px=x+w*((i*5.987+Math.sin(t*1.2+i)*.041)%1),py=y+h*(1-p);
    const a=Math.sin(p*Math.PI)*amplitude;
    g.globalAlpha=clamp(a,0,1);
    if(i%3===0)star(g,px,py,1.1+(i%5)*.76,color,t*.3+i);
    else{
      disk(g,px,py,.75+(i%3)*.55,color);
      if(i%4===1)glow(g,px,py,7,color,.5);
    }
  }
  g.restore();
}
export {reelPosition};
function screen(g,s,t,art,quiet){
  const b=s.board,{index,obstacle:o,m}=b;
  g.save();stagePath(g,o.points,19);g.clip();
  const y=o.y,h=o.base-y;
  const feature=s.feature>0;
  if(index===0){
    g.fillStyle='#300409';g.fillRect(306,303,390,247);
    const pulse=quiet?0:Math.sin(t*1.17)*.009;
    containArt(g,art.ryu,328,313,344,194,(feature?1.14:1)+pulse+.014,.5);
    g.fillStyle=lin(g,0,324,0,524,[[0,'#26000010'],[.37,'#23020900'],[.63,'#3102048a'],[1,'#17000396']]);g.fillRect(310,306,380,236);
    if(!quiet){
      magic(g,t,36,329,320,341,206,'#ffe673',.85);
      for(const x of [449,546])glow(g,x,381,21,'#ff8400',.51+.3*Math.sin(t*3));
    }
    if(!s.spin&&s.digits.every(d=>d===7)&&s.time-s.lastSpin<1.35){
      for(let i=0;i<3;i++)digit(g,7,500+(i-1)*101,443,1.02);
      type(g,'JP CHANCE',500,357,32,'#fff7b6',800,font,'center','#650509',4);
    }else{
      const pair=!s.spin&&s.time-s.lastSpin<1.05&&s.outcome===4;
      const brake=!quiet&&regularTracking(s);
      if(feature){
        const seconds=dragonSeconds(s.feature);
        const fresh=s.outcome===33&&s.time-s.lastSpin<1.8;
        const title=fresh?'RUSH   '+seconds+'s    +33':'DRAGON RUSH   '+seconds+'s';
        rect(g,384,336,232,49,10,lin(g,0,336,0,385,['#aa2908','#480406','#720800']),'#ffce6d',2);
        type(g,title,500,350,24,lin(g,0,341,0,361,gold),800,font,'center','#5d0000',2.7);
        const label=pair?'PAIR  +4':brake?'FINAL REEL':s.queue===SPIN_CAPACITY?'FULL   •   START +7':'START  +2  &  SPIN';
        type(g,label,500,373,20,'#fffae6',800,font,'center','#681001',2);
      }
      g.save();g.beginPath();g.rect(329,388,342,120);g.clip();
      for(let i=0;i<3;i++){
        const x=500+(i-1)*101;
        if(s.spin&&i>=s.spin.locks){
          const offset=reelPosition(s.digits[i],s.spin.symbols[i],i,s.spin.elapsed,dragonPair(s.spin.symbols));
          for(let j=-1;j<=1;j++){
            const n=(Math.floor(offset)-j+10)%10;
            digit(g,n,x,444+((offset%1)+j)*109,1);
          }
          g.fillStyle=lin(g,0,388,0,505,['#700400bd','#ff8d0e13','#590000b0']);g.fillRect(x-48,388,96,118);
        }else{
          const zoom=s.time-s.lastSpin<.25?1.035:1;
          digit(g,s.digits[i],x,444,zoom);
        }
      }
      g.restore();
      if(brake){
        const {progress:v,left}=brake;
        g.save();g.globalCompositeOperation='lighter';
        for(const x of [399,500]){
          line(g,x-38,499,x+38,499,3.4,'#ffbe42');
          line(g,x-38,391,x+38,391,2.4,'#ff7e24');
          glow(g,x,499,32,'#ff9418',.76);
          const a=Math.sin(left*.32+x);
          star(g,x+37*a,499,6+v*2,'#fff4b4',a);
        }
        g.restore();
        brakeFrame(g,601,444,90,111,brake);
        if(!feature){
          rect(g,407,336,186,35,12,lin(g,0,336,0,371,['#a2290a','#4d0807','#821200']),'#ffcd5b',2.2);
          type(g,'FINAL REEL',500,354,25,'#fff6c7',800,font,'center','#590602',2.4);
        }
        for(const d of [-1,1])for(let j=0;j<3;j++){
          const x=500+d*((feature?125:102)+j*12),a=.58+.42*Math.cos(left*.41+j*.97);
          glow(g,x,354,12,'#ff9319',a);
          path(g,[[x-d*5,354],[x+d*2,346],[x+d*2,362]],a>.56?'#fff2a4':'#ff8719');
        }
      }
      if(!s.spin&&!quiet){
        const phase=(t*.65)%3;
        if(phase<1.5){
          const index=Math.floor(phase*2);
          star(g,500+101*(index-1)-24,411,Math.sin(phase*TAU)*11,'#fffef0',.28);
        }
      }
      if(pair&&!feature){
        rect(g,419,339,162,29,13,'#350709e8','#ffd575',1.6);
        type(g,'PAIR  +4',500,354,22,'#ffea8d',800);
      }
    }
  }else{
    g.fillStyle='#180327';g.fillRect(295,285,403,235);
    containArt(g,art.banners,343,304,316,194,1.04,.733,1);
    g.fillStyle=lin(g,0,317,0,494,[[0,'#33093933'],[.47,'#27001a11'],[.81,'#21051899'],[1,'#150121ef']]);g.fillRect(320,303,360,211);
    if(!quiet)magic(g,t,35,340,300,320,190,'#ffbde6',.85);
    const done=s.time-s.lastFeature<1.8;
    const text=feature?'WINGS OPEN':done?'SAKURA V':'SAKURA MOON';
    const col=lin(g,0,423,0,460,['#fff6d7','#ffc2e2','#fff8ee','#ffb8ea']);
    type(g,text,CENTRE,437,37,col,800,font,'center','#490d40',5);
    type(g,feature?'AIM FOR V   •   '+s.feature.toFixed(1)+'s':done?'+18 BALLS':'CATCH AN OPEN POCKET',500,473,18,'#fff5db',700,ui,'center','#2c0728',3);
    if(feature){
      const percent=s.feature/7;
      rect(g,400,487,200,4,2,'#240c31');
      rect(g,400,487,200*percent,4,2,'#ffce55');
    }
  }
  // Physical LCD scan lines and polarizer, kept subtle so text stays readable.
  g.fillStyle='#18081116';
  for(let i=y+3;i<o.base;i+=3)g.fillRect(306,i,395,1);
  g.fillStyle=lin(g,341,320,441,483,['#fff3db23','#fff8da00','#fff2dc0a']);g.fillRect(310,y,384,h);
  stagePath(g,o.points,20);g.strokeStyle='#0700048f';g.lineWidth=6;g.stroke();
  g.restore();
  const n=index===0?10:5;
  const state=index===0?s.queue:Math.ceil(s.feature/7*5);
  leds(g,500,o.base-8,n,state,index===0?'#ff4621':'#ffa4f6',index===0?15:19);
}
const CENTRE=500;
let wheelCache;
function spinWheel(){
  const c=document.createElement('canvas');c.width=c.height=560;
  const g=c.getContext('2d');g.scale(2.4,2.4);g.translate(116.66,116.66);
  const div=TAU/wheelValues.length;
  for(let i=0;i<wheelValues.length;i++){
    const value=wheelValues[i];
    const isChance=value===KOI_CHANCE;
    const colors=isChance?['#93520e','#fe9714','#ffdf5a','#ffb225']:i%2?
      ['#1e0f4d','#0b3681','#1349a5','#052e6a']:['#063e78','#018ea5','#31dceb','#03829e'];
    g.beginPath();g.moveTo(0,0);g.arc(0,0,113,-Math.PI/2-div*.5,-Math.PI/2+div*.5);g.closePath();
    g.fillStyle=radial(g,0,0,113,colors);g.fill();
    g.strokeStyle='#ffe59a';g.lineWidth=1.36;g.stroke();
    if(isChance){
      type(g,'JP',0,-91,32,'#720009',800,font,'center','#fff5ae',2);
      type(g,'CHANCE',0,-70,14.9,'#580309',800,font,'center','#fff6ac',1.5);
    }else{
      type(g,value,0,-83,33.5,'#fff8d8',800,font,'center','#012053',2.9);
      disk(g,0,-105,2.7,'#fff6c3');
    }
    g.rotate(div);
  }
  ring(g,0,0,110,2,'#fff1af');ring(g,0,0,56,2,'#ffdfa1');
  return c;
}
function tide(g,s,t,art,quiet){
  const {x,y}=s.board.obstacle;
  if(!wheelCache)wheelCache=spinWheel();
  g.save();g.translate(x,y);
  g.rotate(s.angle);g.drawImage(wheelCache,-116.66,-116.66,233.32,233.32);g.restore();
  g.save();g.translate(x,y);
  disk(g,0,0,55,metal(g,0,0,.4,brass),'#1c0d0a',2);
  disk(g,0,0,49,'#074662','#fff9d3',2);
  g.save();g.beginPath();g.arc(0,0,47,0,TAU);g.clip();
  if(s.time-s.lastSpin<2&&!s.spin&&s.outcome===0){
    disk(g,0,0,47,radial(g,0,0,47,['#ffef9d','#ffc243','#ce6016']));
    type(g,'JP',0,-9,45,'#7e1008',800,font,'center','#fff5ce',2);
    type(g,'CHANCE',0,18,20,'#66000a',800,font,'center','#fff2ae',1.4);
  }else if(s.time-s.lastSpin<2&&!s.spin){
    type(g,'+'+s.outcome,0,-3,43,'#fff8cd',800,font,'center','#073b6b',3);
    type(g,'BALLS',0,25,15,'#ffd773',700);
  }else{
    containArt(g,art.banners,-49,-49,98,98,1,.73,2);
  }
  g.restore();g.lineJoin='round';
  const marker=[[0,-99],[-18,-132],[-12,-148],[12,-148],[18,-132]];
  path(g,marker,lin(g,-17,-125,16,-127,brassBand),'#32121b',2.4);
  path(g,[[0,-106],[-11,-132],[11,-132]],'#ed3a21','#6b1710',1.35);
  screw(g,0,-139,5.3);
  if(!quiet)glow(g,0,-117,24,'#ffb71e',s.spin?.8:.28);
  leds(g,0,128,10,s.queue,'#1dddfc',14);
  g.restore();
}
function vintage(g,s,t){
  // Three separate colour markers are inset in the bottom apron.
  g.save();
  rect(g,416,765,168,36,17,lin(g,0,765,0,801,brassBand),'#213918',1.6);
  rect(g,420,769,160,27,11,'#143831','#fff1ab',1.6);
  const open=s.feature>0;
  if(open){
    type(g,'FESTIVAL   '+Math.ceil(s.feature)+'s',500,783,20,'#fff2a5',700);
  }else for(let j=0;j<3;j++){
    const x=500+(j-1)*44;
    const active=(s.colors&(1<<j))!==0;
    disk(g,x,782.5,11,COLORS[j],'#ffedbd',1.8);
    if(!active)disk(g,x,782.5,8,'#1b171ac2');
    if(active)glow(g,x,782.5,26,COLORS[j],.82);
    type(g,active?'✓':'•',x,782.2,active?15:13,'#fff3bd',700,ui);
  }
  g.restore();
}
export function displays(g,s,t,art,quiet){
  if(s.index<2)screen(g,s,t,art,quiet);
  else if(s.index===2)tide(g,s,t,art,quiet);
  else vintage(g,s,t);
}


import {TAU, RAIL, FIELD, C, RIM, roundPos, COLORS, wheelValues} from './machines.mjs';
import {armEnd} from './sim.mjs';
import {brass,brassBand,steel,steelBand,gold,ink,font,ui,kanji,lin,radial,metal,fill,disk,ring,rect,path,line,type,star,glow,bulb,screw,offsetShadow,pin,guard,containArt} from './finish.mjs';

function chromeTrack(g,m){
  const trim=metal(g,C,C,-.8,brass),silver=metal(g,C,C,1.47);
  // Outer frame, retaining groove and feed rail.
  ring(g,C,C,386,34,'#09070bd9');
  ring(g,C,C,400,10,silver);
  ring(g,C,C,401,1.6,'#fff2cfb0');
  ring(g,C,C,397.5,2,'#15090c');
  ring(g,C,C,394.5,3.8,trim);
  ring(g,C,C,381,23,radial(g,C,C,395,[[0,'#000'],[.923,'#0e0a14'],[.944,'#423438'],[.966,'#141016'],[.982,'#070608'],[1,'#4d4843']]));
  ring(g,C,C,383,17,metal(g,C,C,.6,['#17171f','#484249','#1d171e','#0b090d','#272529','#0f0e13']));
  ring(g,C,C,388.5,1.6,'#fff4dd42');
  ring(g,C,C,376,2,'#0c0609');
  ring(g,C,C,368,7.7,silver);
  ring(g,C,C,370.7,1.3,'#fffcc999');
  ring(g,C,C,365,3.4,trim);
  ring(g,C,C,362.9,2.7,'#1a0908');
  ring(g,C,C,361,1.25,'#e2b974');
  // A channel of moulded acrylic over the LED strips on the non-launch side.
  g.save();
  for(let i=-4;i<73;i++){
    const a=-1.91+i*.0577;
    if(a>1.416&&a<1.72)continue;
    g.save();g.translate(...roundPos(a,RAIL));g.rotate(a+Math.PI/2);
    rect(g,-10,-10,20,20,2,lin(g,0,-10,0,10,[m.bright,m.dark,'#170a13',m.dark,m.bright]),'#170b0c',1);
    rect(g,-9,-6,18,12,2,lin(g,0,-6,0,6,['#fff4df91',m.bright+'ab',m.dark+'98']));
    line(g,-8,5.5,8,5.5,.75,'#f8c48eaf');
    if(i%6===2)screw(g,0,0,5);
    else if(i%3===0)bulb(g,0,0,3.4,i%2===0?'#ffb53e':m.bright,true);
    else{
      line(g,-6,-1,6,-1,4,m.bright);
      line(g,-6,-2,6,-2,1.5,'#fff7e2');
      line(g,-4,2.5,4,2.5,1.2,'#fffbcd7e');
    }
    g.restore();
  }
  // Direction markers embedded in the polished steel ball guide.
  for(let i=0;i<14;i++){
    const a=2.45+i*.105;
    g.save();g.translate(...roundPos(a,RAIL));g.rotate(a+Math.PI/2);
    for(let j=-1;j<=1;j++){
      const p=j*6;
      path(g,[[p-3,-5],[p+1,0],[p-3,5]],null,j===0?'#ffd3768c':'#fff9da4f',1.4);
    }
    g.restore();
  }
  g.restore();
  // The open ramp at the top of the launch channel.
  g.save();g.beginPath();g.arc(C,C,396,3.816,4.06);
  g.lineTo(...roundPos(4.06,341));g.arc(C,C,341,4.06,3.816,true);
  g.closePath();g.clip();
  ring(g,C,C,374,44,radial(g,C,C,396,[[.80,m.dark],[.86,m.dark],[.98,'#20151a'],[1,'#07050b']]));
  const l=[],r=[];
  for(let i=0;i<=22;i++){
    const t=i/22, a=3.797+t*.26;
    l.push(roundPos(a,370-30*t*t));r.push(roundPos(a,394-26*t*t));
  }
  for(const v of [l,r]){
    path(g,v,null,'#10090c',8);path(g,v,null,silver,5.4);path(g,v,null,'#fff7d390',1.1);
  }
  g.restore();
  for(const v of [l,r]){
    path(g,v,null,'#47250c',6.7);
    path(g,v,null,trim,4.7);
    path(g,v,null,'#fffacb',1.05);
    screw(g,...v.at(-1),4);
  }
  for(const a of [2.355,3.109,3.63,4.21,-.1,.7,1.2,1.935]){
    const [x,y]=roundPos(a,368);screw(g,x,y,4.6);
  }
  g.save();g.translate(...roundPos(2.355,RAIL));g.rotate(2.355+Math.PI/2);
  rect(g,-30,-17,43,34,5,lin(g,0,-15,0,15,steelBand),'#100b0a',2);
  rect(g,-7,-12,21,24,4,'#110d13',lin(g,0,-12,0,12,brassBand),2.5);
  for(let i=0;i<3;i++)line(g,-25+i*6,-10,-25+i*6,10,2.4,'#3f3c40');
  g.restore();
}
function drain(g,m){
  const p=[[436,818],[457,811],[475,824],[525,824],[543,811],[564,818],[551,865],[532,883],[468,883],[449,865]];
  path(g,p,'#13090a',metal(g,500,845,1,brass),3,true);
  for(const s of [-1,1]){
    g.save();g.translate(C,0);g.scale(s,1);
    path(g,[[35,827],[45,817],[62,818],[50,860],[32,872],[32,837]],lin(g,30,840,61,852,steelBand),'#170c08',1);
    screw(g,49,831,4.75);
    g.restore();
  }
  rect(g,465,824,70,45,8,lin(g,500,825,500,868,['#151020','#09060a','#301717']),metal(g,500,854,0),3.6);
  for(let i=0;i<7;i++)line(g,473+i*9,832,473+i*9,843,3.9,'#393033');
  rect(g,468,848,64,23,4,lin(g,0,849,0,871,ink),'#b25f21',1);
  type(g,'O U T',C,860,14.8,'#f0cb93',700);
}
export function stagePath(g,pts,shrink=0,dy=0){
  g.beginPath();
  for(let i=0;i<pts.length;i++){
    const [x,y]=pts[i];
    const nx=x+(500-x)*shrink/175, ny=y+(415-y)*shrink/120+dy;
    if(i===0)g.moveTo(nx,ny);else g.lineTo(nx,ny);
  }
  g.closePath();
}
function jewel(g,x,y,r,m){
  g.save();g.translate(x,y);
  const p=[[-r*1.5,0],[-r*.7,-r*.9],[r*.7,-r*.9],[r*1.5,0],[r*.6,r],[-r*.6,r]];
  path(g,p,lin(g,0,-r,0,r,brassBand),'#40140b',1.8);
  g.scale(.78,.76);
  path(g,p,lin(g,0,-r,0,r,['#fffcee',m.bright,m.dark,m.bright,'#fffadb']),'#6d1a0b',1.4);
  path(g,[[-r*1.5,0],[-r*.68,-r*.9],[-r*.27,0],[-r*.7,r]],'#fff3cd44');
  path(g,[[r*1.5,0],[r*.68,-r*.9],[r*.27,0],[r*.7,r]],'#fff3cd55');
  star(g,-.48*r,-.42*r,r*.55);
  g.restore();
}
function bezel(g,b){
  const {m,obstacle:o}=b, {points:pts}=o;
  g.save();g.lineJoin='round';
  offsetShadow(g,3,10,10);
  stagePath(g,pts,-2,2);fill(g,'#110c0b','#351709',4);
  g.restore();g.save();g.lineJoin='round';
  const frame=lin(g,0,o.y,7,o.base,[[0,'#ffe9a4'],[.088,'#a46616'],[.19,'#ffffd4'],[.35,'#c47715'],[.52,'#603509'],[.71,'#d39127'],[.85,'#ffffc6'],[.92,'#966020'],[1,'#ffdc79']]);
  for(const [i,c] of [[-1,frame],[2,'#481a03'],[3.4,metal(g,500,410,.8,steel)],[8,m.dark],[11,frame],[14,'#301316'],[16,frame],[17.9,'#110911']]){
    stagePath(g,pts,i);fill(g,c);
  }
  for(const s of [-1,1]){
    g.save();g.translate(500,o.y);g.scale(s,1);
    for(let i=0;i<7;i++){
      const x=22+i*(o.W-45)/7;
      const y=9+x*(b.index===0?.176:.29);
      g.save();g.translate(x,y);g.rotate(b.index===0?.176:.28);
      rect(g,-7.1,-3,14.2,6,1.25,lin(g,0,-3,0,3,['#ffffcb',m.bright,'#551015']),'#280810',.8);
      line(g,-5,-1,5,-1,1.3,'#fffbd0');g.restore();
    }
    for(let i=0;i<4;i++){
      const x=o.W-8;
      const y=72+i*24;
      path(g,[[x-4,y-8],[x+3,y-12],[x+3,y+3],[x-4,y+9]],lin(g,x-3,y,x+3,y+9,[m.bright,m.dark,'#ffdb88']),frame,1.3);
    }
    screw(g,o.W-22,b.index===0?45:62,4.4);
    screw(g,o.W-24,o.base-o.y-27,4.4);
    g.restore();
  }
  jewel(g,C,o.y+12,12,m);
  for(const s of [-1,1]){
    g.save();g.translate(C,o.base);g.scale(s,1);
    path(g,[[64,-16],[o.W-25,-16],[o.W-39,-1],[75,2]],lin(g,0,-16,0,2,brassBand),'#49190b',1.2);
    for(let j=0;j<3;j++)path(g,[[77+j*17,-11],[86+j*17,-11],[81+j*17,-5],[72+j*17,-5]],m.dark);
    g.restore();
  }
  g.restore();
}
function wheelFrame(g,b){
  const {x,y,r}=b.obstacle;
  g.save();g.translate(x,y);
  offsetShadow(g,2,8,12);disk(g,0,0,r+4,'#130c0d');g.restore();
  disk(g,x,y,r+1,metal(g,x,y,0,brass),'#582913',1.5);
  disk(g,x,y,r-3,metal(g,x,y,.6,steel),'#422014',1);
  disk(g,x,y,r-9,'#061422','#c79148',2.5);
  for(let j=0;j<36;j++){
    const a=TAU*j/36;
    bulb(g,x+Math.cos(a)*125,y+Math.sin(a)*125,3,j%3?'#1bedff':'#ffc931',true);
  }
  disk(g,x,y,116,'#081220',metal(g,x,y,.2,brass),5);
}
function flower(g,x,y,r,c){
  g.save();g.translate(x,y);
  for(let i=0;i<5;i++){
    g.rotate(TAU/5);g.beginPath();
    g.moveTo(0,2);g.bezierCurveTo(-r*.77,-r*.52,-r*.33,-r*1.28,0,-r*.86);
    g.bezierCurveTo(r*.33,-r*1.28,r*.77,-r*.52,0,2);g.closePath();
    fill(g,lin(g,0,-r,0,0,['#fff2c4',c,c,'#9e2116']),'#efce77',.82);
  }
  disk(g,0,0,r*.23,'#fff4c5','#8d491a');
  g.restore();
}
function vintage(g,b){
  // Low-profile enamel emblems printed underneath the real nail lattice.
  g.save();g.globalAlpha=.78;
  for(let i=0;i<2;i++){
    const x=i?696:304;
    disk(g,x,327,33,metal(g,x,327,.2,brass),'#180b08',1.5);
    disk(g,x,327,30,'#efe5bd','#a5321d',2.5);
    ring(g,x,327,26.5,1,'#a5321d');
    type(g,i?'屋':'玉',x,329,38,'#8b1b16',800,kanji);
  }
  g.globalAlpha=.8;
  for(const s of [-1,1]){
    flower(g,500+s*95,626,20,'#e42a1e');
    flower(g,500+s*111,606,9,'#e96f39');
  }
  g.restore();
}
export function setupBackdrop(g,b,art){
  const {m}=b;
  g.save();
  // Vignette behind the nails, with the original artwork still visible.
  disk(g,C,C,398,radial(g,C,C,398,[[0,'#05020920'],[.6,'#0603122b'],[.9,'#0b020c55'],[1,'#050208ee']]));
  if(b.index===3)vintage(g,b);
  chromeTrack(g,m);
  drain(g,m);
  g.lineJoin='round';g.lineCap='round';
  for(const s of b.rails)guard(g,s,m.bright);
  for(const p of b.pegs)pin(g,p);
  if(b.index<2)bezel(g,b);
  if(b.index===2)wheelFrame(g,b);
  for(const w of b.wheels){
    disk(g,w.x+1,w.y+6,w.r+5,'#05060a66');
    disk(g,w.x,w.y,w.r+3,metal(g,w.x,w.y,1,brass),'#46200d',1);
    for(let i=0;i<14;i++){
      const a=TAU*i/14;
      disk(g,w.x+Math.cos(a)*(w.r+1),w.y+Math.sin(a)*(w.r+1),1,'#58260d');
    }
  }
  g.restore();
}
// Masks preserve the raised sculptures that sit in front of the rail.
export function glass(g,b,img,px){
  const [x,y,r]=b.m.art;
  const contours=[
    ['M0 0 H421 L379 106 L351 137 Q402 144 379 172 L387 184 L377 182 Q371 201 358 211 L365 183 L348 184 Q339 206 329 210 L335 183 L321 181 L321 220 L335 225 L328 243 L329 259 L317 254 Q314 279 294 287 Q307 275 297 257 L275 263 L288 250 L263 248 L279 241 L261 231 L270 230 L246 217 L206 231 L150 293 Q197 316 177 359 Q179 333 159 322 L141 330 Q171 349 145 395 L145 371 L109 384 L119 413 L74 410 L0 460Z',
     'M371 165 C440 201 459 107 399 73 L385 72 C454 114 430 188 375 157Z',
     'M1254 827 L1100 918 L1040 966 L982 995 L970 1017 Q936 998 923 1022 L913 1046 L921 1044 Q922 1062 934 1079 L933 1050 L942 1051 L957 1084 L1007 1075 L941 1099 L944 1113 L817 1254 H1254Z',
     'M993 977 C940 953 858 994 870 1055 Q878 1087 927 1052 L925 1047 Q882 1079 876 1051 C864 1000 941 962 992 984Z'],
    ['M0 830 Q213 885 330 889 L352 885 L366 888 L358 906 L344 911 L339 934 L300 933 L301 960 L336 963 L336 986 L302 984 L310 1059 L287 1171 L0 1163Z M139 920 L192 926 L192 952 L139 948Z M222 929 L271 934 L272 958 L222 955Z M139 977 L235 983 L279 984 L275 1058 L135 1063Z'],
    [],
    ['M0,757 L83,800 L121,831 L184,842 L213,863 L228,901 L254,904 L274,928 L267,969 L289,1059 L353,1254 H0Z']
  ];
  for(const p of contours[b.index]){
    g.save();g.clip(new Path2D(p),'evenodd');g.drawImage(img,0,0,1254,1254);g.restore();
  }
  g.save();g.translate(x,y);g.scale(r/RIM,r/RIM);
  g.beginPath();g.arc(0,0,397,0,TAU);g.clip();
  // Glare lives on top of the metal, not on the enamel backplate.
  const glaze=lin(g,-317,-313,257,325,[[0,'#b8eeff00'],[.14,'#ffffff0e'],[.21,'#ffffff05'],[.37,'#ffffff00'],[.56,'#fff9ee00'],[1,'#a3bfea09']]);
  disk(g,0,0,400,glaze);
  for(let i=0;i<4;i++){
    const start=-2.54+i*.114;
    ring(g,0,0,352+i*4,1.25,'#fff8df3a',start,start+.29);
  }
  g.globalAlpha=.5;
  path(g,[[-347,-270],[-214,-399],[-157,-399],[-399,158],[-404,20]],lin(g,-300,-300,-173,-247,['#fff0','#e2eaff1c','#fff0']));
  g.restore();
}
export function drawPocket(g,p,sim,t,dim=false){
  const {x,y,w,shade}=p;
  const half=w*.5, tulip=p.type==='tulip',wing=p.type==='wing',start=p.type==='start';
  const a=sim.wings[p.id], openness=a*a*(3-2*a);
  const open=sim.isOpen(p);
  const win=sim.time-sim.lastCatch[p.id],light=win<.55;
  g.save();g.lineCap='round';g.lineJoin='round';
  if((open||light)&&!dim)glow(g,x,y,open?51:39,shade,.84);
  const color=lin(g,x,y-12,x,y+26,[shade,'#490e11',shade,'#300910']);
  for(const side of [-1,1]){
    if(!tulip&&!start&&!wing)continue;
    const startX=x+side*(half+4),end=armEnd(p,openness,side);
    // Moulded gold and translucent acrylic gate arms.
    g.save();g.translate(startX,y-1);g.rotate(Math.atan2(end[1]-y+1,end[0]-startX));
    const len=Math.hypot(end[0]-startX,end[1]-y+1);
    if(wing){
      const wingLen=23+openness*(len-23);
      g.scale(1,side);
      path(g,[[-1,0],[wingLen,-6],[wingLen*.9,5],[wingLen*.73,7],[wingLen*.65,14],[wingLen*.48,15],[wingLen*.39,19],[5,15],[-2,10]],
        lin(g,0,-6,1,18,['#ffffde','#ffbc51','#b45726','#faf0a3','#7a3815']),'#411313',1.2);
      line(g,4,7,wingLen*.87,-1,3,'#fff2c0');
      line(g,6,11,wingLen*.67,4,2,'#842910');
    }
    if(tulip){
      g.scale(1,side);
      const len2=Math.max(15,len);
      g.beginPath();g.moveTo(-5,1);g.quadraticCurveTo(len2*.68,-6,len2+1,-4);
      g.quadraticCurveTo(len2*.8,13,-4,10);g.closePath();
      fill(g,lin(g,0,-5,0,11,['#fff6e2',shade,shade,'#612123']),'#ffe29b',1.3);
      line(g,2,-.8,len2-3,-2,1.25,'#fff7e1');
    }else{
      line(g,0,0,len,0,9.6,'#2a1114');
      line(g,0,0,len,0,7.6,lin(g,0,-4,0,4,brassBand));
      line(g,0,0,len,0,2.1,shade);
    }
    screw(g,len,0,3.4);g.restore();
  }
  g.translate(x,y);
  const hp=half+(tulip?10:12), bh=wing||start?33:27;
  path(g,[[-hp-5,1],[-hp,24],[-half+4,bh+4],[half-4,bh+4],[hp,24],[hp+5,1]],
    lin(g,-hp,6,hp,4,steelBand),'#150c09',1.9);
  rect(g,-hp,-5,hp*2,26,6,'#191013',lin(g,0,-5,0,23,brassBand),3);
  rect(g,-half,-4,w,18,4,lin(g,0,-4,0,14,['#2c222a','#050306','#060307','#4a1a15']));
  for(const side of [-1,1]){
    const ox=side*(half+5);
    line(g,ox,-3,ox,16,7.7,lin(g,ox-4,0,ox+4,0,steelBand));
    bulb(g,ox,0,3.6,shade,open||light||!wing);
  }
  if(wing&&!open){
    path(g,[[-half-3,1],[0,-12],[half+3,1],[half+3,10],[-half-3,10]],lin(g,0,-10,0,10,brass),'#40210d',1.5);
    line(g,-half+4,2,half-4,2,3,'#702028');
  }
  const hw=wing?hp:start?hp+9:tulip?hp:hp+5;
  path(g,[[-hw,10],[hw,10],[hw-5,bh-1],[hw-12,bh+4],[-hw+12,bh+4],[-hw+5,bh-1]],
    lin(g,0,8,0,bh+3,['#ffeed4',shade,wing?'#893825':'#681419',shade,'#47111a']),metal(g,0,16,0,brass),2.25);
  if(tulip){
    flower(g,0,19,11,shade);disk(g,0,19,5.1,'#ffdd88');
    for(const s of [-1,1])bulb(g,s*13,18,2.4,shade,open);
  }else{
    const n=p.type==='return'?'+3':p.label;
    type(g,n,0,wing||start?23:20,wing?27:start?21:n.length===2?19:16,'#fffee9',800,font,'center','#4b120b',3);
  }
  if(light)glow(g,0,9,42,'#fffbb0',1-win/.55);
  g.restore();
}


"""Render the game's actual bonus scenes and synchronized effects at 720p.
Requires Playwright, H.264-capable Chrome/Edge and FFmpeg for AAC muxing.
OfflineAudioContext uses the game mixer with the background track disabled.
No player profile, hall or settlement connections are used.
"""
import base64, struct, sys, wave, shutil, subprocess
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from visuals import ROOT,ART,browser,serve,sync_playwright

# A single baseline AVC video track. Samples arrive in presentation order.
def ints(*x):return struct.pack('>'+len(x)*'I',*x)
def shorts(*x):return struct.pack('>'+len(x)*'H',*x)
def box(kind,*parts):
    body=b''.join(parts)
    return ints(len(body)+8)+kind.encode('ascii')+body
def atom(kind,*parts,flags=0):return box(kind,ints(flags),*parts)
def video(samples,keyframes,desc):
    n=len(samples)
    ftyp=box('ftyp',b'isom',ints(512),b'isomiso2avc1mp41')
    unit=ints(65536,0,0,0,65536,0,0,0,0x40000000)
    mvhd=atom('mvhd',ints(0,0,30,n,65536),shorts(256,0),bytes(8),unit,bytes(24),ints(2))
    tkhd=atom('tkhd',ints(0,0,1,0,n),bytes(16),unit,ints(1280<<16,720<<16),flags=7)
    mdhd=atom('mdhd',ints(0,0,30,n),shorts(0x55c4,0))
    hdlr=atom('hdlr',ints(0),b'vide',bytes(12),b'Tamaya Bonus Demo\0')
    avc=box('avc1',bytes(6),shorts(1),bytes(16),shorts(1280,720),
            ints(72<<16,72<<16,0),shorts(1),bytes(32),shorts(24,65535),box('avcC',desc))
    def movie(offset):
        stbl=box('stbl',atom('stsd',ints(1),avc),atom('stts',ints(1,n,1)),
            atom('stss',ints(len(keyframes),*keyframes)),atom('stsc',ints(1,1,n,1)),
            atom('stsz',ints(0,n,*map(len,samples))),atom('stco',ints(1,offset)))
        dinf=box('dinf',atom('dref',ints(1),atom('url ',flags=1)))
        minf=box('minf',atom('vmhd',bytes(8),flags=1),dinf,stbl)
        return box('moov',mvhd,box('trak',tkhd,box('mdia',mdhd,hdlr,minf)))
    return ftyp+movie(len(ftyp)+len(movie(0))+8)+box('mdat',*samples)

SHELL="""<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Barlow;src:url(/vendor/barlow-800.woff2);font-weight:800}
@font-face{font-family:Barlow;src:url(/vendor/barlow-700.woff2);font-weight:700}
@font-face{font-family:"DM Sans";src:url(/vendor/dm-sans.woff2);font-weight:100 900}
@font-face{font-family:Cinzel;src:url(/vendor/cinzel.woff2);font-weight:400 900}
*{margin:0}#board{position:absolute;left:0;top:0;width:960px;height:960px;visibility:hidden}
#board canvas{position:absolute;width:960px;height:960px}
</style><canvas id="output" width="1280" height="720"></canvas>
<canvas id="chanceLights" hidden style="display:none" width="1080" height="1080"></canvas>
<div hidden id="board"><canvas></canvas><canvas></canvas><canvas></canvas></div>
<div id="award" hidden><canvas id="chanceArt" width="1260" height="720"></canvas>
<i id="awardText"></i><i id="dragonKey"></i><i id="dragonTarget"></i>
<i id="dragonRate"></i><i id="advanceRate"></i><i id="otherRate"></i>
<i id="otherRule"></i></div><div id="pauseShade" hidden></div><dialog id="sheet"></dialog>
"""
SCENE="""async () => {
  await Promise.all(['800 96px Barlow','700 34px Barlow','700 24px "DM Sans"','800 27px Cinzel'].map(f=>document.fonts.load(f)));
  const [{Renderer,loadArt},{ChanceShow},{Simulation},{MACHINES},{basePool,resolveChance,chanceRates,rateText},{chanceTime},{AudioRig}]=await Promise.all(
    ['renderer','chance','sim','machines','progressive','timing','audio'].map(k=>import('/'+k+'.mjs')));
  const art=await loadArt(),el=k=>document.getElementById(k);
  const board=el('board'),screen=el('output'),g=screen.getContext('2d',{alpha:false});
  el('award').style.display='none';board.hidden=false;
  const renderer=new Renderer(board,art);
  let fn=null,now=0,done=false;
  Object.defineProperty(performance,'now',{value:()=>now});
  window.requestAnimationFrame=f=>{fn=f;return 1};window.cancelAnimationFrame=()=>{fn=null};
  let rig,offline;
  const show=new ChanceShow({art:()=>art,quiet:()=>false,duel:()=>false,
    cue:(name,info)=>rig.chance.trigger(name,info,now/1000),
    endCues:()=>rig.chance.stop(now/1000),celebrate(){}});
  const bg=document.createElement('canvas');bg.width=1280;bg.height=720;
  const c=bg.getContext('2d',{alpha:false});
  const lampSheet=document.createElement('canvas');lampSheet.width=1280;lampSheet.height=720;
  const lamps=lampSheet.getContext('2d'),fade=lamps.createLinearGradient(0,0,0,720);
  for(const [stop,color] of [[0,'#0000'],[.09,'#0000'],[.24,'#000'],[.76,'#000'],[.91,'#0000'],[1,'#0000']])fade.addColorStop(stop,color);
  const text=(d,t,x,y,font,align,ink)=>{
    d.font=font;d.fillStyle=ink;d.textAlign=align;d.textBaseline='middle';d.fillText(t,x,y);
  };
  const scenes=[
    ['777 wins JP ('+rateText(chanceRates[0].jp)+')    ·    999 opens EXJP Chance ('+rateText(chanceRates[0].upgrade)+')    ·    Other stops pay the digit sum',
      '777 wins EXJP ('+rateText(chanceRates[0].ex)+')    ·    Every other stop pays its three-digit value'],
    ['Open the wings and catch V to earn a JP Chance','The center gate wins EXJP. The outer gates award balls.'],
    ['Land on the gold slice to earn a JP Chance','Watch the gold pointer for the final prize'],
    ['Light all three tulip colors to earn a JP Chance','The last tulip lit reveals the prize']
  ];
  let i=0,award,local=0,regular=null,carry=null,resuming=false,offset=0,pausedAt=0;
  // A repeatable two-catch demonstration. Seed 76 produces 888 then 777
  // through the normal selector. Both balls enter the real START pocket.
  let regularTime=12600;
  async function prepareRegular(resume){
    now=0;local=0;done=false;fn=null;
    resuming=resume;regularTime=resume?5300:12600;
    const s=regular=resume?carry:new Simulation(0,76);
    if(resume&&(!s||!s.queue||s.feature!==pausedAt))throw Error('Rush changed in the bonus');
    offset=s.tick;
    renderer.quality=1.42;renderer.prepare(s.board);
    offline=new OfflineAudioContext(2,(regularTime+160)*48,48000);
    rig=new AudioRig({effects:85,music:0,mute:false,quiet:false},()=>(s.tick-offset)/180);
    rig.connect(offline,false);await rig.ready;
    if(rig.errors.length)throw Error('Missing preview sound');
    s.event=(k,d)=>{
      renderer.t=s.time;renderer.event(k,d);rig.event(k,d);
      if(k==='result'&&d.face!==['888','777','225'][s.spins-1])throw Error('Unexpected demo stop');
    };
    c.fillStyle='#10070d';c.fillRect(0,0,1280,720);
    c.globalAlpha=.36;c.drawImage(art.dragon,-90,-358,1520,1520);c.globalAlpha=1;
    const shade=c.createLinearGradient(0,0,1280,80);
    shade.addColorStop(0,'#190816aa');shade.addColorStop(.66,'#14080bf7');shade.addColorStop(1,'#14080beb');
    c.fillStyle=shade;c.fillRect(0,0,1280,720);
    text(c,'TAMAYA',62,47,'800 27px Cinzel','left','#ffe3a6');
    c.letterSpacing='4px';text(c,'PACHINKO',65,75,'700 13px "DM Sans"','left','#ffdfaa');c.letterSpacing='0px';
    text(c,'Crimson Dragon',640,58,'800 50px Barlow','center','#fff2cf');
    text(c,'REEL DEMO',1225,53,'700 15px "DM Sans"','right','#ffdfa3');
    for(const y of [102,623]){
      c.fillStyle='#d795555e';c.fillRect(610,y,613,1);
    }
    return {time:regularTime,stage:'regular',board:MACHINES[0].name,value:resume?45:37};
  }
  function regularFrame(){
    const s=regular,p=s.board.pockets[2];
    if(now>=regularTime){
      if(!resuming){
        if(s.prizes!==37||s.spins!==2||s.catches[2]!==2||s.spin)throw Error('Incomplete reel preview');
        carry=s;pausedAt=s.feature;
      }else if(s.prizes!==45||s.spins!==3||s.queue!==1||s.feature>0)throw Error('Incomplete rush resumption');
      done=true;return false;
    }
    while(s.tick-offset<Math.round(now*.18)){
      if(s.tick===63||s.tick===1188){
        s.shots++;s.balls.push(s.ball(p.x+7,p.y-15,0,190));
      }
      s.step(!resuming&&s.spins===2&&!s.spin);
    }
    renderer.draw(s,s.time);
    g.drawImage(bg,0,0);
    g.save();g.beginPath();g.roundRect(12,100,592,592,35);g.clip();
    for(const a of board.querySelectorAll('canvas'))g.drawImage(a,12,100,592,592);
    g.restore();
    // Use the actual display and housing from the 3-layer cabinet.
    const [cx,cy,r]=s.board.m.art;
    g.save();g.beginPath();g.roundRect(610,188,614,380,24);g.clip();
    for(const a of board.querySelectorAll('canvas')){
      const scale=a.width/1254;
      g.drawImage(a,(cx-r*.545)*scale,(cy-r*.55)*scale,r*1.09*scale,r*.675*scale,610,188,614,380);
    }
    g.restore();g.strokeStyle='#dca25f';g.lineWidth=2;g.stroke();
    const rush=s.feature>0,after=s.spins===2&&!s.spin,match=s.spin?.locks===2;
    const title=resuming?(rush?'RUSH RESUMED':'RESERVED SPIN'):after?'777    ·    JP CHANCE':rush?'RUSH SPIN':'REGULAR SPIN';
    text(g,title,917,144,'800 38px Barlow','center','#ffda86');
    const caption=resuming?
      (rush?['Rush resumes at '+pausedAt.toFixed(1)+' seconds.','The first saved spin starts right away.']:
       s.spin?['The rush gate closes.','Your reserved spins keep playing.']:['225 pays 4 balls.','One more spin is waiting.']):
      after?['777 opens JP Chance.','Rush pauses with '+s.feature.toFixed(1)+' seconds left.']:
      rush&&s.spins===1?['888 pays 33 balls.','The gate opens for 10 seconds.']:
      rush?['START during rush','2 balls and another regular spin.']:
      match?['Two eights have locked.','Watch the last reel slow down.']:
      ['Each START earns 2 balls and a spin.','All three reels run from 0 to 9.'];
    text(g,caption[0],917,648,'800 32px Barlow','center','#fff0cb');
    text(g,caption[1],917,685,'700 21px "DM Sans"','center','#f8dfd5');
    text(g,resuming?'RUSH    '+s.feature.toFixed(1)+'s      /      RESERVE    '+s.queue+' of 10      /      BONUS    +778':
      'START    '+s.catches[2]+'      /      SPINS    '+s.spins+'      /      BALLS WON    '+s.prizes,
      917,598,'700 17px "DM Sans"','center','#ffc56d');
    return true;
  }
  window.openScene=async k=>{
    if(k<0)return prepareRegular(k===-2);
    regular=null;renderer.quality=1;i=k;const m=MACHINES[i];
    const s=new Simulation(i,4185);renderer.prepare(s.board);renderer.draw(s,s.time);
    c.fillStyle='#08060c';c.fillRect(0,0,1280,720);
    for(const a of board.querySelectorAll('canvas'))c.drawImage(a,-40,-352,1360,1360);
    c.fillStyle='#080512ac';c.fillRect(0,0,1280,720);
    const shadow=c.createLinearGradient(0,0,0,720);
    shadow.addColorStop(0,'#08050aff');shadow.addColorStop(.24,'#08050a05');
    shadow.addColorStop(.72,'#08050a05');shadow.addColorStop(1,'#08050aff');
    c.fillStyle=shadow;c.fillRect(0,0,1280,720);
    text(c,'TAMAYA',52,39,'800 27px Cinzel','left','#ffe3a6');
    c.letterSpacing='4px';text(c,'PACHINKO',55,67,'700 13px "DM Sans"','left','#ffdfaa');c.letterSpacing='0px';
    text(c,m.name,640,52,'800 50px Barlow','center','#fff5e2');
    text(c,carry?'RUSH PAUSED':'BONUS DEMO',1225,37,'700 15px "DM Sans"','right','#ffdfaa');
    if(carry)text(c,pausedAt.toFixed(1)+'s remaining',1225,64,'700 18px "DM Sans"','right','#fff3d2');
    else for(let j=0;j<4;j++){c.fillStyle=j===i?'#ffe0a2':'#ffffff41';c.fillRect(1113+29*j,58,24,5)}
    const r=chanceRates[i],rolls=[r.jp,i===3?0:r.ex,i===0?777:i===1?0:2];
    award=resolveChance(basePool(),i,()=>rolls.shift());
    offline=new OfflineAudioContext(2,Math.ceil((chanceTime(award)+120)*48),48000);
    if(carry)offset=carry.tick;
    rig=new AudioRig({effects:85,music:0,mute:false,quiet:false},()=>now/1000);
    rig.connect(offline,false);await rig.ready;
    if(rig.errors.length)throw Error('Missing game audio');
    local=0;done=false;now=0;show.start(award,false,()=>{done=true});
    return {time:chanceTime(award),stage:award.stage,board:m.name,value:award.value};
  };
  window.drawFrame=()=>{
    now=local++*(1000/30+.00001);
    if(regular)return regularFrame();
    if(fn)fn(now);if(done)return false;
    if(carry){
      while(carry.tick-offset<Math.round(now*.18)){
        if([540,2700].includes(carry.tick-offset)){
          const p=carry.board.pockets[2];
          carry.shots++;carry.balls.push(carry.ball(p.x+7,p.y-15,0,190));
        }
        carry.step(true);
        if(carry.feature!==pausedAt||carry.spin)throw Error('Rush or reserve advanced too soon');
      }
    }
    g.drawImage(bg,0,0);
    g.save();g.globalCompositeOperation='screen';g.globalAlpha=.88;
    // Keep the moving rim behind the main display and clear of captions.
    lamps.globalCompositeOperation='copy';lamps.drawImage(el('chanceLights'),-40,-352,1360,1360);
    lamps.globalCompositeOperation='destination-in';lamps.fillStyle=fade;lamps.fillRect(0,0,1280,720);
    g.drawImage(lampSheet,0,0);g.restore();
    g.save();g.shadowBlur=28;g.shadowColor='#06030c';g.shadowOffsetY=10;g.drawImage(el('chanceArt'),185,99,910,520);g.restore();
    if(carry){
      const s=carry,flash=Math.max(0,1-(s.time-s.lastCatch[2])/1.4);
      for(const x of [99,1181]){
        g.save();
        g.fillStyle='#150c13ed';g.strokeStyle=flash>.3?'#fff4aa':'#af7445';g.lineWidth=1.6;
        g.beginPath();g.roundRect(x-76,270,152,177,16);g.fill();g.stroke();
        text(g,x===99?'START':'RESERVE',x,300,'700 17px "DM Sans"','center','#fdd494');
        g.shadowColor='#ffae48';g.shadowBlur=flash*20;
        text(g,x===99?'+'+(s.prizes-37):s.queue+' / 10',x,357,'800 52px Barlow','center','#fff4d2');
        g.shadowBlur=0;
        if(x===99)text(g,'2 per catch',x,409,'700 17px "DM Sans"','center','#ffdfb1');
        else for(let j=0;j<10;j++){
          g.beginPath();g.arc(x-50+25*(j%5),396+19*Math.floor(j/5),6.5,0,Math.PI*2);
          g.fillStyle=j<s.queue?'#ffcb61':'#483237';g.fill();
        }
        g.restore();
      }
    }
    const ex=el('award').dataset.stage==='EXJP';
    g.font='700 24px "DM Sans"';
    const phase=el('award').dataset.phase;
    const caption=phase==='upgrade'?
      ['999 opens EXJP Chance','The right gate opens EXJP Chance','The purple EX slice opens EXJP Chance','The amber tulip opens EXJP Chance'][i]:
      phase==='result'&&i===0?'778 pays 778 balls. Only 777 wins EXJP.':scenes[i][+ex];
    if(g.measureText(caption).width>1190)throw Error('Caption too long');
    text(g,caption,640,665,'700 24px "DM Sans"','center','#fff6e6');return true;
  };
  const encodeBinary=a=>{
    const x=new Uint8Array(a);let s='';
    for(let i=0;i<x.length;i+=16384)s+=String.fromCharCode(...x.subarray(i,i+16384));return btoa(s);
  };
  window.sound=async samples=>{
    const buf=await offline.startRendering(),pcm=new Int16Array(samples*2);
    if(buf.length<samples)throw Error('short recording');
    for(let ch=0;ch<2;ch++){
      const data=buf.getChannelData(ch);
      for(let j=0;j<samples;j++){
        const fade=Math.min(1,(samples-1-j)/1200);
        const value=data[j]*fade;
        if(!Number.isFinite(value)||Math.abs(value)>=1)throw Error('Invalid audio sample');
        pcm[2*j+ch]=Math.round(value*32767);
      }
    }
    return encodeBinary(pcm.buffer);
  };
  let packets=[],desc=null,frames=0,problem=null;
  const enc=new VideoEncoder({output(chunk,meta){
    if(meta?.decoderConfig?.description)desc=encodeBinary(meta.decoderConfig.description);
    const buf=new Uint8Array(chunk.byteLength);chunk.copyTo(buf);
    packets.push([chunk.timestamp,chunk.type==='key',encodeBinary(buf)]);
  },error:e=>{problem=e.message}});
  enc.configure({codec:'avc1.42001f',width:1280,height:720,bitrate:4600000,framerate:30,
    latencyMode:'realtime',hardwareAcceleration:'prefer-software',avc:{format:'avc'}});
  window.take=async()=>{
    packets=[];
    for(let j=0;j<60;j++){
      if(!window.drawFrame())break;
      const v=new VideoFrame(screen,{timestamp:Math.round(frames*1e6/30)});
      enc.encode(v,{keyFrame:local===1||local%60===0});v.close();frames++;
      if(enc.encodeQueueSize>=6)await enc.flush();
    }
    await enc.flush();
    if(problem)throw Error(problem);
    return {packets,desc,frames,done,stage:regular?'regular':el('award').dataset.stage};
  };
}"""

def render(poster=False,crimson=False):
    frames=[];keys=[];desc=None;pcm=bytearray()
    with serve() as url,sync_playwright() as pw:
        b=browser(pw)
        p=b.new_page(viewport={'width':1280,'height':720})
        p.goto(url+'timing.mjs');p.set_content(SHELL);p.evaluate(SCENE)
        for i in ([-1,0,-2] if crimson else range(4)):
            scene=p.evaluate('i=>window.openScene(i)',i)
            if poster:
                p.evaluate('(n)=>{for(let j=0;j<n;j++)window.drawFrame()}',283 if i<0 else 229 if i==0 else 115)
                p.screenshot(path=ART/f'demo-{i}.png')
                if crimson:p.evaluate('()=>{while(window.drawFrame());}')
                continue
            start=len(frames)
            while True:
                result=p.evaluate('()=>window.take()')
                if result['desc']:
                    config=base64.b64decode(result['desc'])
                    assert not desc or desc==config
                    desc=config
                for ts,key,data in result['packets']:
                    assert abs(ts-len(frames)*1e6/30)<1
                    if key:keys.append(len(frames)+1)
                    frames.append(base64.b64decode(data))
                assert result['frames']==len(frames)
                if result['done']:break
            assert result['stage']==scene['stage']
            samples=(len(frames)-start)*1600
            sound=base64.b64decode(p.evaluate('n=>window.sound(n)',samples))
            assert len(sound)==samples*4 and any(sound)
            pcm.extend(sound)
            assert abs((len(frames)-start)*1000/30-scene['time'])<70
            print(scene,'frames',len(frames)-start,flush=True)
        b.close()
    if poster:return
    assert desc and keys[0]==1
    movie=video(frames,keys,desc)
    dest=ROOT/'build'/('Crimson-Dragon.mp4' if crimson else 'Bonus-preview.mp4')
    raw=ROOT/'build'/'bonus-frames.mp4'
    sound=ROOT/'build'/'bonus-stereo.wav'
    raw.write_bytes(movie)
    with wave.open(str(sound),'wb') as w:
        w.setnchannels(2);w.setsampwidth(2);w.setframerate(48000);w.writeframes(pcm)
    ffmpeg=shutil.which('ffmpeg') or ROOT/'build'/'win32-x64'/'package'/'ffmpeg.exe'
    subprocess.run([ffmpeg,'-v','error','-y','-i',raw,'-i',sound,'-c:v','copy','-c:a','aac',
        '-b:a','192k','-movflags','+faststart',dest],check=True)
    subprocess.run([ffmpeg,'-v','error','-xerror','-i',dest,'-map','0:v:0','-map','0:a:0','-f','null','-'],check=True)
    print(dest.name,len(frames),'frames',dest.stat().st_size,'bytes with stereo effects',flush=True)
if __name__=='__main__':render('--poster' in sys.argv,'--crimson' in sys.argv)

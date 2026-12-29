"""Offline checks of real bonus cues, pause/resume, cancellation and the accessibility mode."""
import sys
from visuals import ROOT, serve, sync_playwright, browser, watch
sys.path.insert(0,str(ROOT/'tools'))
from bonus_preview import SHELL

CHECK="""async ()=>{
  const [{ChanceShow},{loadArt},{chanceTime},{resolveChance,basePool,chanceRates}]=await Promise.all(
    ['chance','renderer','timing','progressive'].map(x=>import('/'+x+'.mjs')));
  const art=await loadArt();
  await Promise.all(['800 96px Barlow','700 34px Barlow'].map(f=>document.fonts.load(f)));
  const el=id=>document.getElementById(id);
  const assert=(ok,desc)=>{if(!ok)throw Error(desc)};
  const sample=document.createElement('canvas');sample.width=84;sample.height=48;
  const g=sample.getContext('2d',{willReadFrequently:true});
  const signature=id=>{
    g.clearRect(0,0,84,48);g.drawImage(el(id),0,0,84,48);
    const data=g.getImageData(0,0,84,48).data;
    let red=0,blue=0,lit=0,hash=0;
    for(let j=0;j<data.length;j+=4){
      red+=data[j];blue+=data[j+2];lit+=data[j+3];
      hash=(hash*31+data[j]*19+data[j+1]*7+data[j+2])>>>0;
    }
    return {red,blue,lit,hash};
  };
  let now=0,callback=null,quiet=false,paused=false,duel=false,cues=[],wins=0,closed=0,credits=0,ends=0;
  Object.defineProperty(performance,'now',{value:()=>now});
  window.requestAnimationFrame=f=>{callback=f;return 1};
  window.cancelAnimationFrame=()=>{callback=null};
  const show=new ChanceShow({art:()=>art,quiet:()=>quiet,duel:()=>duel,
    cue:(event,p)=>cues.push({event,...p,now}),
    endCues:()=>ends++,celebrate:(award,won)=>{credits++;if(won)wins++}});
  const step=ms=>{now+=ms;const fn=callback;callback=null;fn?.(now)};
  const run=(board,fast,reduced)=>{
    const odd=chanceRates[board],rolls=[odd.jp,0];
    const a=resolveChance(basePool(),board,()=>rolls.shift());
    quiet=reduced;duel=fast;now=0;cues=[];wins=0;closed=0;credits=0;
    show.start(a,false,()=>closed++);
    const stages={};
    let prev='';
    for(let j=0;j<740&&callback;j++){
      const {phase,stage}=el('award').dataset;
      if(phase==='draw'){
        const card=signature('chanceArt'),hidden=el('chanceLights').hidden;
        assert(hidden===quiet,'unexpected lamp visibility');
        if(!quiet){
          if(!stages[stage])stages[stage]={card,ring:signature('chanceLights'),first:now};
          else if(now-stages[stage].first>480&&!stages[stage].checked){
            const s=stages[stage];
            assert(s.card.hash!==card.hash,'static draw');
            assert(s.ring.lit>0&&s.ring.hash!==signature('chanceLights').hash,'static rail');
            s.checked=true;
          }
        }else if(prev===stage)assert(stages[stage]===card.hash,'motion in quiet draw');
        else stages[stage]=card.hash;
        if(!fast&&!quiet&&board===0&&!paused&&stage==='JP'&&now>3100){
          el('sheet').showModal();
          const l=cues.length;
          for(let n=0;n<10;n++)step(230);
          assert(cues.length===l&&signature('chanceArt').hash===card.hash,'animation ran behind help');
          el('sheet').close();paused=true;
        }
        prev=stage;
      }
      step(50);
    }
    const names=cues.map(c=>c.event);
    const elapsed=now-((!fast&&!quiet&&board===0)?2300:0);
    assert(Math.abs(elapsed-chanceTime(a,quiet,duel))<=102,'timeline changed');
    assert(wins===1&&closed===1&&credits===1&&el('award').hidden&&el('chanceLights').hidden,'settlement or cleanup');
    assert(names.filter(x=>x==='enter').length===2&&names.filter(x=>x==='draw').length===2,'wrong stage count');
    assert(names.filter(x=>x==='upgrade').length===1&&names.at(-1)==='win','bad upgrade');
    assert(!names.some(x=>x==='pay'||x==='empty'),'extra payout sounds');
    const hits=[false,true].map(ex=>cues.filter(c=>c.event==='hit'&&c.ex===ex).length);
    if(quiet)assert(hits.every(x=>!x)&&!names.includes('tooth'),'quiet contacts');
    else{
      assert(stages.JP.checked&&stages.EXJP.checked,'no animation sampled');
      assert(hits.every(n=>n>=3),'missing contacts');
      if(board===0){
        assert(hits.join(',')==='3,3','wrong reel locks');
        for(const ex of [false,true]){
          const inStage=cues.filter(c=>c.ex===ex);
          const pair=inStage.filter(c=>c.event==='pair'),latch=inStage.filter(c=>c.event==='latch');
          const clicks=inStage.filter(c=>c.event==='brake');
          assert(pair.length===1&&latch.length===1,'missing clutch or latch');
          assert(latch[0].now-pair[0].now>=(fast?.69:1)*(ex?5400:4400),'short third lock');
          assert(clicks.length>=14&&clicks[0].now>=pair[0].now&&clicks.at(-1).now<latch[0].now,'missing strip clicks');
          assert(clicks.at(-1).now-clicks.at(-3).now>clicks[2].now-clicks[0].now,'constant-speed strip');
        }
        const temp=s=>s.red/(s.blue+1);
        assert(temp(stages.JP.ring)>1.3&&temp(stages.EXJP.ring)<1,'lamp colors '+JSON.stringify(stages));
        assert(temp(stages.JP.card)>1.3*temp(stages.EXJP.card),'display color contrast '+JSON.stringify(stages));
      }
      if(board===1)assert(hits.join(',')==='7,9','wrong contact counts on pins');
    }
    return hits;
  };
  const contacts=[];
  for(let board=0;board<4;board++){
    contacts.push(run(board,false,false));
    run(board,true,false);run(board,false,true);
  }
  assert(paused,'pause was not tested');
  quiet=false;duel=false;
  const original=credits;
  show.start({board:0,reels:'776',kind:'small',stage:'JP',value:20},true,()=>closed++);
  step(110);show.cancel();step(80);
  assert(credits===original&&el('chanceLights').hidden&&!callback,'debug cancel');
  const emptySeq=[chanceRates[0].jp,chanceRates[0].ex,0];
  const empty=resolveChance(basePool(),0,()=>emptySeq.shift());cues=[];
  show.start(empty,false,()=>closed++);
  while(callback)step(160);
  assert(cues.at(-1).event==='empty'&&credits===original+1,'000 needs a dry stop');
  return {contacts,ends,paused};
}"""

MIX="""async ()=>{
  const {AudioRig}=await import('/audio.mjs');
  const render=async (ex,prefs={},cancel=false,inactive=false)=>{
    const rate=48000,ctx=new OfflineAudioContext(2,rate*2,rate);
    const rig=new AudioRig({music:0,effects:72,mute:false,quiet:false,...prefs});
    rig.connect(ctx,false);await rig.ready;
    if(rig.errors.length)throw Error(rig.errors.join(','));
    rig.active=!inactive;
    const info={i:0,ex,number:1,quiet:!!prefs.quiet};
    rig.chance.trigger('enter',info,.04);
    if(cancel)rig.chance.stop(.07);
    const count=rig.chance.live.size;
    const a=await ctx.startRendering(),l=a.getChannelData(0),r=a.getChannelData(1);
    let peak=0,sum=0,side=0,late=0;
    for(let j=0;j<l.length;j++){
      peak=Math.max(peak,Math.abs(l[j]),Math.abs(r[j]));
      sum+=l[j]*l[j]+r[j]*r[j];side+=Math.abs(l[j]-r[j]);
      if(j>rate*.23)late+=l[j]*l[j]+r[j]*r[j];
    }
    return {count,peak,sum,side,late};
  };
  return Promise.all([render(false),render(true),render(true,{mute:true}),render(true,{effects:0}),
    render(false,{quiet:true}),render(true,{},true),render(true,{},false,true),render(false,{effects:30})]);
}"""

def main():
    with serve() as url,sync_playwright() as pw:
        errors=[]
        b=browser(pw);page=watch(b.new_page(viewport={'width':1280,'height':720}),errors)
        page.route('**/favicon.ico',lambda route: route.fulfill(status=204))
        page.goto(url+'timing.mjs');page.set_content(SHELL)
        jp,ex,mute,off,quiet,cancel,inactive,soft=page.evaluate(MIX)
        for x in [jp,ex,quiet,soft]:
            assert 0<x['peak']<1 and x['sum']>0,x
        assert jp['side']>0 and ex['side']>0 and jp['count']!=ex['count']
        for x in [mute,off,inactive]:assert x['peak']==0 and x['count']==0
        assert quiet['count']<jp['count'] and quiet['sum']<jp['sum']
        assert soft['sum']<jp['sum']*.42
        assert cancel['count']==0 and cancel['late']<.00001,cancel
        print('Stereo entry levels',round(jp['peak'],3),round(ex['peak'],3),
              'mute, volume, focus, quiet and cancellation verified',flush=True)
        print('JP and EXJP contacts by board',page.evaluate(CHECK),flush=True)
        assert not errors,errors
        b.close()

if __name__=='__main__':main()


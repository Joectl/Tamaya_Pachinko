const $=id=>document.getElementById(id);
const ranges=['speed','gravity','bounce'];
function button(id,f){$(id).onclick=f}
export class DebugPanel{
  constructor(hooks,renderer){
    this.api=hooks;this.renderer=renderer;
    this.log=[];this.history=[];this.drop=false;this.lastUpdate=0;this.fps=0;this.time=0;this.frames=0;
    this.nodes={};
    for(const name of ['Active','Pins','Shots','Catches','Spins','Bonuses','Contacts','Drains','Recovery','Return','Paid','Total']){
      const span=document.createElement('div');span.textContent=name==='Return'?'Base return':name==='Paid'?'Solo shots':name==='Total'?'Solo return':name;
      if(name==='Total'||name==='Paid')span.title='Since 1.3 · regular payouts and both chance stages on this cabinet. Excludes matches and debug play.';
      const data=document.createElement('b');data.textContent='0';
      span.append(data);this.nodes[name]=data;$('metrics').append(span);
    }
    button('closeDebug',()=>this.toggle(false));
    button('debug',()=>this.toggle());
    button('dgPause',()=>{if(!hooks.online())hooks.pause()});
    button('dgStep',()=>{if(hooks.online())return; hooks.pause(true);hooks.single()});
    button('wire',()=>this.switch('wire','showCollision'));
    button('paths',()=>{hooks.sim().trails=!hooks.sim().trails;this.refresh()});
    button('dgDrop',()=>{
      if(hooks.online())return;
      this.drop=!this.drop;if(this.drop)hooks.test();
      this.refresh();
    });
    button('dgGive',()=>{if(!hooks.online()){hooks.test();hooks.give(100);this.record('Added 100 test balls')}});
    button('dgClear',()=>{
      if(hooks.online())return;
      hooks.test();hooks.sim().balls=[];this.record('Cleared active balls');
    });
    button('dgBonus',()=>{
      if(hooks.online())return;
      hooks.test();hooks.feature();this.record('Triggered feature');
    });
    for(const [id,face] of [['dgRegular','776'],['dgRush','888']]){
      button(id,()=>{
        if(hooks.online()||hooks.sim().index!==0)return;
        hooks.test();hooks.feature(face);this.record('Test regular '+face);
      });
    }
    button('dgStart',()=>{
      if(hooks.online()||hooks.sim().index!==0)return;
      hooks.test();const s=hooks.sim();
      s.catch(s.board.pockets.find(p=>p.type==='start'),hooks.holdSpins());
    });
    for(const [k,fill] of [['dgExtra',false],['dgFill',true]]){
      button(k,()=>{
        if(hooks.online()||![0,2].includes(hooks.sim().index))return;
        hooks.test();hooks.reserve(fill);
        this.record(fill?'Filled all ten slots':'Test spin added');
      });
    }
    button('dgRestore',()=>{
      if(hooks.online())return;
      this.drop=false;
      if(hooks.testing())hooks.restore();else hooks.test(true);
      this.refresh();
    });
    for(const id of ranges){
      $(id).oninput=()=>{
        if(hooks.online())return;
        const n=Number($(id).value);
        hooks.test();
        if(id==='speed')hooks.setSpeed(n);else hooks.sim()[id]=n;
        this.refresh();
      };
    }
    $('playfield').addEventListener('pointerdown',e=>{
      if(!this.drop||hooks.online()||e.button!==0||!this.visible)return;
      const [x,y]=renderer.coordinates(e);
      if(hooks.sim().drop(x,y))this.record('Dropped ball at '+Math.round(x)+', '+Math.round(y));
      else hooks.notify('Choose an open spot inside the rail');
    });
  }
  get visible(){return !$('diagnostics').hidden}
  toggle(value=!this.visible){
    $('diagnostics').hidden=!value;
    if(!value){
      this.drop=false;
      this.renderer.showCollision=false;
      this.api.sim().trails=false;
      $('playfield').classList.remove('dropping');
    }else{
      this.lastUpdate=0;this.refresh();
    }
  }
  switch(_,field){this.renderer[field]=!this.renderer[field];this.refresh()}
  reset(){
    this.log=[];this.drop=false;this.refresh();this.record(this.api.sim().board.m.name+' loaded');
  }
  refresh(){
    const a=this.api,match=a.online(),s=a.sim();
    $('mutable').hidden=match;
    $('observer').hidden=!match;
    $('dgPause').disabled=$('dgStep').disabled=match;
    $('dgPause').textContent=a.paused()?'Resume':'Pause';
    $('dgDrop').setAttribute('aria-pressed',String(this.drop));
    $('playfield').classList.toggle('dropping',this.drop&&!match);
    $('dgRestore').textContent=a.testing()?'Exit test session':'Fresh test session';
    $('dgNotice').textContent=a.testing()?'Test progress is temporary. Exit to return to your saved game.':'Changing the simulation starts a separate test session. Your regular game stays saved.';
    $('wire').setAttribute('aria-pressed',String(this.renderer.showCollision));
    $('paths').setAttribute('aria-pressed',String(s.trails));
    $('dgBonus').textContent=['Force 777','Open wings','Force JP slice','Start festival'][s.index];
    $('dgHit').textContent=['Test 777','Test V catch','Test JP slice','Test 3 colors'][s.index];
    this.rushClock();
    $('dgReels').hidden=s.index!==0;
    $('dgSpins').hidden=![0,2].includes(s.index);
    for(const id of ranges){
      const n=id==='speed'?a.speed():s[id];
      $(id).value=n;$(id+'Text').textContent=n.toFixed(2)+'×';
    }
  }
  rushClock(){
    const a=this.api,s=a.sim(),line=$('dgRushClock');
    line.hidden=s.index!==0;
    if(line.hidden)return;
    const state=s.feature<=0?'Ready':a.rushPaused()?'Bonus pause':a.paused()?'Paused':'Running';
    if(line.dataset.state!==state){
      line.dataset.state=state;$('dgRushState').textContent=state;
    }
    $('dgRushTime').textContent=s.feature.toFixed(3)+' s';
  }
  record(msg){
    this.log.unshift([this.api.sim().time.toFixed(1)+'s',msg]);
    this.log.length=Math.min(this.log.length,5);
    if(this.visible)this.events();
  }
  events(){
    $('events').replaceChildren(...this.log.map(([time,msg])=>{
      const el=document.createElement('div'),stamp=document.createElement('span');
      stamp.textContent=time;el.append(stamp,document.createTextNode(msg));return el;
    }));
  }
  frame(now,dt){
    this.time+=dt;this.frames++;
    if(this.time>=.32){
      this.fps=this.frames/this.time;
      this.frames=0;this.time=0;this.history.push(this.fps);
      if(this.history.length>92)this.history.shift();
    }
    if(!this.visible||now-this.lastUpdate<145)return;
    this.lastUpdate=now;
    const a=this.api,s=a.sim();
    this.rushClock();
    $('perf').textContent=this.fps.toFixed(0)+' fps    ·    180 Hz    ·    '+s.time.toFixed(1)+'s';
    const g=$('graph').getContext('2d');
    g.clearRect(0,0,528,70);g.lineWidth=2;g.strokeStyle='#9987645c';
    g.beginPath();g.moveTo(0,20);g.lineTo(528,20);g.stroke();
    g.strokeStyle='#7dedcf';g.lineWidth=3;g.beginPath();
    this.history.forEach((v,i)=>g.lineTo(526-(this.history.length-i-1)*5.7,Math.max(4,68-v*.8)));g.stroke();
    const paid=a.testing()||a.online()?null:a.returns();
    const vals={Paid:paid?.shots??'—',Total:paid?.rate??'—',Active:s.balls.length,Pins:s.board.pegs.length,Shots:s.shots,Catches:s.hits,Spins:s.spins,Bonuses:s.jackpots,
      Contacts:s.contacts,Drains:s.missed,Recovery:s.recovered,Return:s.shots?Math.round(100*s.prizes/s.shots)+'%':'—'};
    for(const k in vals)this.nodes[k].textContent=vals[k];
    this.events();
  }
}


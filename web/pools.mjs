import {basePool,playPool,validPool,settle,resolveChance,choose,validStream,validAward,validProgress,goals,qualify,reveal,potText,rulesVersion,dragonGuide,dragonExGuide,chanceRates,rateText} from './progressive.mjs';
import {MACHINES} from './machines.mjs';
import {LANDING_MS} from './timing.mjs';
import {ChanceShow} from './chance.mjs';
import {net} from './connection.mjs';
import {CommunityHall} from './hall.mjs';
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-US');
const offlineKey='tamaya.practice-pool.v1';
function newAccount(){
  return {pool:basePool(),pending:'',size:0,seq:0,token:'',progress:0,chances:0,jpWins:0,exWins:0,earned:0,history:[]};
}
export function accountFrom(v){
  if(v&&typeof v==='object'&&v.progress===undefined){
    v.progress=0;v.chances=v.history?.length||0;
    if(Array.isArray(v.history))v.history=v.history.map(x=>({...x,board:0}));
  }
  if(!v||!validPool(v.pool)||typeof v.token!=='string'||!Number.isSafeInteger(v.seq)||v.seq<0||
    !validProgress(v.progress)||!Number.isInteger(v.size)||v.size<0||v.size>40||
    !['chances','earned','jpWins','exWins'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)||
    typeof v.pending!=='string'||v.pending.length>2000000||!/^[MHROWVABCDEKL!]*$/i.test(v.pending)||v.size>v.pending.length||
    !Array.isArray(v.history)||!v.history.every(validAward))return newAccount();
  return v;
}
const readOffline=()=>{
  try{const p=JSON.parse(localStorage.getItem(offlineKey));if(validPool(p))return p}catch{}
  return basePool();
};
export class Pools{
  constructor(saved,api){
    this.api=api;
    this.account=accountFrom(saved);this.unrevealed=null;
    this.show=new ChanceShow({...api,celebrate:(x,major)=>{
      if(x.duel&&this.room)this.shownPoints+=x.value;
      this.unrevealed=null;this.update();api.celebrate(x,major);
    }});
    this.sample=null;this.awards=[];this.animating=false;this.active=null;this.running=false;
    this.landing=null;this.revealTimer=0;
    this.endpoint=net.endpoint;
    this.label='Connecting';
    this.detail='Connecting to the shared jackpot service.';
    this.connected=false;this.trouble=0;this.nextCheck=0;this.nextWrite=0;
    this.transport=null;
    if(net.mode==='practice')this.practice();
    else if(!this.endpoint){
      this.endpoint='community';
      this.transport=new CommunityHall(p=>{
        const a=this.account;
        if(this.connected&&!this.running&&!this.sample&&
          (a.pool.jpWins<p.jpWins||a.pool.exWins<p.exWins))this.api.notify('A player won '+p.previous+' · '+fmt(p.lastWin)+' balls');
        a.pool=p;
        this.trouble=0;this.nextCheck=0;this.connected=true;this.label='JP Chance';
        this.detail=this.transport.detail;this.update();
      },()=>{
        this.connected=false;this.label='Reconnecting';
        this.detail='Reconnecting to the community pool. Ball results are saved and will be submitted in order.';this.update();
      },net.hall||undefined);
      addEventListener('pagehide',()=>this.transport?.close());
    }
    this.update();
    setInterval(()=>this.pump(),310);
    this.pump();
  }
  get current(){return this.sample||this.account}
  get stopHold(){
    if(!this.landing||this.landing.board!==this.api.board()||this.api.duel())return 0;
    return Math.max(0,this.landing.until-performance.now());
  }
  get waitingForDragon(){
    // Don't let a slow receipt briefly reopen the reel queue between 777
    // and the first guide. A disconnected hall must never lock the game.
    return this.landing?.board===0&&this.api.board()===0&&!this.api.duel()&&
      !this.sample&&this.connected&&performance.now()<this.landing.until+5500&&
      this.account.pending.includes('D');
  }
  get busy(){return this.animating||this.stopHold>0||this.waitingForDragon}
  get rushPaused(){
    // Keep the active receipt through the result hold. The displayed credit
    // is revealed before the panel closes, even in a two-stage draw.
    if(this.api.board()!==0)return false;
    if(this.active)return this.active.board===0&&!!this.active.duel===this.api.duel();
    return this.stopHold>0||this.waitingForDragon;
  }
  get held(){
    // Persist the winning receipt immediately. Let the player see the draw
    // finish before the tray counter reveals its value.
    const held=x=>x&&!x.duel?x.value:0;
    return this.awards.reduce((n,x)=>n+held(x),held(this.unrevealed));
  }
  revealed(a=this.current){
    // The award log and lifetime totals follow the same reveal as the tray.
    // The original receipt stays saved immediately, even during an upgrade.
    if(a!==this.current||(!this.unrevealed&&!this.awards.length))return a;
    const pending=new Set(this.awards);
    if(this.unrevealed)pending.add(this.unrevealed);
    const visible={...a,history:a.history.filter(x=>!pending.has(x)),
      earned:a.earned-this.held,matchPoints:a.matchPoints||0,chances:a.chances-pending.size};
    for(const item of pending){
      if(item.duel)visible.matchPoints-=item.value;
      if(item.kind==='JP')visible.jpWins--;
      if(item.kind==='EXJP')visible.exWins--;
    }
    return visible;
  }
  hiddenSolo(board){
    if(this.sample)return 0;
    const amount=x=>x&&x.board===board&&!x.duel?x.value:0;
    return this.awards.reduce((n,x)=>n+amount(x),amount(this.unrevealed));
  }
  practice(){
    this.endpoint='';this.label='Local';this.connected=false;
    this.detail='Local practice pool. These meters are shared between the machines on this device.';
    this.account.pool=readOffline();
    window.addEventListener('storage',e=>{
      if(!this.endpoint&&e.key===offlineKey){this.account.pool=readOffline();this.update()}
    });
  }
  test(on){
    this.cancelBanner();
    this.sample=on?{...newAccount(),pool:{...this.account.pool},progress:this.account.progress}:null;
    this.update();
  }
  debug(mode){
    if(!this.sample)return;
    const a=this.sample;
    const i=this.api.board(),r=chanceRates[i];
    // Feed the same prize resolver fixed ranks only in the isolated test hall.
    // Ranks below 777 are the numeric value of the zero-padded EXJP reels.
    const sequence=mode==='JP'?[0]:mode==='EXJP'?[r.jp,0]:mode==='ex'?[r.jp]:
      mode==='sum'&&i===0?[r.jp+r.upgrade,284]:[];
    if(i===0&&mode==='zeroJP')sequence.push(r.jp+r.upgrade,0);
    if(i===0&&mode==='near')sequence.push(r.jp+r.upgrade,776); // 776
    if(i===0&&mode==='nearEx')sequence.push(r.jp,r.ex,777); // 778
    if(i===0&&['number','seven','zero'].includes(mode)){
      sequence.push(r.jp,r.ex,{number:405,seven:7,zero:0}[mode]);
    }
    this.cancelBanner();
    const award=resolveChance(a.pool,this.api.board(),n=>sequence.length?sequence.shift():choose(n));
    this.credit(a,award);this.update();
  }
  enterRoom(jackpots){
    this.room=jackpots;this.shownPoints=0;this.nextRead=0;
    const a=this.account;
    a.roomKeys??=Array.from(a.pending.match(/!/g)||[],()=>null);
    a.roomRounds??=a.roomKeys.map(()=>null);
    a.roomKeys.push(jackpots.key);
    a.roomRounds.push(jackpots.roundKey);
    this.mark('!');
    this.api.persist();
  }
  leaveRoom(){
    if(this.active?.duel||this.awards.some(x=>x.duel))this.cancelBanner();
    this.room=null;this.nextRead=0;
  }
  meters(pool){return this.api.duel()&&this.room?this.room.meters:playPool(pool,this.api.duel())}
  acceptRoom(key,meters){
    if(this.room?.key===key&&validPool(meters)&&meters.version>=this.room.meters.version&&
       this.room.roundKey===meters.scores?.key){
      this.room.meters=meters;
      this.api.scores(meters);
    }
  }
  mark(input){
    if(!validStream(input))throw Error('Invalid game outcome');
    // Let a real qualifying spin sit under the pointer / on the payline.
    // Start the server request immediately, in parallel with this short hold.
    if(input==='D'||input==='K'){
      this.landing={board:input==='D'?0:2,until:performance.now()+LANDING_MS};
    }
    const s=this.current;
    if(this.sample||!this.endpoint){
      if(!this.sample)s.pool=readOffline();
      const result=settle(s.pool,s.progress,input);
      s.pool=result.pool;s.progress=result.progress;
      for(const award of result.awards)this.credit(s,award);
      if(!this.sample)try{localStorage.setItem(offlineKey,JSON.stringify(s.pool))}catch{}
    }else{
      s.pending+=input;
      if(s.pending.length>=5||/[DVKABC]/i.test(input))this.api.persist();
    }
    this.update();
  }
  credit(a,x,show=true){
    if(!validAward(x))return;
    a.chances++;
    if(x.duel)a.matchPoints=(a.matchPoints||0)+x.value;
    else a.earned+=x.value;
    if(x.kind==='JP')a.jpWins++;
    if(x.kind==='EXJP')a.exWins++;
    const receipt={...x,time:Date.now()};
    a.history.unshift(receipt);a.history.length=Math.min(a.history.length,20);
    if(!x.duel)this.api.grant(x.value,a===this.sample,x);
    if(show&&a===this.current){
      this.awards.push(receipt);
      if(this.awards.length>15)this.awards.splice(1,1);
      this.banner();
    }
  }
  cancelBanner(){
    clearTimeout(this.revealTimer);this.landing=null;
    this.show.cancel();this.awards=[];this.animating=false;this.active=null;this.unrevealed=null;
  }
  banner(){
    if(this.animating||!this.awards.length)return;
    this.animating=true;
    const a=this.awards.shift();this.unrevealed=this.active=a;
    const start=()=>this.show.start(a,!!this.sample,()=>{this.animating=false;this.active=null;this.banner()});
    const hold=a.board===this.landing?.board?this.stopHold:0;
    if(hold>0)this.revealTimer=setTimeout(start,hold);
    else start();
  }
  update(){
    const a=this.current,p=this.meters(a.pool),i=this.api.board();
    for(const [id,value] of [['jp',p.jp],['exjp',p.ex]]){
      const el=$(id),v=potText(value);
      if(el.textContent!==v){
        const [whole,frac]=v.split('.');
        const part=document.createElement('small');part.textContent='.'+frac;
        el.replaceChildren(document.createTextNode(whole),part);
        el.classList.toggle('compact',value>=100000);
        el.classList.remove('bump');void el.offsetWidth;el.classList.add('bump');
      }
    }
    $('poolLight').className=this.sample?'test':this.connected?'on':'';
    if($('dgJValue')){
      $('dgJValue').textContent=potText(p.jp);
      $('dgEValue').textContent=potText(p.ex);
      $('dgCharges').textContent='×'+a.chances;
      $('dgCharges').title='JP Chances earned';
    }
    $('poolMode').textContent=this.sample?'Test draw':this.connected?(this.api.duel()?'Match JP':'Solo JP'):this.endpoint?this.label:'Practice';
    $('pots').title=(this.sample?'Debug pool':this.api.duel()?'This room has its own jackpots. Rematches keep the totals.':this.detail)+' JP Chance · '+qualify[i]+' Click for rules.';
    $('pots').setAttribute('aria-label',(this.api.duel()?'Match JP ':'JP ')+potText(p.jp)+', EXJP '+potText(p.ex)+'. JP Chance. '+qualify[i]+' Jackpot rules.');
    $('tickets').textContent=goals[i];
  }
  applyReceipt(result){
    const a=this.account;
    const markers=(a.pending.slice(0,result.count).match(/!/g)||[]).length;
    a.roomKeys?.splice(0,markers);
    a.roomRounds?.splice(0,markers);
    if(result.roomKey)this.acceptRoom(result.roomKey,result.meters);
    a.pending=a.pending.slice(result.count);
    a.progress=result.progress;
    const currentRound=this.room&&result.roomKey===this.room.key&&result.roundKey===this.room.roundKey;
    for(const prize of result.awards)this.credit(a,prize,!!prize.duel?!!currentRound:!this.room);
    if(result.pool.version>=a.pool.version)a.pool=result.pool;
    this.update();
    if(a.pending.length)this.api.persist();
  }
  async pump(){
    const a=this.account,now=Date.now();
    if(this.running||!this.endpoint||this.nextCheck>now||this.nextRead>now||(document.hidden&&!this.room))return;
    this.running=true;
    try{
      if(this.api.duel()&&this.room){
        const key=this.room.key;
        const result=await this.api.rooms({op:'meters',roomKey:key});
        if(this.room?.key!==key)return;
        if(!validPool(result.meters))throw Error('Unavailable');
        this.acceptRoom(key,result.meters);
        this.connected=true;this.trouble=0;this.nextRead=Date.now()+(this.api.finishing()?550:2200);
        return;
      }
      const r=await fetch(this.endpoint,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        signal:AbortSignal.timeout(5500),redirect:'error'});
      const msg=await r.json();
      if(msg.v!==rulesVersion)throw Error('Version mismatch');
      if(!msg||!validPool(msg.pool))throw Error('Unavailable');
      const old=playPool(a.pool,this.api.duel()),next=playPool(msg.pool,this.api.duel());
      if(a.pool.version<=msg.pool.version)a.pool=msg.pool;
      if(!this.transport&&this.connected&&!this.sample&&old.version<next.version&&
        (old.jpWins<next.jpWins||old.exWins<next.exWins)&&!msg.awards?.some(x=>x.kind===next.previous)){
        this.api.notify('A player won '+next.previous+' · '+fmt(next.lastWin)+' balls');
      }
      this.connected=true;this.trouble=0;
      this.detail=this.transport?.detail||'All four machines share solo jackpots. Each match room has separate jackpots.';
      this.label='JP Chance';this.nextRead=Date.now()+3200;

    }catch(error){
      if(!this.endpoint)return;
      this.connected=false;this.trouble++;
      this.nextCheck=Date.now()+Math.min(22000,1000*2**Math.min(5,this.trouble));
      const mismatch=error?.message==='Version mismatch';
      this.detail=mismatch?'Update the game and jackpot server to the same version. Your last online save is kept.':
        'Waiting to reconnect to the live jackpot board.';
      this.label=mismatch?'Update needed':'Reconnecting';
    }finally{this.running=false;this.update()}
  }
  info(){
    const a=this.revealed(),i=this.api.board(),p=this.meters(a.pool);
    const rules=MACHINES.map((m,j)=>'<div class="'+(i===j?'active':'')+'" style="--tone:'+['#ffaf77','#ffb3dd','#87e3ff','#79eacb'][j]+'"><strong>'+m.name+' · '+reveal[j]+'</strong>'+qualify[j]+'</div>').join('');
    const history=a.history.slice(0,10).map(x=>'<li><span>'+new Date(x.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+' · '+MACHINES[x.board].name+(x.duel?' · Match · ':' · ')+(x.reels?(x.stage==='EXJP'?'999 → ':'')+x.reels+' · ':'')+x.stage+(x.kind==='JP'||x.kind==='EXJP'?' win':' Chance')+'</span><strong>'+(x.points?'+'+fmt(x.value)+' pts':x.value?'+'+fmt(x.value):'0 balls')+'</strong></li>').join('');
    const odds=chanceRates[i],name=MACHINES[i].name;
    const row=(message,rate)=>'<span>'+message+'</span><strong>'+rateText(rate)+'</strong>';
    this.api.modal('Progressive jackpots','JP & EXJP',
      '<div class="guideHero poolHero" style="--row:'+i*100/3+'%"><span>'+(this.sample?'Test pool':this.connected?(this.api.duel()?'Match pool':'Solo pool'):this.label)+'</span><b>JP '+potText(p.jp)+' &nbsp; EXJP '+potText(p.ex)+'</b></div>'+
      '<p>Each room copies solo JP and EXJP at first start and keeps its own totals for rematches. Each miss adds <strong>0.05 to JP</strong> and <strong>0.25 to EXJP</strong>. A jackpot pays the whole balls shown, rounded down. Only the winning pot resets.</p>'+
      '<div class="groupTitle">Earn a JP Chance</div><div class="jpGuide">'+rules+'</div>'+
      '<div class="groupTitle">'+name+' · JP Chance</div>'+
      (i===0?'<p>'+dragonGuide+' For example, 284 pays 2 + 8 + 4 = 14 balls.</p>':'')+
      '<div class="odds">'+row(i===0?'777 wins JP':'Win the JP pot',odds.jp)+
      row(i===0?'999 opens EXJP Chance':'Advance to EXJP Chance',odds.upgrade)+
      row(i===0?'Win the sum of the digits':'Win 3, 5 or 8 balls',odds.small)+'</div>'+
      '<div class="groupTitle">'+name+' · EXJP Chance</div>'+
      (i===0?'<p>'+dragonExGuide+' For example, 007 pays 7 balls and 000 pays none.</p>':'')+
      '<div class="odds">'+row(i===0?'777 wins EXJP':'Win the EXJP pot',odds.ex)+
      row(i===0?'Win the number shown':'Win 25, 40 or 60 balls',odds.medium)+'</div>'+
      (i===0?'<p class="fine">Three in four regular pairs match on the first two reels. Among ordinary bonuses, the first two match and the third differs on 20.37% of JP spins and 19.02% of EXJP spins. These draws favor 77, and JP also favors 99. All legal stops are possible. The win and upgrade rates stay fixed.</p>':'')+
      '<p class="fine">JP resets to 1,000.00 and EXJP to 5,000.00. For example, 1,002.95 pays 1,002 balls. Odds vary by machine because some earn more chances per shot. In a match every chance award adds points to your score. Solo draws pay balls into your tray.</p>'+
      '<p class="fine">'+(this.sample?'Debug changes use an isolated copy. No test results enter the shared pool.':this.detail)+(a.pending.length?' Pending game events: '+a.pending.length+'.':'')+'</p>'+
      '<div class="groupTitle">Your awards</div><p><strong>'+fmt(a.earned)+'</strong> balls · '+a.chances+' chances · '+a.jpWins+' JP · '+a.exWins+' EXJP</p>'+
      (history?'<ul class="history">'+history+'</ul>':'<p class="fine">Your next chance result will appear here.</p>')+
      (net.editable&&!this.api.duel()?'<button class="secondary" id="poolSettings">Jackpot connection</button>':''));
    if($('poolSettings'))$('poolSettings').onclick=this.api.connection;
  }
}


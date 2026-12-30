import { STEP,MACHINES,clamp,dragonSeconds } from './machines.mjs';
import { strategies, nextPower, interval, advice } from './strategy.mjs';
import { estimates, sampleSizes } from './estimates.mjs';
import { Simulation } from './sim.mjs';
import { loadArt,Renderer } from './renderer.mjs';
import { dialControl,tray } from './controls.mjs';
import { paintIcons,icon } from './icons.mjs';
import { AudioRig } from './audio.mjs';
import { matchTable,recordFinish } from './records.mjs';
import { Online } from './online.mjs';
import { clockText } from './race.mjs';
import { Pools } from './pools.mjs';
import { net,connectionScreen } from './connection.mjs';
import { qualify,reveal,SPIN_CAPACITY } from './progressive.mjs';

import {player} from './session.mjs';
if(!player.active)throw Error('Sign in to play.');
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-US');
const quantity=(n,unit,plural=unit+'s')=>fmt(n)+' '+(n===1?unit:plural);
const percent=new Intl.NumberFormat('en-US',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2});
const prefKey='tamaya.options.2.'+player.info.player;
const randomSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const native=window.chrome?.webview;
const validIndex=i=>Number.isInteger(i)&&i>=0&&i<MACHINES.length;
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
const STORE_VERSION=2;
function savedPrefs(){
  const p=read(prefKey)||{};
  return {mute:!!p.mute,quiet:p.quiet??matchMedia('(prefers-reduced-motion: reduce)').matches,
    effects:Number.isFinite(p.effects)?clamp(p.effects,0,100):72,
    music:Number.isFinite(p.music)?clamp(p.music,0,100):32,
    quality:p.quality!==false, name:typeof p.name==='string'?p.name.slice(0,16):''};
}
function storage(k,x){
  try{localStorage.setItem(k,JSON.stringify(x));return true}catch{return false}
}
function loadCabinets(){
  const current=player.initial;
  const c={wallet:1000,index:0,powers:strategies.map(p=>p.power),
    returns:MACHINES.map(()=>({shots:0,regular:0,chances:0})),cabinets:MACHINES.map((m,i)=>new Simulation(i,randomSeed(),event)),account:null};
  if(current?.version===STORE_VERSION){
    if(validIndex(current.index))c.index=current.index;
    if(Number.isSafeInteger(current.wallet)&&current.wallet>=0)c.wallet=current.wallet;
    c.account=current.account;
    for(let i=0;i<4;i++){
      const record=current.returns?.[i];
      if(record)for(const key of ['shots','regular','chances']){
        if(Number.isSafeInteger(record[key])&&record[key]>=0)c.returns[i][key]=record[key];
      }
      const v=current.powers?.[i];
      if(Number.isFinite(v))c.powers[i]=clamp(Math.round(v),0,100);
      try{if(current.cabinets?.[i])c.cabinets[i].restore(current.cabinets[i])}
      catch{c.cabinets[i]=new Simulation(i,randomSeed(),event)}
    }
  }
  return c;
}
const prefs=savedPrefs();
const account=loadCabinets();
let current=account.index, sim=account.cabinets[current],trial=null,trialWallet=1000;
let guided=false,guideTick=0;
let auto=false,manual=false,touched=false,tap=false,paused=false,speed=1;
let race=null,online=null,renderer=null,pools=null,dial=null,debug=null;
let initialised=false, dirty=false,admin=false;
let pendingResize=0,clock=0,accumulator=0,lastRender=0;
let toastTimer,modalClose=null,isFull=false;
let lastUi=['','',''],lastPerf=performance.now(), lastSave=0;
let reserveShown=-1;
const audio=new AudioRig(prefs);

function put(id,val){
  const el=$(id);if(el.textContent!==String(val))el.textContent=val;
}
function notify(s,duration=2300){
  clearTimeout(toastTimer);$('status').textContent=s;$('status').hidden=false;
  toastTimer=setTimeout(()=>$('status').hidden=true,duration);
}
function savePrefs(){storage(prefKey,prefs)}
function snapshot(){
  return {version:STORE_VERSION,wallet:account.wallet,index:account.index,
     cabinets:account.cabinets.map(s=>s.save()),powers:[...account.powers],
     returns:structuredClone(account.returns),account:structuredClone(pools.account)};
}
function persist(){
  if(!pools||!player.active)return;
  player.schedule();dirty=false;lastSave=performance.now();
}
function block(reason){
  initialised=false;cancelFire();online?.leave();pools?.cancelBanner();
  audio.focus(false);debug?.toggle(false);player.reconnect(reason);
}
async function signOut(){
  cancelFire();initialised=false;online?.leave();
  $('game').inert=true;$('sheet').inert=true;
  $('syncLabel').textContent='Saving…';
  if(!await player.end())return;
  try{
    await player.logout();
  }catch{player.reconnect('offline')}
}
function balance(){
  // The server receipt is already saved, but a pending prize cannot fund
  // a shot until the player sees it. Match shots come from their own tray.
  if(race)return race.balance;
  const wallet=trial?trialWallet:account.wallet;
  return Math.max(0,wallet-(pools?.held||0));
}
function addBalls(n,test=false){
  if(test)trialWallet+=n;else{account.wallet+=n;dirty=true}
}
function delta(n){
  if(n<1)return;
  const el=$('delta');
  el.textContent='+'+fmt(n);el.classList.remove('up');void el.offsetWidth;el.classList.add('up');
}
function event(kind,data){
  if(['drain','recover','catch','result','finalBall','finalSpin'].includes(kind)){
    const code=data.code||'M';
    pools.mark(race?code.toLowerCase():code);dirty=true;
    if(kind==='finalBall'||kind==='finalSpin')return;
  }
  if(kind==='payout'){
    if(!race)addBalls(data.value,!!trial);
    if(!race&&!trial)account.returns[current].regular+=data.value;
    debug?.record(data.tag+'  +'+fmt(data.value));
    if(data.displayValue===0)return;
    if(data.displayValue!==data.value)data={...data,value:data.displayValue};
    delta(data.value);
  }else if(kind==='result'&&data.code==='D')debug?.record('777 · JP Chance');
  else if(kind==='spin')debug?.record(sim.index===0?'Reel spin':'Wheel turned');
  else if(kind==='open')debug?.record('Wings opened');
  else if(kind==='recover')debug?.record('Ball returned to drain');
  renderer.event(kind,data);audio.event(kind,data);
}
function startTrial(fresh=false){
  if(!admin||!player.active||trial||race)return;
  persist();
  trialWallet=account.wallet;
  trial=new Simulation(current,randomSeed(),event);
  if(!fresh)trial.restore(sim.save());
  trial.trails=sim.trails;
  sim=trial;
  pools.test(true);$('trial').hidden=false;
  debug?.reset();renderer.prepare(sim.board);
  debug?.record('Isolated test started');
  refresh();
}
function finishTrial(show=true){
  if(!trial)return;
  const trails=sim.trails&&debug?.visible;
  speed=1;trial=null;sim=account.cabinets[account.index];current=account.index;
  sim.trails=trails;
  pools.test(false);$('trial').hidden=true;
  debug?.reset();renderer.prepare(sim.board);
  pause(false);setAuto(false);dial.draw(account.powers[current]);
  if(show)notify('Saved game restored');
  refresh();
}
function renderMachines(){
  for(const [i,m] of MACHINES.entries()){
    const btn=document.createElement('button');
    btn.className='machine';btn.title=m.hint+'  ('+(i+1)+')';
    btn.style.cssText='--row:'+i*100/3+'%;--tone:'+m.dark+';--x:'+['66%','88%','80%','82%'][i];
    btn.setAttribute('aria-pressed',i===current?'true':'false');
    btn.setAttribute('aria-keyshortcuts',String(i+1));
    btn.innerHTML='<span class="gem"></span><strong>'+m.name+'</strong><small>'+m.kind+'</small>';
    btn.addEventListener('click',()=>select(i));$('machines').append(btn);
  }
}
function boardAppearance(transition=true){
  const m=MACHINES[current];
  $('reserve').hidden=current!==0&&current!==2;
  $('reserve').classList.toggle('tide',current===2);reserveShown=-1;
  [...$('machines').children].forEach((e,i)=>e.setAttribute('aria-pressed',String(current===i)));
  document.documentElement.style.setProperty('--accent',m.glow);
  $('live').setAttribute('aria-label',m.name+' • '+m.kind+'. '+m.hint);
  $('centre').setAttribute('aria-label',m.name);
  renderer.prepare(sim.board);renderer.draw(sim,clock);
  if(transition&&!prefs.quiet){
    $('frame').classList.remove('change');void $('frame').offsetWidth;$('frame').classList.add('change');
  }
  debug?.reset();pools.update();lastUi=[];refresh();
}
function select(i){
  if(race||!validIndex(i)||i===current)return;
  if(trial)finishTrial(false);
  pause(false);clearHold();setAuto(false);
  const trails=sim.trails;
  sim=account.cabinets[i];sim.trails=trails;
  account.index=current=i;dial.draw(account.powers[current]);
  boardAppearance();persist();notify(MACHINES[i].goal,2450);
}
function button(id,name,label,title){
  const e=$(id);
  e.innerHTML=icon(name);e.setAttribute('aria-label',label);e.title=title||label;
}
function clearHold(){manual=touched=tap=false}
function setAuto(x,assisted=false,restore=true){
  const prior=guided;
  auto=!!x;guided=auto&&assisted&&!race;
  if(guided)guideTick=0;
  if(prior!==guided){
    $('auto').firstElementChild.textContent=guided?'Guided launch':'Auto-launch';
    $('auto').title=guided?'Stop guided launch (T)':'Auto-launch (A) · Guided launch (T) in solo play';
    if(!guided&&restore)dial.draw(account.powers[current]);
  }
  $('auto').setAttribute('aria-checked',String(auto));
}
function toggleGuide(){
  if(race||$('auto').disabled)return;
  if(guided){cancelFire();return}
  if(paused)pause(false);
  clearHold();setAuto(true,true);
  dial.draw(strategies[current].power);
  notify('Guided launch · '+MACHINES[current].name+' · T to stop');
  fire();
}
function cancelFire(){clearHold();setAuto(false)}
function pause(x=!paused){
  if(race)return;
  paused=x;clearHold();accumulator=0;
  if(x)audio.chance?.stop();
  $('pauseShade').hidden=!x||debug?.visible;
  button('pause',x?'play':'pause',x?'Resume':'Pause',x?'Resume (P)':'Pause (P)');
  debug?.refresh();refresh();
}
function updateMute(){
  button('mute',prefs.mute?'silent':'sound',prefs.mute?'Unmute':'Mute',prefs.mute?'Unmute (M)':'Mute (M)');
  audio.sync();savePrefs();
}
function toggleMute(){prefs.mute=!prefs.mute;if(!prefs.mute)audio.start();updateMute()}
function fullChanged(x){
  isFull=x;button('fullscreen',isFull?'smaller':'full',isFull?'Exit full screen':'Full screen',isFull?'Windowed (F11)':'Full screen (F11)');
}
async function fullscreen(){
  if(native){native.postMessage('fullscreen');return}
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{notify('Full screen is unavailable here')}
}
function modal(kicker,title,html,closed=null){
  clearHold();
  if(race)setAuto(false);
  modalClose=closed;put('kicker',kicker);put('sheetTitle',title);
  $('content').innerHTML=html;
  if(!modalOpen())$('sheet').showModal();
  document.querySelector('.paper').scrollTop=0;
}
function modalOpen(){return $('sheet').open}
function hide(){
  if(modalOpen())$('sheet').close();modalClose=null;
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
}
function dismiss(){
  const cb=modalClose;hide();cb?.();
}
function help(tab=0){
  const m=MACHINES[current];
  const keys=[['Launch balls','Hold Space'],['Auto-launch','A'],['Guided launch in solo play','T'],['Adjust power','←','→'],['Switch machines','1','2','3','4'],
    ['Pause or resume','P'],['Mute or unmute','M'],['How to play','H'],...(admin?[['Debug panel','F3']]:[]),['Full screen','F11'],['Back','Esc']];
  const tabs=['Play','Machine','Strategy','Controls'];
  let html='<div class="tabbar">'+tabs.map((v,i)=>'<button data-help="'+i+'" aria-pressed="'+(tab===i)+'">'+v+'</button>').join('')+'</div>';
  html+='<div class="guideHero" style="--row:'+current*100/3+'%"><span>'+m.kind+'</span><b>'+m.name+'</b></div>';
  if(tab===0){
    html+='<p><strong>Hold Space or Launch</strong> to send balls up the left rail. Tap for one shot. Turn on Auto-launch to keep firing.</p>'+
      '<p>Drag the dial or use <kbd>←</kbd> <kbd>→</kbd>. Less power sends balls down the left. More power reaches the right. Every shot costs one ball.</p>'+
      '<p><strong>'+m.goal+'.</strong> '+m.rules[0][1]+'</p>'+
      '<p><strong>JP Chance</strong> · '+qualify[current]+' Both draws use the '+reveal[current].toLowerCase()+'. Each miss adds 0.05 to JP and 0.25 to EXJP.</p>'+
      '<button class="secondary" id="showOdds">Jackpot rules and odds</button>'+
      '<p class="fine">Play for fun. All balls are virtual, with free refills when empty. No purchases, cash value or withdrawals.</p>';
  }else if(tab===1){
    html+='<div class="rules">'+m.rules.map(([t,v])=>'<p><strong>'+t+'</strong><span>'+v+'</span></p>').join('')+'</div>'+
      '<div class="notice"><strong>JP Chance</strong> · '+qualify[current]+' Both draws use the '+reveal[current].toLowerCase()+'.</div>'+
      '<p class="fine">Each machine keeps its own board, launch power, winnings and bonuses. Switch back to pick up where you left off.</p>';
  }else if(tab===2){
    const plan=strategies[current];
    html+='<div class="guideMetrics"><div>Initial power<strong>'+plan.power+'%</strong></div>'+
      '<div>Estimated return<strong>'+estimates[current]+'</strong></div></div>'+
      '<p>'+advice(current)+'</p>'+
      (race?'<div class="notice">Guided launch is available in solo play. In matches, regular prizes and JP and EXJP Chance awards all count toward your score.</div>':
      '<button class="'+(guided?'secondary':'action')+'" id="guidePlay"'+($('auto').disabled?' disabled':'')+'>'+(guided?'Stop':'Start')+' guided launch</button>'+
      '<p>Press <kbd>T</kbd> to start or stop. Turning the dial gives you control of the power and keeps Auto-launch on.</p>')+
      '<p class="fine">This estimate uses '+fmt(sampleSizes[current])+' simulated shots with standard effects and equal play on all four machines. Both jackpots are included. The long-run target is 98–100%. A single session can vary widely.</p>';
  }else html+='<div class="keys">'+keys.map(([x,...k])=>'<div>'+x+'<span>'+k.map(t=>'<kbd>'+t+'</kbd>').join('')+'</span></div>').join('')+'</div>'+
      '<p class="fine">Use the mouse wheel over the dial for fine adjustments, or hold + or −. Hold Shift with an arrow key for larger steps.</p>';
  modal('Tamaya Pachinko','How to play',html);
  if($('guidePlay'))$('guidePlay').onclick=()=>{dismiss();toggleGuide()};
  for(const b of document.querySelectorAll('[data-help]'))b.onclick=()=>help(Number(b.dataset.help));
  if($('showOdds'))$('showOdds').onclick=()=>pools.info();
}
function chooseConnection(){
  if(!race&&net.editable)connectionScreen({modal,save:persist,back:settings});
}
function settings(){
  if(dirty)persist();
  const range=(key,name)=>'<label class="range">'+name+'<output id="vol'+key+'">'+prefs[key]+'%</output><input id="input'+key+'" aria-label="'+name+'" type="range" min="0" max="100" value="'+prefs[key]+'"></label>';
  const toggle=(key,label,small)=>'<button class="settingRow" id="toggle'+key+'" role="switch" aria-checked="'+prefs[key]+'"><span>'+label+'<small>'+small+'</small></span><span class="switch"></span></button>';
  modal('Tamaya Pachinko','Settings',
    '<div class="playerLine"><span id="playerName"></span><b id="syncLabel">Saved online</b></div>'+
    '<div class="acctControls">'+
    (admin?'<button class="secondary" id="openAdmin">Admin panel</button>':'')+
    '<button class="lightAction" id="logOut">Sign out</button></div>'+
    '<div class="groupTitle">Audio</div>'+range('music','Music')+range('effects','Sound effects')+
    toggle('mute','Mute all audio','Shortcut M')+'<div class="line"></div>'+
    toggle('quality','High detail','Sharper hardware and artwork')+
    toggle('quiet','Reduced effects','Fewer glints, particles and transitions')+
    '<div class="line"></div>'+
    (net.editable&&!race?'<button class="secondary" id="chooseNet">Jackpot connection · '+({community:'Online hall',server:'My server',practice:'Practice'})[net.mode]+'</button>':'')+
    '<div class="buttonRow"><button id="stats" class="secondary">My records</button><button id="about" class="secondary">About</button></div>'+
    '<p class="fine">Your ball balance and records follow your account. Sound and display settings stay on this device.</p>');
  for(const k of ['music','effects']){
    $('input'+k).oninput=e=>{
      prefs[k]=Number(e.target.value);$('vol'+k).textContent=prefs[k]+'%';
      if(prefs.mute&&prefs[k]>0){prefs.mute=false;$('togglemute').setAttribute('aria-checked','false');updateMute()}
      audio.start();audio.sync();savePrefs();
    };
    $('input'+k).onchange=()=>audio.key();
  }
  for(const k of ['mute','quality','quiet']){
    $('toggle'+k).onclick=()=>{
      if(k==='mute')toggleMute();else prefs[k]=!prefs[k];
      $('toggle'+k).setAttribute('aria-checked',String(prefs[k]));
      applyPreferences();savePrefs();
    };
  }
  player.announce();
  $('logOut').onclick=signOut;
  if(admin)$('openAdmin').onclick=async()=>{
    const button=$('openAdmin');
    try{
      const {openAdmin}=await import('./admin.mjs');
      if(button.isConnected&&modalOpen()&&player.active)openAdmin({modal,settings,updated:target=>{
        if(target==='JP'||target==='EXJP'){pools.nextRead=0;pools.pump()}
        else player.schedule();
      }});
    }catch{button.textContent='Retry admin panel'}
  };
  $('playerName').textContent=player.info.player+' · '+(player.info.role==='admin'?'Admin':'User');
  $('stats').onclick=records;$('about').onclick=about;
  if($('chooseNet'))$('chooseNet').onclick=chooseConnection;
}
function soloReturn(i){
  const r=account.returns[i];
  const total=r.regular+Math.max(0,r.chances-pools.hiddenSolo(i));
  return {shots:r.shots,total,rate:r.shots?percent.format(total/r.shots):'—'};
}
function records(){recordPage(true)}
function recordPage(matches,back=null){
  const tabs='<div class="tabbar recordTabs"><button id="matchStats" aria-pressed="'+matches+'">Online matches</button>'+
    '<button id="soloStats" aria-pressed="'+!matches+'">Solo play</button></div>';
  modal('Account history','My records',tabs+(matches?matchTable(player.matchRecords):soloRecords())+
    '<button class="secondary" id="back">'+(back?'Back to online match':'Back to settings')+'</button>',back);
  $('matchStats').onclick=()=>recordPage(true,back);
  $('soloStats').onclick=()=>recordPage(false,back);
  $('back').onclick=back||settings;
}
function soloRecords(){
  const a=pools.revealed(pools.account);
  const html=account.cabinets.map((s,i)=>'<div class="guest"><span>'+MACHINES[i].name+'<br><small class="fine">'+quantity(s.shots,'shot')+' · '+quantity(s.hits,'catch','catches')+' · '+quantity(s.jackpots,'bonus','bonuses')+'</small></span><b>+'+fmt(s.prizes)+'</b></div>').join('');
  const returns=MACHINES.map((m,i)=>{
    const r=soloReturn(i);
    return '<div class="guest measured"><span>'+m.name+'<br><small class="fine">'+quantity(r.shots,'shot')+' · '+quantity(r.total,'ball')+' returned</small></span><b>'+r.rate+'</b></div>';
  }).join('');
  return '<div class="groupTitle">Solo return since 1.3</div>'+returns+
    '<p class="fine">Includes regular prizes and solo jackpot draws. Free refills, debug play and matches are excluded. Results can swing sharply after a jackpot.</p>'+
    '<div class="groupTitle">Lifetime machine totals</div>'+html+'<p>JP wins <strong>'+a.jpWins+'</strong> &nbsp; EXJP wins <strong>'+a.exWins+'</strong></p>'+
    '<p class="fine">Machine totals count regular payouts. JP and EXJP chance awards are tracked separately, with '+fmt(a.earned)+' balls earned and '+fmt(a.matchPoints||0)+' match points.</p>';
}
function about(){
  modal('Version 1.9.3','Tamaya Pachinko',
    '<p>Four original Japanese-style cabinets. All play is for virtual balls only.</p>'+
    '<p class="fine">Pachinko art by OpenAI imagegen. Original music, mechanical samples and victory cue by Sound. Metallic impacts respond to ball collisions.</p>'+
    '<p class="fine" id="serviceInfo"></p>'+
    '<p class="fine">Online matches use PeerJS and WebRTC. Players receive your display name and launch timing. Direct connections can reveal your network address. No camera, microphone or chat is used.</p>'+
    '<div class="buttonRow"><button id="back" class="secondary">Settings</button><button id="licenses" class="secondary">Licenses</button></div>');
  $('serviceInfo').textContent=pools.detail+' The hall saves your balance, game records and cabinet progress to your account.';
  $('back').onclick=settings;
  $('licenses').onclick=async()=>{
    modal('Tamaya Pachinko','Licenses','<div class="legal" id="licenseText"></div><button class="secondary" id="back">Back</button>');
    $('back').onclick=about;
    const e=$('licenseText');
    for(const id of ['peerjs','webview2','cinzel','barlow-condensed','dm-sans']){
      try{e.textContent+=id.toUpperCase()+'\n\n'+await (await fetch('vendor/'+id+'-LICENSE.txt')).text()+'\n\n'}catch{}
    }
  };
}
function applyPreferences(){
  document.body.classList.toggle('reduce',!!prefs.quiet);
  renderer.quiet=prefs.quiet;renderer.quality=prefs.quality?1:.62;
  renderer.resize();
  updateMute();
}
function rushPaused(){return current===0&&(race?race.rushPaused:pools.rushPaused)}
function refresh(){
  // A longer chance draw can cover the gate clock. Keep the active
  // window visible while live balls continue to pass through the pins.
  const timer=$('featureTimer');
  const locked=rushPaused();
  const show=sim.feature>0&&(!$('award').hidden||locked)&&$('status').hidden&&!paused;
  if(timer.hidden===show)timer.hidden=!show;
  if(show){
    timer.classList.toggle('rushPaused',locked);
    const dragon=(locked?'Rush paused':'Rush')+(sim.queue===SPIN_CAPACITY?' · START +2 & +5':' · START +2 & spin');
    put('featureLabel',[dragon,'Wings open · V +18','','Festival · Tulips +5'][current]);
    put('featureSeconds',(current===0?dragonSeconds(sim.feature):Math.ceil(sim.feature))+'s');
  }
  if(reserveShown!==sim.queue){
    reserveShown=sim.queue;
    $('reserveCount').textContent=sim.queue+' / '+SPIN_CAPACITY;
    $('reserve').setAttribute('aria-valuenow',String(sim.queue));
    $('reserve').setAttribute('aria-valuetext',sim.queue+' of '+SPIN_CAPACITY+' extra spins waiting');
    $('reserve').title=sim.queue===SPIN_CAPACITY?'Reserve full. An extra qualifying catch pays 5 more balls.':'Ten extra spins can wait here. The current spin is separate.';
    $('reserve').classList.toggle('full',sim.queue===SPIN_CAPACITY);
    [...$('reserveRail').children].forEach((el,i)=>el.classList.toggle('lit',i<sim.queue));
  }
  const count=balance();
  const values=[fmt(count),fmt(race?Math.min(race.score,sim.prizes+pools.shownPoints):sim.prizes),fmt(sim.jackpots)];
  ['credit','won','jackpots'].forEach((key,i)=>{if(values[i]!==lastUi[i])put(key,values[i])});
  lastUi=values;
  $('credit').classList.toggle('long',values[0].length>=6);
  $('credit').classList.toggle('wide',values[0].length>=8);
  const out=!race&&count<1&&!pools?.busy&&!sim.balls.length&&!sim.spin&&!sim.queue;
  $('empty').hidden=!out;
  if(out&&auto)setAuto(false);
  $('launch').classList.toggle('pressed',(manual||touched||auto)&&!paused&&(!race||race.playing)&&!modalOpen()&&count>0);
  $('launch').disabled=count<1||!!race?.settling;
  // A player must still be able to stop while waiting for a result.
  $('auto').disabled=(!auto&&count<1)||!!race?.settling;
  $('pauseShade').hidden=!paused||debug?.visible;
  if(race)matchDisplay();
}
function matchDisplay(){
  const r=race;
  const total=Math.min(r.duration,Math.ceil(r.seconds));
  const c=$('countdown'), diff=(r.start-r.lastTime)*.001;
  c.hidden=diff<=-.46;
  if(!c.hidden)c.textContent=diff>0?Math.min(3,Math.ceil(diff)):'GO!';
  put('clock',clockText(total));
  $('clock').classList.toggle('short',total<10);
  put('stageLabel',diff>0?'Get ready':r.localComplete?(online.reporting?'Saving records':'Verifying scores'):r.settling?'Counting final catches':r.balance===0?'Out of shots':'Highest score wins');
  for(const [i,p] of r.standings(pools.shownPoints).entries()){
    const row=$('seat'+p.id);
    if(row.style.order!==String(i))row.style.order=i;
    row.classList.toggle('departed',p.left);
    put('rank'+p.id,p.rank??'–');
    put('score'+p.id,p.left?'Left':fmt(p.score));
  }
  if(r.settling&&auto)setAuto(false);
}
function enterMatch(match,jackpots){
  if(trial)finishTrial(false);
  persist();cancelFire();pause(false);
  race=match;current=match.mine.index;sim=race.mine;
  pools.enterRoom(jackpots);
  speed=1;accumulator=0;dial.draw(account.powers[current]);
  $('soloMenu').hidden=true;$('matchboard').hidden=false;
  $('rivals').replaceChildren(...race.players.map(p=>{
    const row=document.createElement('div');
    row.className='rival'+(p.id===race.self?' local':'');row.id='seat'+p.id;
    const rank=document.createElement('i'),name=document.createElement('span'),score=document.createElement('b');
    rank.id='rank'+p.id;score.id='score'+p.id;
    name.textContent=p.name+(p.id===race.self?' (you)':'');
    row.title=name.textContent;row.append(rank,name,score);return row;
  }));
  const card=$('machines').children[current].cloneNode(true);
  card.tabIndex=-1;card.style.pointerEvents='none';card.setAttribute('aria-pressed','true');
  $('matchMachine').replaceChildren(card);put('matchGoal',MACHINES[current].goal);
  $('online').innerHTML=icon('stop')+'Leave match';
  $('pause').disabled=true;put('wonLabel','Score');document.querySelector('#tray h2').textContent='Shots left';
  $('status').hidden=true;debug?.toggle(false);renderer.showCollision=false;boardAppearance();
}
function exitMatch(){
  cancelFire();race=null;accumulator=0;pools.leaveRoom();
  current=account.index;sim=account.cabinets[current];dial.draw(account.powers[current]);pools.update();
  $('soloMenu').hidden=false;$('matchboard').hidden=true;$('countdown').hidden=true;
  $('online').innerHTML=icon('online')+'Online match';$('pause').disabled=false;
  put('wonLabel','Balls won');document.querySelector('#tray h2').textContent='Ball tray';
  debug?.toggle(false);boardAppearance();persist();
}
function fire(){
  if(!player.active||paused||modalOpen()||balance()<1||!sim.ready)return;
  if(guided){
    if(sim.tick<guideTick)return;
    const plan=strategies[current],aim=nextPower(sim,plan);
    if(aim===null)return;
    if(aim!==dial.value)dial.draw(aim);
    guideTick=sim.tick+interval(sim,plan);
  }
  if(sim.fire(dial.value)){
    if(trial)trialWallet--;else{account.wallet--;account.returns[current].shots++}
    dirty=true;tap=false;
  }
}
function arm(on){
  if(on){
    if(guided)setAuto(false);
    if(paused||modalOpen()||!initialised)return;
    if(race)race.tap();
    else {tap=true;fire()}
  }
}
function tick(){
  if(tap||manual||touched||auto)fire();
  if(sim.balls.length||sim.spin||sim.queue||sim.feature||sim.tulips.some(x=>x>0))dirty=true;
  sim.step(pools.busy,pools.rushPaused);
}
function frame(now){
  if(!player.active){if(player.expired)player.lock('offline');return}
  const duration=Math.max(0,(now-lastPerf)*.001);lastPerf=now;
  const dt=Math.min(.12,duration);
  if(race){
    online.step((auto||touched||manual)&&!modalOpen(),dial.value);
    clock+=dt;
  }else if(!paused&&!modalOpen()&&!document.hidden){
    accumulator+=dt*speed;
    let units=0;
    while(accumulator>=STEP&&units++<70){tick();accumulator-=STEP}
    clock+=dt*speed;
  }
  debug?.frame(now,duration);
  const moving=(sim.balls.length||sim.spin||sim.feature||renderer.fx.length||renderer.particles.length||sim.wind.some(w=>Math.abs(w.omega)>.05));
  const interval=moving?0:prefs.quiet?85:32;
  if(now-lastRender>=interval){
    renderer.draw(sim,clock);refresh();lastRender=now;
  }
  if(dirty&&now-lastSave>1350)persist();
  requestAnimationFrame(frame);
}
function keyboard(e){
  if(!initialised||!player.active||e.isComposing||e.ctrlKey||e.metaKey)return;
  if(e.code==='F11'||(e.altKey&&e.code==='Enter')){
    e.preventDefault();if(!e.repeat)fullscreen();return;
  }
  if(e.altKey||modalOpen())return;
  if(e.code==='Escape'){
    e.preventDefault();
    if(debug?.visible){debug?.toggle(false);refresh()}
    else if(isFull)fullscreen();
    else if(race)online.confirm();
    else pause();
    return;
  }
  if(e.target instanceof HTMLInputElement&&e.target.type==='range'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))return;
  const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.code];
  if(d){e.preventDefault();dial.add(d*(e.shiftKey?5:1));return}
  if(e.code==='Space'){
    if(e.target instanceof HTMLButtonElement&&e.target.matches(':focus-visible')&&e.target!==$('launch')&&e.target!==$('auto')&&e.target.parentElement?.id!=='machines')return;
    e.preventDefault();
    if(!e.repeat&&!paused){manual=true;arm(true)}
    return;
  }
  if(e.repeat)return;
  if(admin&&e.code==='F3'){e.preventDefault();debug?.toggle();refresh()}
  else if(e.code==='KeyA'&&!$('auto').disabled){setAuto(!auto);if(auto)arm(true)}
  else if(e.code==='KeyT'&&!race)toggleGuide();
  else if(e.code==='KeyH')help();
  else if(e.code==='KeyP')pause();
  else if(e.code==='KeyM')toggleMute();
  else if(/^Digit[1-4]$/.test(e.code))select(Number(e.code.slice(5))-1);
}
function bind(){
  document.addEventListener('pointerdown',e=>{audio.start();if(e.target.closest('button')&&e.target.closest('button')!==$('launch'))audio.key()},{capture:true});
  document.addEventListener('click',e=>{if(e.detail>0)e.target.closest('button')?.blur()},true);
  document.addEventListener('keydown',e=>{audio.start();keyboard(e)});
  document.addEventListener('keyup',e=>{if(e.code==='Space')manual=false});
  $('pause').onclick=()=>pause();$('resume').onclick=()=>pause(false);$('mute').onclick=toggleMute;
  $('fullscreen').onclick=fullscreen;$('settings').onclick=settings;
  $('online').onclick=()=>{
    if(race)online.confirm();
    else{if(trial)finishTrial(false);cancelFire();online.menu()}
  };
  $('help').onclick=()=>help();$('pots').onclick=()=>pools.info();
  $('sheet').addEventListener('cancel',e=>{e.preventDefault();dismiss()});
  $('dismiss').onclick=dismiss;
  $('sheet').addEventListener('click',e=>{if(e.target===$('sheet'))dismiss()});
  $('launch').addEventListener('pointerdown',e=>{
    if(e.button!==0||touched||paused||modalOpen())return;
    e.preventDefault();$('launch').setPointerCapture(e.pointerId);
    touched=true;arm(true);
  });
  for(const k of ['pointercancel','lostpointercapture','pointerup'])$('launch').addEventListener(k,()=>{touched=false});
  $('launch').onclick=e=>{if(!e.detail)arm(true)};
  $('auto').onclick=()=>{if(paused&&!race)pause(false);setAuto(!auto);if(auto)arm(true)};
  $('refill').onclick=()=>{if(!race&&!$('empty').hidden&&!pools.busy&&balance()===0){addBalls(1000,!!trial);refresh();persist()}};
  window.addEventListener('resize',()=>{clearTimeout(pendingResize);pendingResize=setTimeout(()=>renderer.resize(),105)});
  window.addEventListener('blur',()=>{cancelFire();persist();audio.focus(false)});
  window.addEventListener('focus',()=>audio.focus(true));
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){cancelFire();persist();audio.focus(false)}else{lastPerf=performance.now();audio.focus(true)}
  });

  document.addEventListener('fullscreenchange',()=>fullChanged(!!document.fullscreenElement));
  native?.addEventListener('message',e=>{
    if(e.data==='full'||e.data==='normal')fullChanged(e.data==='full');
    if(e.data==='save'&&player.active){cancelFire();initialised=false;player.end().finally(()=>native.postMessage('saved'))}
    if(admin&&player.active&&e.data==='debug'&&!modalOpen()){debug?.toggle();refresh()}
  });
}
async function installTools(){
  const tools=$('help').parentElement;
  if(player.info.role==='admin'){
    const response=await player.api({action:'admin',op:'access'});
    if(!response.diagnostics)throw Error('Admin access could not be verified. Sign in again.');
    $('sheet').insertAdjacentHTML('beforebegin',response.diagnostics);
    tools.insertAdjacentHTML('beforeend','<b></b><button id="debug" title="Open debug panel (F3)"><i data-icon="bug"></i>Debug<kbd>F3</kbd></button>');
    admin=true;
  }else{
    tools.insertAdjacentHTML('beforeend','<b></b><button id="myRecords"><i data-icon="trophy"></i>My records</button>');
    $('myRecords').onclick=records;
  }
}
async function boot(){
  await installTools();
  paintIcons();renderMachines();
  for(let i=0;i<SPIN_CAPACITY;i++)$('reserveRail').append(document.createElement('i'));
  const [art]=await Promise.all([loadArt(),document.fonts.load('800 110px Barlow'),
    document.fonts.load('600 24px Barlow'),document.fonts.load('700 50px Barlow'),document.fonts.load('700 18px "DM Sans"'),document.fonts.load('800 52px Cinzel')]);
  renderer=new Renderer($('playfield'),art);
  applyPreferences();
  tray();
  dial=dialControl(n=>{
    if(guided)setAuto(true,false,false);
    if(!race&&!trial){account.powers[current]=n;dirty=true}audio.tick();
  });
  dial.draw(account.powers[current]);
  pools=new Pools(account.account,{rooms:data=>player.rooms(data),
    scores:meters=>race?.acceptScores(meters),finishing:()=>!!race?.localComplete,grant:(n,test,award)=>{
    if(award.duel)return;
    if(!test)account.returns[award.board].chances+=n;
    addBalls(n,test);
  },persist,modal,notify,connection:chooseConnection,quiet:()=>prefs.quiet,board:()=>sim.index,art:()=>art,duel:()=>!!race,
    cue:(event,info)=>audio.chance?.trigger(event,info),endCues:()=>audio.chance?.stop(),
    celebrate:(a,big)=>{
      if(a.value===0){debug?.record(a.stage+' Chance · 000 · 0 balls');return}
      if(!!a.duel===!!race)delta(a.value);
      if(big)renderer.jackpot(a.kind==='EXJP');
      debug?.record(a.kind+'  +'+fmt(a.value));
    }});
  if(admin){
  const {DebugPanel}=await import('./debug.mjs');
  debug=new DebugPanel({returns:()=>soloReturn(current),sim:()=>sim,testing:()=>!!trial,online:()=>!!race,test:startTrial,restore:finishTrial,
    paused:()=>paused,pause,speed:()=>speed,setSpeed:n=>speed=n,give:n=>addBalls(n,true),notify,
    feature:face=>{
      if(!trial)return;
      if(sim.index===1)pools.mark('O');
      else if(sim.index===3){
        for(let i=0;i<3;i++)if(!(sim.colors&(1<<i)))pools.mark('ABC'[i]);
      }else if(!sim.spin)pools.mark(sim.index===0?'R':'W');
      sim.forceFeature(face);
    },
    holdSpins:()=>pools.busy,rushPaused,
    reserve:fill=>{
      if(!trial||![0,2].includes(sim.index))return;
      if(fill&&sim.queue===SPIN_CAPACITY)return;
      const code=sim.index===0?'R':'W';
      for(let i=0;i<=SPIN_CAPACITY;i++){
        if(sim.queue<SPIN_CAPACITY)pools.mark(code);
        sim.requestSpin(500,615,0,pools.busy);
        if(!fill||sim.queue===SPIN_CAPACITY)break;
      }
      refresh();
    },
    single:()=>{sim.step(pools.busy,pools.rushPaused);clock+=STEP;renderer.draw(sim,clock);refresh()}},renderer);
  for(const [id,mode] of [['dgChance','jp'],['dgExChance','ex'],['dgJP','JP'],['dgEXJP','EXJP'],['dgSum','sum'],['dgNumber','number'],['dgSeven','seven'],['dgZero','zero'],['dgZeroJP','zeroJP'],['dgNear','near'],['dgNearEx','nearEx']]){
    $(id).onclick=()=>{if(!race){startTrial();pools.debug(mode)}};
  }
  $('dgMiss').onclick=e=>{
    if(race)return;
    startTrial();const n=e.shiftKey?20:1;
    pools.mark('M'.repeat(n));debug?.record(n===1?'Test miss · +0.05 / +0.25':'20 misses · +1 / +5');
  };
  $('dgHit').onclick=()=>{
    if(race)return;
    startTrial();pools.mark(['RD','OV','WK','ABC'][sim.index]);
    debug?.record(['Test 777','Test V catch','Test JP slice','Test three colors'][sim.index]);
  };
  $('trial').onclick=()=>finishTrial();
  }
  online=new Online({rooms:data=>player.rooms(data),scoreTag:player.scoreTag,
    records:back=>recordPage(true,back),
    record:(i,score,win)=>recordFinish(player.matchRecords,i,score,win),
    flush:()=>{pools.nextRead=0;persist()},revealing:()=>pools.animating,prefs,savePrefs,index:()=>current,dragonBonus:()=>pools.rushPaused,modal,hide,enter:enterMatch,exit:exitMatch,event});
  addEventListener('pagehide',()=>online.leave());
  boardAppearance(false);bind();initialised=true;refresh();
  player.bind(snapshot,result=>{
    if(result.adjustment){
      account.wallet=Math.max(0,account.wallet+result.adjustment);
      notify('Balance adjusted by admin · '+(result.adjustment>0?'+':'')+fmt(result.adjustment)+' balls',4000);
    }
    pools.applyReceipt(result);refresh();
  },block);
  const hall=document.querySelector('.hallLink');
  if(hall)hall.onclick=async e=>{
    e.preventDefault();cancelFire();
    if(await player.end())location.assign('/hall');
  };
  document.body.classList.add('loaded');
  lastPerf=performance.now();requestAnimationFrame(frame);
  native?.postMessage('ready');
}
boot().catch(err=>{
  console.error(err);$('bootMsg').textContent='Could not load the game. '+err.message;
  native?.postMessage('boot-error');
});


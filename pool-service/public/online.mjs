import {MACHINES} from './machines.mjs';
import {icon} from './icons.mjs';
import {MATCH_PROTOCOL,prefix,cleanName,MatchRoom} from './match-room.mjs';
import {DEFAULT_RULES,MAX_PLAYERS,validRules,clockText,LIMITS} from './race.mjs';

const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $=id=>document.getElementById(id);
const rnd=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const roomCode=()=>Array.from({length:8},()=>chars[rnd()%32]).join('');
const printable=x=>x.slice(0,4)+'-'+x.slice(4);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const netFailure='The room service could not be reached. Check your connection or try again later.';
const messages={
  'peer-unavailable':'No room answered that code. Check the code and make sure everyone uses version 1.9.0.',
  'unavailable-id':'That room code is already taken. Please create another room.',
  'browser-incompatible':'This browser could not start a match. Open the game in a current browser that supports WebRTC.',
  'webrtc':'The peer connection failed. One of the networks may block WebRTC.',
  'network':netFailure,'server-error':netFailure,'socket-error':netFailure,'socket-closed':netFailure
};
const warning='<p class="problem" id="formError" role="alert" hidden></p>';
function summary(i){
  const m=MACHINES[i];
  return '<div class="guideHero" style="--row:'+(i*100/3)+'%"><span>'+m.kind+'</span><b>'+m.name+'</b></div>';
}
function controls(r){
  const field=(id,label,unit,n,min,max)=>'<label>'+label+'<span><input type="number" id="'+id+'" min="'+min+'" max="'+max+'" step="1" inputmode="numeric" required value="'+n+'"><small>'+unit+'</small></span></label>';
  return '<div class="matchFields">'+field('traySize','Starting tray','balls',r.tray,LIMITS.minTray,LIMITS.maxTray)+
    field('matchTime','Match length','seconds',r.seconds,LIMITS.minSeconds,LIMITS.maxSeconds)+'</div>';
}
function readRules(){
  const rules={tray:$('traySize').valueAsNumber,seconds:$('matchTime').valueAsNumber};
  if(validRules(rules))return rules;
  $('formError').textContent='Use whole numbers from 1 to 9,999 balls and 10 to 1,800 seconds.';
  $('formError').hidden=false;
  (!$('traySize').checkValidity()?$('traySize'):$('matchTime')).focus();
}
const ruleLine=rules=>'<span>'+rules.tray.toLocaleString('en-US')+(rules.tray===1?' ball':' balls')+' each</span><span>'+clockText(rules.seconds)+'</span>';
const note='<p class="fine">Share your code only with people you trust. WebRTC shares display names and launch inputs. Direct connections can reveal your network address.</p>';

export class Online extends MatchRoom{
  menu(){
    this.leave();this.mode='menu';
    const p=this.api.prefs;
    this.api.modal('2–'+MAX_PLAYERS+' players','Online match',
      '<div class="matchMenu">'+summary(this.api.index())+
      '<p>Win the most balls to take first place. Match shots are free. JP and EXJP awards go to your solo tray.</p>'+
      '<label class="nameForm">Display name<input id="nickname" type="text" value="'+esc(p.name)+'" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Player"></label>'+
      '<div class="roomTabs tabbar"><button id="newMatch" aria-pressed="true">Create</button><button id="findMatch" aria-pressed="false">Join with code</button></div>'+
      '<div class="roomAction" id="hostFields">'+controls(this.rules||DEFAULT_RULES)+
      '<button id="makeRoom" class="action">'+icon('online')+'Create room</button></div>'+
      '<div class="roomAction" id="guestFields" hidden><label class="nameForm">Room code<input id="code" type="text" autocapitalize="characters" autocomplete="off" placeholder="XXXX-XXXX" maxlength="12" spellcheck="false"></label>'+
      '<button id="joinRoom" class="action">Join room</button></div>'+warning+note+'</div>',()=>this.leave());
    const tab=joining=>{
      $('newMatch').setAttribute('aria-pressed',String(!joining));$('findMatch').setAttribute('aria-pressed',String(joining));
      $('formError').hidden=true;$('hostFields').hidden=joining;$('guestFields').hidden=!joining;
      if(joining)$('code').focus();
    };
    $('newMatch').onclick=()=>tab(false);$('findMatch').onclick=()=>tab(true);
    $('makeRoom').onclick=()=>this.connect('host');
    $('joinRoom').onclick=()=>this.connect('guest');
    $('code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.connect('guest')}};
  }
  connect(role){
    if(this.mode!=='menu')return;
    const host=role==='host',rules=host?readRules():DEFAULT_RULES;
    if(!rules)return;
    const code=host?roomCode():$('code').value.toUpperCase().replace(/[\s-]/g,'');
    if(code.length!==8||Array.from(code).some(k=>!chars.includes(k))){
      $('formError').textContent='Enter the eight characters shown in the owner’s room.';$('formError').hidden=false;$('code').focus();return;
    }
    const name=cleanName($('nickname').value);
    this.api.prefs.name=name;this.api.savePrefs();
    this.setup(role,name||(host?'Host':'Guest'),this.api.index(),rules);
    this.code=code;
    this.api.modal('Online match',host?'Creating room':'Joining room',
      '<p class="waitRow">Connecting to the room service…</p><button id="abort" class="secondary">Cancel</button>',()=>this.leave());
    $('abort').onclick=()=>this.menu();
    if(!window.Peer){this.fail(messages['browser-incompatible']);return}
    const g=++this.generation;
    let peer;
    try{
      const id=prefix+(host?code:'player-'+roomCode()+roomCode());
      peer=new window.Peer(id,{secure:true,host:'0.peerjs.com',port:443,path:'/',debug:0});
    }catch{this.fail(netFailure);return}
    this.peer=peer;
    this.timeout=setTimeout(()=>{if(g===this.generation)this.fail(netFailure)},21000);
    const current=()=>g===this.generation;
    peer.on('open',()=>{
      if(!current()||this.mode!=='connecting')return;
      this.opened();
      if(!host){
        const status=document.querySelector('#content .waitRow');
        if(status)status.textContent='Looking for '+printable(code)+'…';
        try{this.attach(peer.connect(prefix+code,{reliable:true,serialization:'json',metadata:{game:'tamaya',version:MATCH_PROTOCOL}}))}
        catch{this.fail(messages.webrtc)}
      }
    });
    peer.on('connection',c=>{
      if(!current()||!host){c.close();return}
      this.attach(c);
    });
    peer.on('call',c=>c.close());
    peer.on('error',err=>{
      if(!current()||[...this.links.values()].some(link=>link.joined))return;
      this.fail(messages[err.type]||'The room could not connect. Please try a new room.');
    });
    peer.on('disconnected',()=>{
      if(!current())return;
      if(!this.links.size){this.fail(netFailure);return}
      if(host)try{peer.reconnect()}catch{}
    });
  }
  render(){
    if(this.editing)return;
    if(this.mode==='lobby')this.lobby();
    if(this.mode==='results')this.results();
  }
  edit(){
    if(!this.host||this.mode!=='lobby')return;
    this.editing=true;
    this.api.modal('Room owner','Match settings',summary(this.index)+controls(this.rules)+warning+
      '<p class="fine">Everyone starts with the same tray. Saving asks all guests to ready up again.</p>'+
      '<div class="buttonRow"><button id="undoEdit" class="secondary">Cancel</button><button id="saveRules" class="action">Save settings</button></div>',
      ()=>{this.editing=false;this.render()});
    $('undoEdit').onclick=()=>{this.editing=false;this.render()};
    $('saveRules').onclick=()=>{
      const rules=readRules();if(!rules)return;
      this.editing=false;this.changeRules(rules);
    };
  }
  lobby(){
    const waiting=this.members.length===1;
    const rows=this.members.map(p=>'<li><span class="seatNumber">'+(p.id+1)+'</span><bdi>'+esc(p.name)+(p.id===this.id?' (you)':'')+'</bdi>'+
      '<small class="'+(p.ready?'ok':'')+'">'+(p.id===0?'Owner':p.ready?'Ready':'Waiting')+'</small>'+
      (this.host&&p.id!==0?'<button class="removeSeat" data-seat="'+p.id+'" aria-label="Remove '+esc(p.name)+'" title="Remove player">'+icon('close')+'</button>':'')+'</li>').join('');
    this.api.modal('Online match · '+this.members.length+' / '+MAX_PLAYERS+' players','Match lobby',
      '<div class="matchMenu">'+summary(this.index)+
      '<div class="roomRules">'+ruleLine(this.rules)+(this.host?'<button id="editRules" class="textAction">Edit settings</button>':'')+'</div>'+
      '<div class="invite"><span class="code" id="roomCode">'+printable(this.code)+'</span><button id="copyCode" class="smButton">'+icon('copy')+'Copy</button></div>'+
      '<ol class="seatList">'+rows+'</ol>'+
      (waiting?'<p class="waitRow">Share the code with up to seven friends. Choose Online match → Join with code.</p>':
      '<p class="fine">'+(this.host?'Start when every guest is ready. Players cannot join mid-match.':
        this.synced?'Ready up to accept the owner’s settings. Connection · '+this.ping+' ms':'Synchronizing clocks…')+'</p>')+
      '<div class="buttonRow"><button class="secondary" id="leaveRoom">Leave room</button>'+
      '<button class="action" id="readyNow" '+(!this.synced||this.host&&!this.canStart?'disabled':'')+'>'+
      (this.host?'Start match':this.me.ready?'Cancel ready':'Ready')+'</button></div></div>',()=>this.leave());
    $('copyCode').onclick=async()=>{
      const el=$('copyCode');
      try{await navigator.clipboard.writeText(printable(this.code));el.innerHTML=icon('check')+'Copied'}
      catch{
        if(!el.isConnected)return;
        const range=document.createRange();range.selectNodeContents($('roomCode'));
        const selection=getSelection();selection.removeAllRanges();selection.addRange(range);el.textContent='Ctrl+C';
      }
    };
    if(this.host){
      $('editRules').onclick=()=>this.edit();
      for(const btn of document.querySelectorAll('[data-seat]'))btn.onclick=()=>{
        const link=this.links.get(Number(btn.dataset.seat));if(!link)return;
        this.lost(link,'Removed by owner');
      };
    }
    $('leaveRoom').onclick=()=>{this.api.hide();this.leave()};
    $('readyNow').onclick=()=>this.readyClick();
  }
  results(){
    const top=this.final.filter(p=>p.rank===1);
    const title=top.length>1?'Tied for first':top[0].id===this.id?'You won!':top[0].name+' wins';
    const rows=this.final.map(p=>{
      const member=this.members.find(x=>x.id===p.id);
      const status=!member?'Left':member.id===0?'Owner':member.ready?'Ready':'';
      return '<li class="'+(p.rank===1?'leader':'')+'"><span class="seatNumber">'+(p.rank||'–')+'</span><span><bdi>'+esc(p.name)+(p.id===this.id?' (you)':'')+'</bdi>'+
        '<small>'+p.shots+(p.shots===1?' shot':' shots')+' · '+p.bonuses+(p.bonuses===1?' bonus':' bonuses')+(member?' · '+member.wins+(member.wins===1?' win':' wins'):'')+'</small></span>'+
        '<small class="ok">'+status+'</small><b>'+(p.left?'—':p.score.toLocaleString('en-US'))+'</b></li>';
    }).join('');
    this.api.modal('Verified match · Round '+this.round,title,
      '<div class="matchMenu"><div class="roomRules"><b>'+MACHINES[this.index].name+'</b>'+ruleLine(this.rules)+'</div>'+
      '<ol class="seatList finalScores">'+rows+'</ol>'+
      '<p class="fine">Scores include all catches and reserved spins. Jackpot awards go to the solo tray.</p>'+
      '<div class="buttonRow"><button class="secondary" id="done">Leave room</button><button class="action" id="again" '+(this.host&&!this.canStart?'disabled':'')+'>'+
      (this.host?'Start rematch':this.me.ready?'Cancel ready':'Rematch')+'</button></div>'+
      (this.host?'<button id="reopen" class="textAction">Back to lobby · Edit settings or invite players</button>':'')+'</div>',()=>this.leave());
    $('done').onclick=()=>{this.api.hide();this.leave()};
    $('again').onclick=()=>this.readyClick();
    if(this.host)$('reopen').onclick=()=>this.backToLobby();
  }
  confirm(){
    if(this.mode!=='race')return;
    this.api.modal('Online match','Leave the match?',
      '<p>The clock is running. '+(this.host?'Leaving closes the room for everyone.':'Leaving gives up your place in the standings.')+'</p><div class="buttonRow"><button class="secondary" id="quit">Leave match</button><button class="action" id="stay">Keep playing</button></div>',()=>{});
    $('stay').onclick=()=>this.api.hide();
    $('quit').onclick=()=>{this.api.hide();this.leave()};
  }
  fail(why){
    const finished=this.mode==='results'?this.final:null;
    this.leave();
    const recap=finished?'<ol class="seatList">'+finished.map(p=>'<li><bdi>'+esc(p.name)+'</bdi><b>'+(p.left?'Left':p.score)+'</b></li>').join('')+'</ol>':'';
    this.api.modal('Online match','Room closed',recap+'<p class="problem">'+esc(why)+'</p><p class="fine">Your solo game was preserved.</p><div class="buttonRow"><button id="soloBack" class="secondary">Play solo</button><button id="retryNet" class="action">New connection</button></div>',()=>{});
    $('soloBack').onclick=()=>this.api.hide();
    $('retryNet').onclick=()=>this.menu();
  }
}

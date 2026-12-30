import {RoomPublisher,roomAddress} from './room-directory.mjs';
import {validPool} from './progressive.mjs';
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
  'peer-unavailable':'This room is unavailable. Refresh the list or check the code. Everyone needs version 1.9.3.',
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
const note='<p class="fine">Players see display names and launch inputs. A direct connection can reveal your network address. Choose private for friends only.</p>';

function privacy(privateRoom){
  return '<label class="matchPrivacy"><input type="checkbox" id="privateRoom" '+(privateRoom?'checked':'')+'>'+
    '<span><b>Private room</b><small id="privacyHelp"></small></span></label>';
}
function showPrivacy(edit=false){
  const change=()=>{
    $('privacyHelp').textContent=$('privateRoom').checked?
      'Hidden from the list. New guests need your code.'+(edit?' Joined players stay.':''):
      'Public. Signed-in players can see your display name and join without a code.';
  };
  $('privateRoom').onchange=change;change();
}
export class Online extends MatchRoom{
  constructor(api){
    super(api);
    this.publisher=new RoomPublisher(api.rooms,status=>{
      if($('listingState'))$('listingState').textContent=status;
    });
    this.listVersion=0;
  }
  leave(){
    this.stopBrowse();
    this.publisher.update(null);
    super.leave();
  }
  async readyClick(){
    if(!this.host)return super.readyClick();
    if(!this.canStart||this.preparing||this.editing)return;
    const generation=this.generation,revision=this.revision;
    const key=this.jackpots?.key||crypto.randomUUID().replaceAll('-','');
    const roundKey=crypto.randomUUID().replaceAll('-','');
    const roster=this.members.map(({id,tag})=>({id,tag}));
    this.preparing=true;
    const btn=$('readyNow')||$('again');
    if(btn){btn.disabled=true;btn.textContent='Preparing jackpots…'}
    try{
      const result=await this.api.rooms({op:'begin',roomKey:key,roundKey,roster,cabinet:this.index});
      if(this.generation!==generation)return;
      this.preparing=false;
      if(!this.canStart||this.revision!==revision||this.editing||this.members.length!==roster.length||
        this.members.some((p,i)=>p.tag!==roster[i].tag)){this.render();return}
      if(!validPool(result.meters)||result.meters.scores?.key!==roundKey)throw Error();
      this.jackpots={key,roundKey,meters:result.meters};
      super.readyClick();
    }catch{
      if(this.generation!==generation)return;
      this.preparing=false;this.render();
      const retry=$('readyNow')||$('again');
      if(retry)retry.textContent='Retry start';
    }
  }
  begin(number,start){
    this.publisher.update(null);
    super.begin(number,start);
  }
  stopBrowse(){
    clearTimeout(this.browseTimer);
    this.listVersion++;
  }
  menu(){
    this.leave();this.mode='menu';
    const p=this.api.prefs;
    this.api.modal('2–'+MAX_PLAYERS+' players','Online match',
      '<div class="matchMenu">'+
      '<label class="nameForm">Display name<input id="nickname" type="text" value="'+esc(p.name)+'" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Player"></label>'+
      '<div class="roomTabs tabbar"><button id="browseMatch">Public rooms</button><button id="newMatch">Create</button><button id="findMatch">Join with code</button></div>'+
      '<div class="roomAction" id="publicFields"><div class="listTools"><span id="listStatus" role="status">Finding rooms…</span><button id="refreshRooms" class="textAction">Refresh</button></div>'+
      '<div id="roomList" aria-label="Open public rooms"></div></div>'+
      '<div class="roomAction" id="hostFields" hidden>'+summary(this.api.index())+controls(this.rules||DEFAULT_RULES)+privacy(this.host&&this.privateRoom)+
      '<button id="makeRoom" class="action">'+icon('online')+'Create room</button></div>'+
      '<div class="roomAction" id="guestFields" hidden><label class="nameForm">Room code<input id="code" type="text" autocapitalize="characters" autocomplete="off" placeholder="XXXX-XXXX" maxlength="12" spellcheck="false"></label>'+
      '<button id="joinRoom" class="action">Join room</button></div>'+warning+
      '<button id="netRecords" class="textAction">'+icon('trophy')+'My match records</button>'+
      '<p class="fine">Free shots. Each room starts with a copy of the solo jackpots. Rematches keep the room totals. JP Chance and EXJP Chance awards add to your match score.</p>'+note+'</div>',()=>this.leave());
    const tabs=['browseMatch','newMatch','findMatch'],fields=['publicFields','hostFields','guestFields'];
    const tab=i=>{
      this.stopBrowse();
      tabs.forEach((id,j)=>{$(id).setAttribute('aria-pressed',String(i===j));$(fields[j]).hidden=i!==j});
      $('formError').hidden=true;
      if(i===0)this.browse();
      if(i===2)$('code').focus();
    };
    tabs.forEach((id,i)=>$(id).onclick=()=>tab(i));
    $('netRecords').onclick=()=>{this.stopBrowse();this.api.records(()=>this.menu())};
    $('refreshRooms').onclick=()=>this.browse();
    $('makeRoom').onclick=()=>this.connect('host');
    $('joinRoom').onclick=()=>this.connect('guest');
    $('code').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();this.connect('guest')}};
    this.listMarkup=null;showPrivacy();tab(0);
  }
  async browse(){
    this.stopBrowse();
    const version=this.listVersion;
    const list=$('roomList'),status=$('listStatus'),refresh=$('refreshRooms');
    refresh.disabled=true;
    if(!list.childElementCount)status.textContent='Finding rooms…';
    try{
      const {rooms}=await this.api.rooms({op:'list'});
      if(version!==this.listVersion)return;
      if(!Array.isArray(rooms))throw Error();
      const available=rooms.filter(r=>r&&/^[a-f0-9]{64}$/.test(r.address)&&Number.isInteger(r.cabinet)&&
        MACHINES[r.cabinet]&&validRules(r)&&Number.isInteger(r.seats)&&r.seats>0&&r.seats<MAX_PLAYERS);
      status.textContent=available.length===1?'1 open room':available.length+' open rooms';
      const content=available.map((r,i)=>
        '<div class="openRoom"><div class="roomCover" style="--row:'+(r.cabinet*100/3)+'%"></div>'+
        '<div class="openInfo"><b>'+MACHINES[r.cabinet].name+'</b><span><bdi>'+esc(r.nickname)+'</bdi> · '+r.seats+'/'+MAX_PLAYERS+' players</span>'+
        '<span>'+r.tray.toLocaleString('en-US')+(r.tray===1?' ball':' balls')+' · '+clockText(r.seconds)+'</span></div>'+
        '<button class="action" data-join="'+i+'" aria-label="Join '+esc(r.nickname)+' on '+MACHINES[r.cabinet].name+'">Join</button></div>'
      ).join('')||'<div class="emptyRooms">'+icon('online')+'<b>No public rooms yet</b><span>Start a room or join a friend with a code.</span><button class="secondary" id="firstHost">Create a room</button></div>';
      if(this.listMarkup!==content){
        this.listMarkup=content;
        list.innerHTML=content;
        if($('firstHost'))$('firstHost').onclick=()=>$('newMatch').click();
        for(const button of list.querySelectorAll('[data-join]')){
          const room=available[Number(button.dataset.join)];
          button.onclick=()=>this.connect('guest',room.address);
        }
      }
    }catch{
      if(version!==this.listVersion)return;
      status.textContent='Room list unavailable. Try refreshing.';
      list.replaceChildren();this.listMarkup=null;
    }finally{
      if(version===this.listVersion){
        refresh.disabled=false;
        this.browseTimer=setTimeout(()=>this.browse(),7000);
      }
    }
  }
  async connect(role,listedAddress=null){
    if(this.mode!=='menu')return;
    const host=role==='host',rules=host?readRules():DEFAULT_RULES;
    if(!rules)return;
    const code=host?roomCode():listedAddress?null:$('code').value.toUpperCase().replace(/[\s-]/g,'');
    if(!listedAddress&&(code.length!==8||Array.from(code).some(k=>!chars.includes(k)))){
      $('formError').textContent='Enter the eight characters shown in the owner’s room.';$('formError').hidden=false;$('code').focus();return;
    }
    const name=cleanName($('nickname').value);
    this.api.prefs.name=name;this.api.savePrefs();
    this.stopBrowse();
    this.setup(role,name||(host?'Host':'Guest'),this.api.index(),rules,host&&$('privateRoom').checked);
    this.code=code;
    this.api.modal('Online match',host?'Creating room':'Joining room',
      '<p class="waitRow">Connecting to the room service…</p><button id="abort" class="secondary">Cancel</button>',()=>this.leave());
    $('abort').onclick=()=>this.menu();
    if(!window.Peer){this.fail(messages['browser-incompatible']);return}
    const g=++this.generation;
    let peer;
    try{
      this.address=listedAddress||await roomAddress(code);
      if(g!==this.generation)return;
      const id=prefix+(host?this.address:'player-'+roomCode()+roomCode());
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
        if(status)status.textContent=code?'Looking for '+printable(code)+'…':'Joining public room…';
        try{this.attach(peer.connect(prefix+this.address,{reliable:true,serialization:'json',metadata:{game:'tamaya',version:MATCH_PROTOCOL}}))}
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
    if(this.host){
      const listed=this.mode==='lobby'&&!this.privateRoom&&this.members.length<MAX_PLAYERS;
      this.publisher.update(listed?{public:true,address:this.address,nickname:this.name,cabinet:this.index,
        seats:this.members.length,tray:this.rules.tray,seconds:this.rules.seconds}:null);
    }
    if(this.editing)return;
    if(this.mode==='lobby')this.lobby();
    if(this.mode==='results')this.results();
  }
  edit(){
    if(!this.host||this.mode!=='lobby')return;
    this.editing=true;
    this.api.modal('Room owner','Match settings',summary(this.index)+controls(this.rules)+privacy(this.privateRoom)+warning+
      '<p class="fine">Everyone starts with the same tray. Saving asks all guests to ready up again.</p>'+
      '<div class="buttonRow"><button id="undoEdit" class="secondary">Cancel</button><button id="saveRules" class="action">Save settings</button></div>',
      ()=>{this.editing=false;this.render()});
    showPrivacy(true);
    $('undoEdit').onclick=()=>{this.editing=false;this.render()};
    $('saveRules').onclick=()=>{
      const rules=readRules();if(!rules)return;
      this.editing=false;this.changeRules(rules,$('privateRoom').checked);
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
      '<div class="visibilityLine">'+(this.privateRoom?'Private · Invite code required':this.host?
        '<span id="listingState">'+(this.members.length===MAX_PLAYERS?'Public · Room full':this.publisher.status)+'</span>':'Public room')+'</div>'+
      (this.host?'<div class="invite"><span class="code" id="roomCode">'+printable(this.code)+'</span><button id="copyCode" class="smButton">'+icon('copy')+'Copy</button></div>':'')+
      '<ol class="seatList">'+rows+'</ol>'+
      (waiting?'<p class="waitRow">'+(this.privateRoom?'Share the code with your guests. They can choose Join with code.':'Waiting for players. Friends can also join with your room code.')+'</p>':
      '<p class="fine">'+(this.host?'Start when every guest is ready. Players cannot join mid-match.':
        this.synced?'Ready up to accept the owner’s settings. Connection · '+this.ping+' ms':'Synchronizing clocks…')+'</p>')+
      '<div class="buttonRow"><button class="secondary" id="leaveRoom">Leave room</button>'+
      '<button class="action" id="readyNow" '+(!this.synced||this.host&&!this.canStart?'disabled':'')+'>'+
      (this.host?'Start match':this.me.ready?'Cancel ready':'Ready')+'</button></div></div>',()=>this.leave());
    if(this.host)$('copyCode').onclick=async()=>{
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
        '<small>'+p.regular.toLocaleString('en-US')+' regular + '+p.chance.toLocaleString('en-US')+' chance points</small>'+
        '<small>'+p.shots+(p.shots===1?' shot':' shots')+' · '+p.bonuses+(p.bonuses===1?' bonus':' bonuses')+(member?' · '+member.wins+(member.wins===1?' win':' wins'):'')+'</small></span>'+
        '<small class="ok">'+status+'</small><b>'+(p.left?'—':p.score.toLocaleString('en-US'))+'</b></li>';
    }).join('');
    this.api.modal('Verified match · Round '+this.round,title,
      '<div class="matchMenu"><div class="roomRules"><b>'+MACHINES[this.index].name+'</b>'+ruleLine(this.rules)+'</div>'+
      '<ol class="seatList finalScores">'+rows+'</ol>'+
      '<p class="fine">Your score combines regular payouts and all JP Chance and EXJP Chance awards. Rematches start at zero.</p>'+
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

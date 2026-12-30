import {matchTable} from './records.mjs';
import {player} from './session.mjs';
import {MACHINES} from './machines.mjs';
import {JP_BASE,EXJP_BASE,potText} from './progressive.mjs';
import {icon} from './icons.mjs';

const fmt=n=>n.toLocaleString('en-US');
const rate=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—';
const date=n=>n?new Date(n).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}):'No games yet';
const text=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(id,label,style='secondary')=>'<button type="button" id="'+id+'" class="'+style+'">'+label+'</button>';
const metric=(title,n)=>'<div><small>'+title+'</small><strong>'+fmt(n)+'</strong></div>';
const info=p=>'<bdi>'+text(p.username)+'</bdi><small>'+text(p.role)+(p.platform?' · <em>'+text(p.platform)+' online</em>':'')+'</small>';
const section=label=>'<h3 class="groupTitle">'+label+'</h3>';
const errors={invalid:'Check the amount and try again.',forbidden:'Admin access required.',login:'Your session ended. Sign in again.',
  conflict:'The total changed. Refresh to check the latest amount or use Add or Subtract.',missing:'This record is unavailable.'};

export function openAdmin({modal,settings,updated}){
  if(!player.active||player.info.role!=='admin')return;
  modal('Tamaya Pachinko','Admin panel',
    '<div id="hallAdmin"><div class="adHead"><div class="tabbar">'+
    btn('adAccounts','Accounts','')+btn('adPots','Jackpots','')+'</div>'+
    btn('adSettings','Settings','lightAction')+'</div>'+
    '<div id="adNotice" role="status" aria-live="polite"></div><div id="adBody"></div></div>');
  const root=document.getElementById('hallAdmin'),sheet=document.getElementById('sheet');
  const $=id=>root.querySelector('#'+id);
  const body=$('adBody'),notice=$('adNotice');
  let search='',page=0,serial=0,saving=false;
  const alive=()=>root.isConnected&&sheet.open&&player.active;
  const clear=()=>{serial++;root.remove()};
  sheet.addEventListener('close',clear,{once:true});
  const alert=(s,ok=false)=>{notice.textContent=s;notice.classList.toggle('success',ok)};
  function busy(value){
    saving=value;
    for(const b of root.querySelectorAll('button'))b.disabled=value;
  }
  function view(tab,html){
    serial++;alert('');
    $('adAccounts').setAttribute('aria-pressed',String(tab==='accounts'));
    $('adPots').setAttribute('aria-pressed',String(tab==='pots'));
    body.innerHTML=html;
    sheet.querySelector('.paper').scrollTop=0;
  }
  function click(id,f){$(id).onclick=()=>{if(!saving&&alive())f()}}
  async function ask(data){
    const request=++serial;
    let reply;
    try{reply=await player.api({action:'admin',...data})}
    catch{reply={error:'offline'}}
    if(!alive()||request!==serial)return;
    if(reply.error){
      alert(errors[reply.error]||'Unable to confirm. Retry or refresh to check the latest totals.');
      return null;
    }
    return reply;
  }
  function accounts(message=''){
    view('accounts','<form id="adSearch"><input id="adQuery" autocomplete="off" type="search" aria-label="Search usernames" maxlength="40" placeholder="Search usernames">'+
      '<button class="secondary" type="submit">Search</button>'+btn('adRefresh','Refresh','lightAction')+'</form>'+
      '<div id="adList"></div>');
    $('adQuery').value=search;
    $('adSearch').onsubmit=e=>{
      e.preventDefault();search=$('adQuery').value.trim();page=0;fill();
    };
    $('adQuery').oninput=e=>{if(!e.target.value&&search){search='';page=0;fill()}};
    click('adRefresh',()=>fill());
    async function fill(){
      alert('');const list=$('adList');
      list.innerHTML='<p class="fine">Loading accounts…</p>';
      const result=await ask({op:'list',page,search});
      if(!result){list.replaceChildren();return}
      const {total,accounts:rows,pageSize}=result;
      if(!total){list.innerHTML='<p class="fine">No accounts match this search.</p>';return}
      list.innerHTML='<div class="adRow adLabels"><span>Account</span><span>Ball balance</span><span></span></div>'+
        rows.map((p,i)=>'<button class="adRow" id="adPlayer'+i+'"><span>'+info(p)+'</span><b>'+fmt(p.balance)+'</b><span aria-hidden="true">›</span></button>').join('')+
        '<div class="adFoot"><span>'+fmt(page*pageSize+1)+'–'+fmt(page*pageSize+rows.length)+' of '+fmt(total)+'</span>'+
        btn('adPrev','Previous','smButton')+btn('adNext','Next','smButton')+'</div>';
      rows.forEach((p,i)=>click('adPlayer'+i,()=>details(p.id)));
      $('adPrev').disabled=!page;$('adNext').disabled=(page+1)*pageSize>=total;
      click('adPrev',()=>{page--;fill()});click('adNext',()=>{page++;fill()});
    }
    fill();if(message)alert(message,true);
  }
  async function details(id,message=''){
    view('accounts','<div class="adHead">'+btn('adBack','‹ Accounts','lightAction')+btn('adRefresh','Refresh','lightAction')+'</div><div id="adDetails"><p>Loading records…</p></div>');
    click('adBack',()=>accounts());click('adRefresh',()=>details(id));
    const result=await ask({op:'details',id});
    if(!result){if($('adDetails'))$('adDetails').replaceChildren();return}
    const {account:p,machines,history}=result;
    const rows=machines.map((m,i)=>{
      const returned=m.regular+m.awards;
      return '<tr><th scope="row">'+MACHINES[i].name+'</th><td>'+fmt(m.shots)+'</td><td>'+fmt(m.hits)+'</td><td>'+fmt(m.bonuses)+'</td><td>'+fmt(m.prizes)+'</td><td>'+fmt(m.awards)+'</td><td>'+rate(returned,m.soloShots)+'</td></tr>';
    }).join('');
    const historyRows=history.map(a=>'<li><span>'+MACHINES[a.board].name+' · '+text(a.stage)+(a.stage===a.kind?' win':' Chance')+
      (a.reels?' · '+text(a.reels):'')+'<small>'+text(date(a.time))+(a.duel?' · Match':'')+'</small></span><strong>+'+fmt(a.value)+(a.points?' pts':'')+'</strong></li>').join('');
    $('adDetails').innerHTML='<div class="adSummary"><div>'+info(p)+'<small>Last active · '+text(date(p.seen))+'</small></div>'+
      '<div class="adAmount">'+fmt(p.balance)+'<small>balls</small></div>'+btn('adChange','Adjust balance','action')+'</div>'+
      '<div class="adMetrics">'+metric('JP wins',result.jpWins)+metric('EXJP wins',result.exWins)+metric('Chances',result.chances)+metric('Award balls',result.earned)+metric('Match points',result.matchPoints??0)+'</div>'+
      section('Online match records')+matchTable(result.matchRecords)+
      section('Solo machine records')+'<div class="adTable" tabindex="0"><table><thead><tr><th>Machine</th><th>Shots</th><th>Catches</th><th>Bonuses</th><th>Regular</th><th>Awards</th><th>Return</th></tr></thead><tbody>'+
      rows+'</tbody></table></div><p class="fine">Regular shows lifetime machine payouts. Awards and return cover tracked solo play. Adjustments and free refills are excluded.</p>'+
      section('Recent awards')+(historyRows?'<ul class="adHistory">'+historyRows+'</ul>':'<p class="fine">No awards yet.</p>');
    click('adChange',()=>edit(id,p.username,p.balance));
    if(message)alert(message,true);
  }
  async function pots(message=''){
    view('pots','<div class="adHead"><span>Shared across all machines</span>'+btn('adRefresh','Refresh','lightAction')+'</div><div class="adPots" id="adMeters"><p>Loading jackpots…</p></div>'+
      '<p class="fine">Each miss adds 0.05 to JP and 0.25 to EXJP. Winners receive whole balls. Only the winning jackpot resets.</p>');
    click('adRefresh',()=>pots());
    const data=await ask({op:'pots'});
    if(!data){$('adMeters')?.replaceChildren();return}
    $('adMeters').innerHTML=['JP','EXJP'].map(key=>{
      const jp=key==='JP';
      return '<article class="'+key+'"><h3>'+icon('trophy')+key+'</h3><b>'+potText(data[key]/100)+'</b><small>Resets to '+fmt(jp?JP_BASE:EXJP_BASE)+' · '+fmt(jp?data.jpWins:data.exWins)+' wins</small>'+
        btn('ad'+key,'Adjust '+key,'secondary')+'</article>';
    }).join('');
    for(const key of ['JP','EXJP'])click('ad'+key,()=>edit(key,key,data[key]));
    if(message)alert(message,true);
  }
  function edit(target,name,expected){
    const pot=target==='JP'||target==='EXJP',min=pot?(target==='JP'?JP_BASE:EXJP_BASE)*100:0;
    const max=pot?99999999999:999999999;
    const format=n=>pot?potText(n/100):fmt(n);
    const done=msg=>pot?pots(msg):details(target,msg);
    const title=pot?name+' jackpot':name+' · Ball balance';
    let mode='set';
    view(pot?'pots':'accounts','<div class="adEdit"><h3><bdi>'+text(title)+'</bdi></h3><p>Current total · <strong>'+format(expected)+'</strong> balls</p>'+
      '<div class="tabbar">'+btn('adSet','Set total','')+btn('adAdd','Add','')+btn('adSubtract','Subtract','')+'</div>'+
      '<form id="adForm" novalidate><label for="adUnits" id="adCaption"></label>'+
      '<input type="text" inputmode="'+(pot?'decimal':'numeric')+'" placeholder="'+(pot?'0.00':'0')+'" id="adUnits" maxlength="14" autocomplete="off">'+
      '<p class="fine">'+(pot?'Up to two decimal places. ':'Whole balls only. ')+'Total must be between '+format(min)+' and '+format(max)+'.</p>'+
      '<div class="buttonRow">'+btn('adCancel','Cancel')+'<button type="submit" class="action">Review change</button></div></form><div id="adConfirm" hidden></div></div>');
    const field=$('adUnits');
    const choose=next=>{
      mode=next;alert('');
      for(const k of ['Set','Add','Subtract'])$('ad'+k).setAttribute('aria-pressed',String(k.toLowerCase()===mode));
      $('adCaption').textContent=mode==='set'?'New total':'Balls to '+mode;
      field.value='';field.focus();
    };
    for(const k of ['Set','Add','Subtract'])click('ad'+k,()=>choose(k.toLowerCase()));
    click('adCancel',()=>done());
    choose(mode);
    $('adForm').onsubmit=e=>{
      e.preventDefault();alert('');
      const str=field.value.trim();
      if(!(pot?/^\d+(?:\.\d{1,2})?$/:/^\d+$/).test(str)){alert(pot?'Enter a number with up to two decimals.':'Enter a whole number.');return}
      const [whole,part='']=str.split('.');
      const units=pot?Number(whole)*100+Number(part.padEnd(2,'0')):Number(whole);
      const total=mode==='set'?units:expected+(mode==='add'?units:-units);
      if(total===expected||total<min||total>max){alert('Choose a different total in the allowed range.');return}
      const packet={op:'edit',target,mode,units,expected,ticket:crypto.randomUUID()};
      const confirm=$('adConfirm');
      $('adForm').hidden=true;root.querySelector('.adEdit .tabbar').hidden=true;
      confirm.hidden=false;
      confirm.innerHTML='<div class="adReview">'+format(expected)+' → <strong>'+format(total)+'</strong></div>'+
        '<p>'+(mode==='set'?'Set this total to '+format(total)+' balls? If it changed, you’ll need to review again.':
         (mode==='add'?'Add ':'Subtract ')+format(units)+' balls '+(mode==='add'?'to':'from')+' the live total? The final balance can change during play.')+'</p>'+
        '<div class="buttonRow">'+btn('adCancelReview','Cancel')+btn('adApply','Confirm change','action')+'</div>';
      click('adCancelReview',()=>done());
      click('adApply',async()=>{
        busy(true);alert('Saving…');
        const result=await ask(packet);
        if(result)updated(target);
        if(!alive())return;
        busy(false);
        if(!result){$('adCancelReview').textContent='Refresh';$('adApply').textContent='Retry';return}
        done(title+' updated from '+format(result.previous)+' to '+format(result.amount)+' balls.');
      });
      $('adCancelReview').focus();
    };
  }
  click('adSettings',()=>{clear();settings()});
  click('adAccounts',()=>accounts());click('adPots',()=>pots());
  accounts();
}

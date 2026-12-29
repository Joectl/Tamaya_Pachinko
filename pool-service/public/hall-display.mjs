const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-US');
const url=new URL('/api/pool',location.href).href;
$('url').value=url;
if(location.hostname.endsWith('.chatgpt.site')){
  $('instructions').textContent='Sign in to play. Tamaya 1.7 for Windows and the browser share your ball balance, playing records and both jackpots.';
}
let feedback;
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(url);$('copy').textContent='Copied'}
  catch{$('url').select();$('copy').textContent='Press Ctrl+C'}
  clearTimeout(feedback);feedback=setTimeout(()=>{$('copy').textContent='Copy address'},2300);
};
function showRates(rates){
  if(!Array.isArray(rates)||rates.length!==4||$('rates').children.length)return;
  const names=document.querySelectorAll('.paths b');
  for(const [i,r] of rates.entries()){
    const row=document.createElement('tr');
    const name=document.createElement('th');name.scope='row';name.textContent=names[i].textContent;
    row.append(name);
    for(const score of [r.jp,r.upgrade,r.ex]){
      const cell=document.createElement('td');cell.textContent=(score/100)+'%';row.append(cell);
    }
    $('rates').append(row);
  }
}
let last=0;
async function update(){
  try{
    const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(5000)});
    const {pool:p,v,rates}=await r.json();
    if(v!==10||!r.ok||!p)throw Error();
    showRates(rates);
    for(const k of ['jp','ex','jpWins','exWins','hits']){
      if(k==='jp'||k==='ex'){
        const [whole,frac]=p[k].toFixed(2).split('.');
        const part=document.createElement('span');part.textContent='.'+frac;
        $(k).replaceChildren(document.createTextNode(fmt(Number(whole))),part);
      }else $(k).textContent=fmt(p[k]);
      $(k).classList.toggle('small',p[k]>=100000);
    }
    $('played').textContent=fmt(p.hits+p.misses);
    $('latest').textContent=p.previous?'Latest win  ·  '+p.previous+'  +'+fmt(p.lastWin)+' balls':'Four ways to earn a JP Chance';
    $('status').className='on';$('state').textContent='Live';last=Date.now();
  }catch{
    $('status').className='';$('state').textContent=last?'Last update '+new Date(last).toLocaleTimeString():'Reconnecting';
  }
  setTimeout(update,document.hidden?12000:2800);
}
update();


import {available,useKey} from './key-client.mjs';
const $=id=>document.getElementById(id);
const message=text=>$('entryMessage').textContent=text;
const panel=$('entryOptions');
function display(title,detail){
  $('entryTitle').textContent=title;
  $('entryDetail').textContent=detail;
  panel.replaceChildren();message('');
}
function button(text,handler){
  const btn=document.createElement('button');
  btn.type='button';btn.textContent=text;btn.className='goldButton';
  btn.onclick=handler;panel.append(btn);return btn;
}
async function post(data){
  const r=await fetch('/api/player',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',
    signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  return r.json();
}
function restart(text){
  display('Verification stopped',text);
  button('Enter a new code',()=>location.reload());
}
function confirmKey(code,check){
  const enroll=check.kind==='enroll';
  display(enroll?'Register your YubiKey':'Approve sign-in',
    enroll?'For Admin69, insert the YubiKey you use for ChatGPT. Select Security key and allow Tamaya to verify its manufacturer. Touch your key when prompted.':
      'Approve Admin69 on Windows only if the code matches your own app. Insert your registered YubiKey and touch it when prompted.');
  const label=document.createElement('code');
  label.className='pairCode';label.textContent=code.match(/.{4}/g).join(' ');panel.append(label);
  const btn=button(enroll?'Register YubiKey':'Approve with YubiKey',async()=>{
    btn.disabled=true;message('');
    let credential;
    try{credential=await useKey(check.options,enroll)}
    catch{message('Verification was cancelled or unavailable. Check your key and try again.');btn.disabled=false;return}
    try{
      const result=await post({action:'keyVerify',code,credential});
      if(result.approved){
        display(enroll?'YubiKey registered':'Sign-in approved','Return to Tamaya on Windows to play. You can close this tab.');
      }else if(result.error==='expiredKey')restart('The code expired. Start again in the Windows app.');
      else restart(enroll?'Tamaya could not verify a Yubico security key. Allow attestation and use a new code from Windows.':'Use your registered YubiKey with a new code from Windows.');
    }catch{restart('Check the Windows app and sign in again if necessary.')}
  });
  btn.focus();
}
if(!available())display('Open in a browser','Open this page directly in an up-to-date browser with security key support.');
else $('entryForm').onsubmit=async e=>{
  e.preventDefault();
  const field=$('verifyCode'),next=$('next');
  if(next.disabled)return;
  const code=field.value.replace(/[\s-]/g,'').toUpperCase();
  if(!/^[A-F0-9]{16}$/.test(code)){message('Enter all 16 characters of the code.');field.focus();return}
  next.disabled=true;message('');
  try{
    const check=await post({action:'keyOptions',code});
    if(!check.options){message('This code is invalid or expired. Check the code or sign in again on Windows.');return}
    field.value='';confirmKey(code,check);
  }catch{message('Check your connection and try again.')}
  finally{next.disabled=false}
};

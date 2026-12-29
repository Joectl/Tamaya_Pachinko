// The ceremony always runs at Tamaya's real HTTPS origin, including for Windows.
function bytes(str){
  const decoded=atob(str.replace(/-/g,'+').replace(/_/g,'/'));
  return Uint8Array.from(decoded,c=>c.charCodeAt(0));
}
function encoded(buf){
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function available(){
  return window.isSecureContext&&window.self===window.top&&!!window.PublicKeyCredential&&!!navigator.credentials;
}
export async function useKey(options,enroll,signal){
  if(!available())throw Error('unsupported');
  const publicKey={...options,challenge:bytes(options.challenge)};
  if(enroll)publicKey.user={...options.user,id:bytes(options.user.id)};
  else publicKey.allowCredentials=options.allowCredentials.map(c=>({...c,id:bytes(c.id)}));
  const key=await navigator.credentials[enroll?'create':'get']({publicKey,signal});
  const r=key.response;
  const response={clientDataJSON:encoded(r.clientDataJSON)};
  if(enroll){
    response.attestationObject=encoded(r.attestationObject);
    response.transports=r.getTransports?.()||[];
  }else{
    response.authenticatorData=encoded(r.authenticatorData);
    response.signature=encoded(r.signature);
    if(r.userHandle)response.userHandle=encoded(r.userHandle);
  }
  return {type:key.type,id:key.id,rawId:encoded(key.rawId),response,
    clientExtensionResults:key.getClientExtensionResults(),authenticatorAttachment:key.authenticatorAttachment};
}

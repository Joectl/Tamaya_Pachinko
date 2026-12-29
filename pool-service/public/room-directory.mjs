// A listing contains only the PeerJS address and public lobby details.
// The separate invitation is checked on the owner's connection, including
// when someone tries a cached listing after the owner has gone private.
export async function roomAddress(code){
  const data=new TextEncoder().encode('tamaya:room:'+code);
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}

export class RoomPublisher{
  constructor(send,notify){
    this.send=send;this.notify=notify;this.queue=Promise.resolve();
    this.current=null;this.updated=0;this.status='';
  }
  update(room,refresh=false){
    const signature=room?JSON.stringify(room):'';
    if(!refresh&&signature===this.signature)return this.queue;
    if(!room&&!this.current)return this.queue;
    const address=this.current?.address;
    this.current=room;this.signature=signature;
    const seq=++this.updated;
    if(!refresh)this.status=room?'Listing room…':'';
    clearTimeout(this.timer);
    // Serialize requests so a delayed heartbeat cannot overwrite a hide.
    this.queue=this.queue.then(async()=>{
      if(room&&seq!==this.updated)return;
      let success=false;
      try{
        const result=await this.send(room?{op:'publish',room}:{op:'hide',address});
        success=result?.ok===true;
      }catch{}
      if(seq!==this.updated||!room)return;
      this.status=success?'Listed in public rooms':'Listing unavailable · Retrying';
      this.notify(this.status);
      this.timer=setTimeout(()=>this.update(room,true),success?12000:4500);
    });
    return this.queue;
  }
}

// Keep the standalone build's physics, draw logic and save format in the browser.
const status=document.querySelector('#bootMsg');
if(!document.fullscreenEnabled)document.getElementById('fullscreen').hidden=true;
const loading=setTimeout(()=>{
  if(!document.body.classList.contains('loaded')&&!status.textContent)
    status.textContent='Loading the four cabinets…';
},4000);
const watch=new MutationObserver(()=>{
  if(!document.body.classList.contains('loaded'))return;
  clearTimeout(loading);
  watch.disconnect();
  document.getElementById('boot').inert=true;
});
watch.observe(document.body,{attributes:true,attributeFilter:['class']});
try{
  await import('./player.mjs');
}catch(error){
  clearTimeout(loading);
  status.textContent='The game could not load. Check your connection and reload.';
  console.error(error);
}

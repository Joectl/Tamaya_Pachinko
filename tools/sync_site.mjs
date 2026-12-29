// Reuse the Windows cabinet modules and assets in the existing hosted hall.
// This script operates on the local checkout. Never copy saves or build output.
import {readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const web=join(root,'web'), service=join(root,'pool-service'), out=join(service,'public');
const check=process.argv.includes('--check');
const rules=readFileSync(join(web,'progressive.mjs'),'utf8');
assert.equal(rules.replaceAll('\r\n','\n'),readFileSync(join(service,'lib/progressive.mjs'),'utf8').replaceAll('\r\n','\n'),'Pool rules differ');
const files=new Map();
function collect(folder=''){
  for(const f of readdirSync(join(web,folder),{withFileTypes:true})){
    const rel=folder+f.name;
    if(f.isDirectory()&&!folder&&['art','audio','vendor'].includes(f.name)){collect(rel+'/');continue}
    assert.ok(f.isFile()&&!f.name.startsWith('.')&&/\.(?:css|mjs|js|woff2|webp|svg|ogg|html|txt)$/.test(f.name),'Check unexpected asset '+rel);
    let bytes=readFileSync(join(web,rel));
    if(rel==='index.html'){
      let html=bytes.toString('utf8');
      const change=(from,to)=>{
        assert.equal(html.split(from).length,2,'Update the web template for '+from);
        html=html.replace(from,to);
      };
      change('<title>Tamaya • Pachinko</title>',`<title>Tamaya Pachinko • Play online</title>
<meta name="description" content="Play four free Japanese-style pachinko machines in your browser. Share live JP and EXJP jackpots or challenge a friend to a 60-second duel. Virtual balls only.">`);
      change('maximum-scale=1, ','');
      change('connect-src \'self\' https://tamaya-pachinko-jackpots.pithypassionflower8.chatgpt.site https://0.peerjs.com wss://0.peerjs.com','connect-src \'self\' https://0.peerjs.com wss://0.peerjs.com');
      change('<link rel="stylesheet" href="reserve.css">','<link rel="stylesheet" href="reserve.css">\n<link rel="stylesheet" href="browser.css">');
      change('<div id="content"></div>',`<div id="content"></div>
    <a class="hallLink" href="/hall">View live jackpot board</a>`);
      change('<span class="hotkey">Hold <kbd>Space</kbd></span>','<span class="hotkey">Hold <kbd>Space</kbd></span><span class="touchHint">Tap or hold</span>');
      change('<p id="bootMsg"></p>','<p id="bootMsg" role="status"></p><a id="retryGame" href="/play">Reload game</a><noscript>Enable JavaScript to play.</noscript>');
      change('<script type="module" src="player.mjs"></script>','<script type="module" src="browser.mjs"></script>');
      files.set('play.html',Buffer.from(html));continue;
    }
    if(rel==='online.mjs')bytes=Buffer.from(bytes.toString('utf8').replace(
      'This browser does not support WebRTC. A current Windows WebView2 runtime is required.',
      'This browser could not start a duel. Open the game in a current browser that supports WebRTC.'));
    files.set(rel,bytes);
  }
}
collect();
for(const source of ['browser.css','browser.mjs','hall.html','hall-display.mjs','hall-display.css']){
  assert.ok(!files.has(source)&&existsSync(join(out,source)),source);
}
const normalized=(name,bytes)=>/\.(?:m?js|html|svg|css|txt)$/.test(name)?Buffer.from(bytes.toString().replaceAll('\r\n','\n')):bytes;
let changed=0;
for(const [file,bytes] of files){
  const path=join(out,file);
  if(existsSync(path)&&normalized(file,bytes).equals(normalized(file,readFileSync(path))))continue;
  assert.ok(!check,'Outdated or missing web file '+file);
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,bytes);changed++;
}
console.log(files.size,'game resources verified,',changed,'updated');

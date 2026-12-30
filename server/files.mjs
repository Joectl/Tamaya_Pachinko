import {readFileSync,existsSync} from 'node:fs';
export const schema=['0000_icy_franklin_richards','0001_rare_hammerhead','0002_noisy_gauntlet','0003_luxuriant_molten_man','0004_wide_smasher','0005_zippy_absorbing_man','0006_flaky_maelstrom','0007_loose_jackpot']
  .map(name=>readFileSync(new URL('../pool-service/drizzle/'+name+'.sql',import.meta.url),'utf8')).join('\n');
const board=new Set(['hall.html','hall-display.css','hall-display.mjs','favicon.svg']);
const files=new Map();
export function asset(key){
  if(!files.has(key)){
    const dir=board.has(key)?'../pool-service/public/':'../web/';
    const url=new URL(dir+key,import.meta.url);
    if(!existsSync(url))return null;
    files.set(key,readFileSync(url));
  }
  return files.get(key);
}

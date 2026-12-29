// One clock for the draw, the reserve hold and the offline payout model.
// Milliseconds of actual motion, separate from the guide and result pause.
import {bonusMilliseconds,extraMilliseconds} from './reels.mjs';
export const LANDING_MS=1100;
const draws=[[bonusMilliseconds(false),bonusMilliseconds(true)],[4600,5600],[4800,5800],[4500,5500]];
export function stageTiming(award,ex,quiet=false,duel=false){
  const i=award.board,upgrade=!ex&&award.stage==='EXJP';
  const won=!upgrade&&award.kind===award.stage;
  const lead=i!==0?0:ex?1150:duel?1200:quiet?1850:1650;
  // Reduced motion shows a static anticipation card and then the result.
  // Keep this accessible version brief, including in a chain of two draws.
  const speed=duel?.69:1;
  const digits=i===0?(upgrade?'999':award.reels):null;
  const reach=!!digits&&digits[0]===digits[1]&&!quiet;
  const baseDuration=quiet?850:draws[i][+ex]*speed;
  const duration=baseDuration+(reach?extraMilliseconds(ex)*speed:0);
  const hold=(upgrade?1600:won?3250:ex?2600:2250)*(quiet?.7:speed);
  return {lead,duration,baseDuration,reach,hold,total:lead+duration+hold};
}
export function chanceTime(award,quiet=false,duel=false){
  return stageTiming(award,false,quiet,duel).total+
    (award.stage==='EXJP'?stageTiming(award,true,quiet,duel).total:0);
}

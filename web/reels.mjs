// Reel travel is measured in digits. One full turn always passes 0 through 9.
// The renderer, detent sounds and tracking lamps all sample the same curve.
import {DRAGON_LOCKS,DRAGON_REACH_LOCK,clamp} from './machines.mjs';

const unit=x=>clamp(x,0,1);
export const stops=Object.freeze([.56,.77,.99]);
export const bonusMilliseconds=ex=>ex?6000:5000;
export const extraMilliseconds=ex=>ex?4200:3400;
export const regularBrake=time=>unit((time-DRAGON_LOCKS[1])/(DRAGON_REACH_LOCK-DRAGON_LOCKS[1]));
export const bonusBrake=u=>unit((u-stops[1])/(stops[2]-stops[1]));

// The left and center reels keep their original timing. Only stretch the
// approach to the third lock. Keep the final hold at its ordinary length.
export function stageProgress(elapsed,{duration,baseDuration,reach}){
  if(!reach)return unit(elapsed/duration);
  const begin=baseDuration*stops[1],extra=duration-baseDuration;
  if(elapsed<=begin)return unit(elapsed/baseDuration);
  if(elapsed>=baseDuration*stops[2]+extra)return unit((elapsed-extra)/baseDuration);
  return stops[1]+(stops[2]-stops[1])*(elapsed-begin)/(baseDuration*(stops[2]-stops[1])+extra);
}

function remaining(time,stop,brake,speed){
  const left=clamp(stop-time,0,stop);
  return speed*(left>=brake?left-brake/2:left*left/(2*brake));
}
// Extra travel consists of whole revolutions so it cannot change the stop.
// At the handoff, d/dt of this curve equals -speed. The exponent is greater
// than one for every strip, so speed falls continuously to zero at lock.
function coast(travel,speed,seconds,fraction){
  return travel*(1-fraction)**(speed*seconds/travel);
}
export function regularRemaining(start,target,index,time,paired=false){
  const stop=DRAGON_LOCKS[index],brake=.37;
  const travel=[14,20,25][index];
  // Choose the closest whole number of detents ending on the target.
  const gap=(target-start-travel)%10;
  const steps=travel+((gap+15)%10)-5;
  const speed=steps/(stop-brake/2);
  if(index===2&&paired&&time>=DRAGON_LOCKS[1]){
    const left=remaining(DRAGON_LOCKS[1],stop,brake,speed)+20;
    return coast(left,speed,DRAGON_REACH_LOCK-DRAGON_LOCKS[1],regularBrake(time));
  }
  return remaining(time,stop,brake,speed)+(index===2&&paired?20:0);
}
export function reelPosition(start,target,index,time,paired=false){
  return target+100-regularRemaining(start,target,index,time,paired);
}
export function bonusRemaining(index,u,ex,paired){
  const stop=stops[index],brake=.16;
  const steps=(ex?[37,52,68]:[31,44,57])[index];
  const speed=steps/(stop-brake/2);
  if(index===2&&paired&&u>=stops[1]){
    const left=remaining(stops[1],stop,brake,speed)+(ex?30:20);
    const span=stop-stops[1]+extraMilliseconds(ex)/bonusMilliseconds(ex);
    return coast(left,speed,span,bonusBrake(u));
  }
  return remaining(u,stop,brake,speed)+(index===2&&paired?(ex?30:20):0);
}
export function regularTracking(sim){
  const s=sim.spin;
  if(sim.index!==0||s?.locks!==2||sim.digits[0]!==sim.digits[1])return null;
  return {progress:regularBrake(s.elapsed),left:regularRemaining(sim.digits[2],s.symbols[2],2,s.elapsed,true)};
}
export const detent=left=>Math.ceil(left-1e-8);

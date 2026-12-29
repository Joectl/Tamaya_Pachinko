// A playable strategy can see only the public controls and board state.
// Power and spacing are the same inputs available to a player at the dial.
export const strategies=[
  {power:7},
  {power:0},
  {power:30,single:true},
  {power:33}
];

export function nextPower(s,plan){
  if(plan.single&&s.balls.length)return null;
  if(plan.soloUntil!=null&&s.feature<=plan.soloUntil&&s.balls.length)return null;
  if(plan.clear&&s.feature<=(plan.delay||0)&&s.balls.some(b=>b.track||b.y<plan.clear))return null;
  if(plan.limit&&s.feature<=(plan.delay||0)&&s.balls.length>=plan.limit)return null;
  if(plan.resumeAt!=null&&s.feature>plan.resumeAt)return null;
  if(s.feature>(plan.delay||0))return plan.active??plan.power;
  if(plan.colors)return plan.colors[s.colors];
  if(plan.alternate!=null&&s.shots%2)return plan.alternate;
  return plan.power;
}
export function interval(s,plan){
  return plan.spacing||Math.round(s.cooldown*(plan.pace||1));
}
export function advice(i){
  const p=strategies[i];
  const power=p.power+'%';
  if(i===0){
    if(p.active==null||p.active===p.power)return 'Fire continuously at '+power+'. Keep launching during both chance rounds while the rush gate is open.';
    return 'Fire continuously at '+power+'. During rush, switch to '+p.active+'% for the first '+(10-p.delay)+' seconds on the rush clock, then return to '+power+'.';
  }
  if(i===1)return 'Fire continuously at '+power+'. '+(p.power===0?'The minimum spring setting still launches balls. ':'')+'Stay on the left to keep OPEN lit and catch V before the wings close.';
  if(i===2)return 'Set power to '+power+' and launch one ball at a time. Wait until the ball lands before firing again. This avoids collisions on the way to SPIN.';
  return 'Fire continuously at '+power+' to collect all three colors. Keep launching during the festival to earn 5 balls on every catch.';
}

import {MACHINES} from './machines.mjs';

const fmt=n=>n.toLocaleString('en-US');
const rate=new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:1});

// The hall has already committed the result. Keep this session current
// without putting a writable copy of the records in the player's save.
export function recordFinish(records,index,score,win){
  const row=records?.[index];
  if(!row)return;
  row.played++;
  if(win)row.wins++;
  row.highest=Math.max(row.highest,score);
}

export function matchTable(records){
  if(!Array.isArray(records)||records.length!==MACHINES.length)
    return '<p class="notice">Match records are unavailable. Reopen the game to reconnect.</p>';
  const totals={played:0,wins:0,highest:0};
  const values=({played,wins,highest})=>'<td>'+fmt(played)+'</td><td>'+fmt(wins)+'</td>'+
    '<td>'+(played?rate.format(wins/played):'—')+'</td><td>'+(played?fmt(highest):'—')+'</td>';
  const rows=records.map((r,i)=>{
    totals.played+=r.played;totals.wins+=r.wins;totals.highest=Math.max(totals.highest,r.highest);
    return '<tr><th scope="row"><span><i aria-hidden="true" style="--row:'+i*100/3+'%"></i>'+MACHINES[i].name+'</span></th>'+values(r)+'</tr>';
  }).join('');
  return '<div class="matchHistory"><table aria-label="Online match records by machine">'+
    '<thead><tr><th scope="col">Machine</th><th scope="col">Played</th><th scope="col">Wins</th>'+
    '<th scope="col">Win rate</th><th scope="col">Highest score</th></tr></thead>'+
    '<tbody>'+rows+'</tbody><tfoot><tr><th scope="row">All machines</th>'+values(totals)+'</tr></tfoot></table></div>'+
    '<p class="fine recordNote">'+(totals.played?'Scores include JP Chance and EXJP Chance awards. ':'Complete an online match to set a personal best. ')+
    'Records start with 1.9.3. Ties count as games played. Only an outright first place earns a win.</p>';
}

'use strict';
const fs=require('node:fs'), a=require('node:assert/strict');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function change(bytes){
 a.equal(sha(bytes),'a2da34ea94439bea39befb563a2b27ae4ae28ff257bd08da522a700df3340359','unexpected live Match Hub baseline');
 let s=bytes.toString('utf8');
 function one(k,v){a.equal(s.split(k).length,2,'unexpected release hook');s=s.replace(k,()=>v);}
 const from="  const current=opening||day7Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:info.day;";
 const to="  const day6Review=Number(selectedDay)===5&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.fixture_change_hold&&!f.venue_assumption_changed?saved.find(x=>x.day===6&&x.presentation==='customer-day6-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||day6Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:info.day;";
 one(from,to);
 one("  if(opening||current?.presentation==='customer-day7-v1')area.querySelector('h4').textContent=current.title;","  if(opening||current?.presentation==='customer-day7-v1'||current?.presentation==='customer-day6-v1')area.querySelector('h4').textContent=current.title;");
 return s;
}
if(require.main===module){const p=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';fs.writeFileSync(p,change(fs.readFileSync(p)));console.log(sha(fs.readFileSync(p)));}
module.exports={change};

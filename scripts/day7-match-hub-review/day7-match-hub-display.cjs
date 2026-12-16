'use strict';
const fs=require('node:fs');
const a=require('node:assert/strict');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function change(bytes){
 a.equal(sha(bytes),'e244b3208deabe81490847257f6d57fd461a41cf687b87c784c405d6f5cf5d58','unexpected live Match Hub baseline');
 let s=bytes.toString('utf8');
 const one=(needle,out)=>{a.equal(s.split(needle).length,2,'unexpected Match Hub render hook');s=s.replace(needle,()=>out);};
 one("  const current=opening||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);",
 "  const day7Review=Number(selectedDay)===6&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.venue_assumption_changed&&!f.fixture_change_hold?saved.find(x=>x.day===7&&x.presentation==='customer-day7-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:info.day;");
 one("  if(opening)area.querySelector('h4').textContent=opening.title;","  if(opening||current?.presentation==='customer-day7-v1')area.querySelector('h4').textContent=current.title;");
 one("const earlier=saved.filter(x=>x!==current&&(info.state==='CLOSED'||Number.isInteger(info.day)&&x.day>info.day));","const earlier=saved.filter(x=>x!==current&&(info.state==='CLOSED'||Number.isInteger(visibleDay)&&x.day>visibleDay));");
 return s;
}
if(require.main===module){const p=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';const bytes=fs.readFileSync(p);const output=change(bytes);fs.writeFileSync(p,output);process.stdout.write(sha(Buffer.from(output))+'\n');}
module.exports={change};

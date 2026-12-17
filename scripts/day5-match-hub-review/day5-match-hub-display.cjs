'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function change(bytes){
 a.equal(hash(bytes),'df65be7b22bddaf6741105bed74dfa1788be3af09459d998abaa704c34fd5aa8','unexpected live Match Hub baseline');
 let s=bytes.toString('utf8');
 function one(k,v){a.equal(s.split(k).length,2,'unexpected release hook');s=s.replace(k,()=>v);}
 one("  const current=opening||day7Review||day6Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:info.day;",
 "  const day5Review=Number(selectedDay)===4&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.fixture_change_hold&&!f.venue_assumption_changed?saved.find(x=>x.day===5&&x.presentation==='customer-day5-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||day6Review||day5Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:info.day;");
 one("current?.presentation==='customer-day6-v1')area.querySelector('h4')","current?.presentation==='customer-day6-v1'||current?.presentation==='customer-day5-v1')area.querySelector('h4')");
 return s;
}
if(require.main===module){const path=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';fs.writeFileSync(path,change(fs.readFileSync(path)));console.log(hash(fs.readFileSync(path)));}
module.exports={change};


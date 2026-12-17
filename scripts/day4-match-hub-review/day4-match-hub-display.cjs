'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function change(bytes){
 a.equal(hash(bytes),'171e2f8b247d9c486b0c246e804c4586207811d5ee011fa684190182400e7fbb','unexpected live Match Hub baseline');
 let s=bytes.toString('utf8');
 function one(k,v){a.equal(s.split(k).length,2,'unexpected release hook');s=s.replace(k,()=>v);}
 one("  const current=opening||day7Review||day6Review||day5Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:info.day;",
 "  const day4Review=Number(selectedDay)===3&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.fixture_change_hold&&!f.venue_assumption_changed?saved.find(x=>x.day===4&&x.presentation==='customer-day4-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||day6Review||day5Review||day4Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:info.day;");
 one("current?.presentation==='customer-day5-v1')area.querySelector('h4')","current?.presentation==='customer-day5-v1'||current?.presentation==='customer-day4-v1')area.querySelector('h4')");
 return s;
}
if(require.main===module){const path=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';fs.writeFileSync(path,change(fs.readFileSync(path)));console.log(hash(fs.readFileSync(path)));}
module.exports={change};


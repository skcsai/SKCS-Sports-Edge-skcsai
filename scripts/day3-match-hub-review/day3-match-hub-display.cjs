'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function change(bytes){
 a.equal(hash(bytes),'e2397db525d4200a16b2274cb5dd143419b82c2164c1a04f6a4bbec455818821','unexpected live Match Hub baseline');
 let s=bytes.toString('utf8');
 function one(k,v){a.equal(s.split(k).length,2,'unexpected release hook');s=s.replace(k,()=>v);}
 one("  const current=opening||day7Review||day6Review||day5Review||day4Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:info.day;",
 "  const day3Review=Number(selectedDay)===2&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.fixture_change_hold&&!f.venue_assumption_changed?saved.find(x=>x.day===3&&x.presentation==='customer-day3-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||day6Review||day5Review||day4Review||day3Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:day3Review?3:info.day;");
 one("current?.presentation==='customer-day4-v1')area.querySelector('h4')","current?.presentation==='customer-day4-v1'||current?.presentation==='customer-day3-v1')area.querySelector('h4')");
 return s;
}
if(require.main===module){const path=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';fs.writeFileSync(path,change(fs.readFileSync(path)));console.log(hash(fs.readFileSync(path)));}
module.exports={change};


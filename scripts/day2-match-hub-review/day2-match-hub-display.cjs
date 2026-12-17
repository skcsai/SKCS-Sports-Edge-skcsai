'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function change(bytes){
 a.equal(hash(bytes),'4244599242fc6e3d4bccb25aba403a066a9fe7f6a6b27af7ae7c82be60796b29','unexpected live Match Hub baseline');
 let s=bytes.toString('utf8');
 function one(k,v){a.equal(s.split(k).length,2,'unexpected release hook');s=s.replace(k,()=>v);}
 one("  const current=opening||day7Review||day6Review||day5Review||day4Review||day3Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:day3Review?3:info.day;",
 "  const day2Review=Number(selectedDay)===1&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.fixture_change_hold&&!f.venue_assumption_changed?saved.find(x=>x.day===2&&x.presentation==='customer-day2-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||day6Review||day5Review||day4Review||day3Review||day2Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:day3Review?3:day2Review?2:info.day;");
 one("current?.presentation==='customer-day3-v1')area.querySelector('h4')","current?.presentation==='customer-day3-v1'||current?.presentation==='customer-day2-v1')area.querySelector('h4')");
 return s;
}
if(require.main===module){const path=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';fs.writeFileSync(path,change(fs.readFileSync(path)));console.log(hash(fs.readFileSync(path)));}
module.exports={change};


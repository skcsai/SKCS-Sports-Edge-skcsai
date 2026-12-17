'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),h=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
function change(bytes){
 a.equal(h(bytes),'d357459fb5db45db7a6c35b2bd3d5f8147593ba8aa51a36e0f872bb146dbbd06','unexpected Match Hub Day 2 baseline');
 let s=bytes.toString('utf8');
 function once(k,v){a.equal(s.split(k).length,2,'unexpected Day 1 renderer boundary');s=s.replace(k,()=>v);}
 const lockFn=String.raw`function day1Release(f,now){
  const p=f.bible_v2?.daily_stories_v1?.[1], k=Date.parse(f.kickoff_at), d=Date.parse(p?.decision_at), at=Date.parse(p?.at);
  return p?.presentation==='customer-day1-v1'&&p.state==='VERIFIED_FINAL'&&/^[a-f0-9]{64}$/.test(p.version_sha256||'')&&p.decision_sha256===f.prediction_record_sha256&&p.decision_sha256&&f.provider_status==='NS'&&!f.fixture_change_hold&&!f.venue_assumption_changed&&d<=at&&at<=now&&d<=now&&k-d>60000&&now<k?p:null;
 }
 `;
 once('function reviewStage(f,now){',lockFn+'function reviewStage(f,now){');
 once("if(day===1&&code==='DECISION'&&f.venue_timezone_verified===true","if(day===1&&code==='DECISION'&&day1Release(f,now)&&f.venue_timezone_verified===true");
 once("return info.state==='DECISION'||(info.state==='CLOSED'&&!!f.result);","return (info.state==='DECISION'&&!!day1Release(f,Date.now()))||(info.state==='CLOSED'&&!!f.result);");
 once("  const current=opening||day7Review||day6Review||day5Review||day4Review||day3Review||day2Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:day3Review?3:day2Review?2:info.day;",
 "  const day1Review=Number(selectedDay)===0&&info.state==='HOLD'&&!Number.isInteger(info.day)&&!f.fixture_change_hold&&!f.venue_assumption_changed?saved.find(x=>x.day===1&&x.presentation==='customer-day1-v1'&&x.date_basis==='MATCH_HUB_DATE_ONLY'):null;\n  const current=opening||day7Review||day6Review||day5Review||day4Review||day3Review||day2Review||day1Review||(Number.isInteger(info.day)?saved.find(x=>x.day===info.day):null);\n  const visibleDay=day7Review?7:day6Review?6:day5Review?5:day4Review?4:day3Review?3:day2Review?2:day1Review?1:info.day;");
 once("current?.presentation==='customer-day2-v1')area.querySelector('h4')","current?.presentation==='customer-day2-v1'||current?.presentation==='customer-day1-v1')area.querySelector('h4')");
 once("    if(f.status==='SAVED_PREMATCH'){\n      var probs=publishedOutcomes(f);\n      box.appendChild(renderFixtureMarketTabs(f,probs,'detail'));","    if(finalVisible){\n      var probs=publishedOutcomes(f);\n      box.appendChild(renderFixtureMarketTabs(f,probs,'detail'));");
 once("    return f.market_probabilities||f.customer_published_market_probabilities||null;","    var v=f.market_probabilities||f.customer_published_market_probabilities||null;\n    if(f.result||Date.now()>=Date.parse(f.kickoff_at))return v;\n    var gate=day1Release(f,Date.now());\n    if(!gate||!v)return null;\n    return Object.fromEntries(Object.entries(v).filter(([k])=>Array.isArray(gate.verified_families)&&gate.verified_families.includes(k)));");
 once("    ['market_probabilities','same_match_offers','same_match_offer_supplement','customer_same_match_offers','customer_same_match_offers_source','customer_same_match_offers_generated_at'].forEach(function(key){if(row[key]!==undefined)f[key]=row[key];});","    var keys=day1Release(f,Date.now())?['market_probabilities']:['market_probabilities','same_match_offers','same_match_offer_supplement','customer_same_match_offers','customer_same_match_offers_source','customer_same_match_offers_generated_at'];\n    keys.forEach(function(key){if(row[key]!==undefined)f[key]=row[key];});");
 once("    var key=marketTabInstanceKey(f,instanceId);","    var g=day1Release(f,Date.now());\n    if(g){f={...f,same_match_offers:null,same_match_offer_supplement:null,customer_same_match_offers:null,customer_same_match_offers_source:null,customer_same_match_offers_generated_at:null};}\n    var key=marketTabInstanceKey(f,instanceId);");
 once("if(!f||!isUpcoming(f)||f.prediction_record_sha256!==l.prediction_record_sha256)return false;var info=stageFor(f);return !info.publisher||showFinalOutcome(f,info);","if(!f||!isUpcoming(f)||f.prediction_record_sha256!==l.prediction_record_sha256)return false;var info=stageFor(f),p=day1Release(f,Date.now());if(!info.publisher)return true;return showFinalOutcome(f,info)&&!!p&&(/^(1x2|home_win|draw|away_win)$/i.test(l.market||'')||p.verified_families.includes(l.market_family));");
 return s;
}
if(require.main===module){const p=process.argv[2]||'/usr/src/app/public/js/sports-match-hub-evidence.js';fs.writeFileSync(p,change(fs.readFileSync(p)));console.log(h(fs.readFileSync(p)));}
module.exports={change};


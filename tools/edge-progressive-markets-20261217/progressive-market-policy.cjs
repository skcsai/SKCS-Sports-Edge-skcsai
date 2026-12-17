'use strict';
const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const VERSION='skcs-progressive-markets-v1';
const STAGES=Object.freeze({
  8:Object.freeze([]),
  7:Object.freeze(['total_goals','team_total_goals','btts','correct_score','exact_total_goals','goal_range','clean_sheet','win_to_nil','winning_margin','team_to_score']),
  6:Object.freeze(['corners_total','corners_team','corners_most','corners_handicap','corners_range']),
  5:Object.freeze(['cards_total','cards_team','cards_most','red_card','booking_points','penalty_awarded']),
  4:Object.freeze(['half_result','half_total_goals','half_btts','team_win_either_half','team_to_score_first']),
  3:Object.freeze(['player_goal','player_assist','player_shots','player_shots_on_target','player_passes','player_tackles','player_fouls','player_card','goalkeeper_saves']),
  2:Object.freeze(['match_result_1x2','draw_no_bet','handicap_european','handicap_asian','double_chance_standard','same_match_builder','double_chance_combination'])
});
const ALL=Object.freeze([7,6,5,4,3,2].flatMap(d=>STAGES[d]));
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function validateCatalogue(registry){
 const ids=registry.families.map(f=>f.id);
 assert.equal(new Set(ids).size,ids.length,'duplicate registry family');
 assert.equal(new Set(ALL).size,ALL.length,'duplicate allocation');
 assert.deepEqual([...ALL].sort(),[...ids].sort(),'market registry and allocation drift');
 return ids.length;
}
function localDay(kickoff,now,zone){
 const k=Date.parse(kickoff);
 if(!Number.isFinite(k)||!Number.isFinite(now)||now>=k||!zone)return null;
 try{
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric'});
  const date=t=>{const p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day);};
  return 1+(date(k)-date(now))/86400000;
 }catch{return null;}
}
function identity(row) {
 const keys=['fixture_id','provider_fixture_id','competition_id','season','home_team_id','away_team_id','kickoff_at'];
 if(keys.some(k=>row[k]===null||row[k]===undefined||row[k]===''))return null;
 return sha(keys.map(k=>row[k]));
}
function eligible(row,now){
 const k=Date.parse(row.kickoff_at);
 if(!identity(row)||row.provider_status!=='NS'||row.result||row.fixture_change_hold||row.venue_assumption_changed||row.countdown_stage==='PRIVATE'||(row.current_kickoff_at&&Date.parse(row.current_kickoff_at)!==k)||!(k-now>60000))return null;
 // The caller must use the existing publisher's governed clock. An assumed
 // zone is accepted only if the existing publisher has already established it.
 if(!(row.venue_timezone_verified===true||row.venue_timezone_assumed===true))return null;
 const day=localDay(row.kickoff_at,now,row.venue_timezone);
 return Number.isInteger(day)&&day>=1&&day<=8?day:null;
}
function cumulative(day){
 if(!Number.isInteger(day)||day<1||day>8)return [];
 return day===1?[...ALL]:[7,6,5,4,3,2].filter(d=>d>=day).flatMap(d=>STAGES[d]);
}
function buildBootstrap(rows,now,expiresAt){
 assert(Number.isFinite(now)&&Number.isFinite(expiresAt)&&expiresAt>now,'bootstrap bounds');
 const entries=[];
 for(const row of rows){
  const day=eligible(row,now);
  if(day===null||day===8)continue;
  entries.push({revision:identity(row),fixture_id:row.fixture_id,day,kickoff_at:row.kickoff_at,days:[7,6,5,4,3,2].filter(d=>d>=day)});
 }
 entries.sort((a,b)=>Date.parse(a.kickoff_at)-Date.parse(b.kickoff_at)||a.fixture_id.localeCompare(b.fixture_id));
 assert.equal(new Set(entries.map(e=>e.revision)).size,entries.length,'duplicate fixture revision');
 const body={schema:VERSION,created_at:new Date(now).toISOString(),expires_at:new Date(expiresAt).toISOString(),entries};
 return {...body,sha256:sha(body)};
}
function verifyBootstrap(manifest){
 if(!manifest)return false;
 const {sha256,...body}=manifest;
 return body.schema===VERSION&&sha(body)===sha256&&Array.isArray(body.entries);
}
function taskPlan(row,now,receipts,manifest=null){
 const day=eligible(row,now);
 if(day===null||day===8)return [];
 const revision=identity(row);
 assert(Array.isArray(receipts),'receipt list required');
 const completed=new Set(receipts.filter(r=>r.revision===revision&&r.schema===VERSION&&r.verified===true).map(r=>r.stage));
 let bootstrap=[];
 if(manifest){
  assert(verifyBootstrap(manifest),'bootstrap manifest integrity');
  const entry=Date.parse(manifest.expires_at)>now&&manifest.entries.find(e=>e.revision===revision);
  if(entry)bootstrap=entry.days.filter(d=>d>=day);
 }
 const due=new Set([...bootstrap,...(day===1?[1]:[day])]);
 return [...due].sort((a,b)=>b-a).filter(d=>!completed.has(d)).map(d=>(
  {schema:VERSION,fixture_id:row.fixture_id,revision,stage:d,phase:d===1?'FINAL_LOCK':bootstrap.includes(d)?'BOOTSTRAP':'DAILY',families:d===1?[...ALL]:[...STAGES[d]],key:sha([VERSION,revision,d])}
 ));
}
function filterDueMarketFamilies(day,markets,allowed){
 assert(Array.isArray(allowed),'existing verified-family evidence required');
 const due=new Set(cumulative(day)),verified=new Set(allowed);
 return Object.fromEntries(Object.entries(markets||{}).filter(([family,rows])=>due.has(family)&&verified.has(family)&&Array.isArray(rows)&&rows.length>0));
}
// ACCA only: reject any Over 0.5 notation, also within a structured
// composite leg. Under 0.5 remains eligible for downstream native checks.
function bannedOverHalf(value){
 if(typeof value==='string'){
  let s=value.toUpperCase().replace(/,/g,'.').replace(/½/g,'.5');
  return /(?:^|[^A-Z0-9])(?:OVER|O)[_\s-]*(?:0[._]5|\.5)(?![0-9])/.test(s);
 }
 if(Array.isArray(value))return value.some(bannedOverHalf);
 if(value&&typeof value==='object'){
  const direction=String(value.direction??value.side??value.selection??value.outcome??'').toUpperCase();
  if(['OVER','O'].includes(direction)&&Number(value.line)===0.5)return true;
  return Object.values(value).some(bannedOverHalf);
 }
 return false;
}
function accaPreScreen(leg){
 if(!leg||typeof leg!=='object')return {eligible:false,reason:'INVALID_LEG'};
 if(bannedOverHalf(leg))return {eligible:false,reason:'OWNER_EXCLUSION_OVER_0_5'};
 // This is deliberately not an admission decision; native probability,
 // freshness, market availability, settlement, diversity and contradiction
 // validators still own final admission. Provisional is not a locked record.
 return {eligible:true,requiresNativeValidation:true};
}
function utcDay(kickoff,now){
 const k=Date.parse(kickoff);
 if(!Number.isFinite(k)||!Number.isFinite(now)||now>=k)return null;
 return 1+Math.floor(k/86400000)-Math.floor(now/86400000);
}
module.exports={utcDay,VERSION,STAGES,ALL,validateCatalogue,localDay,identity,eligible,cumulative,buildBootstrap,verifyBootstrap,taskPlan,filterDueMarketFamilies,bannedOverHalf,accaPreScreen};

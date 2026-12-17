'use strict';
const {utcDay}=require('./progressive-market-policy.cjs');
const retain=new Set(('fixture_id provider_fixture_id competition_id season competition competition_country competition_round home_team_id away_team_id home_team away_team kickoff_at current_kickoff_at provider_status venue_id venue_name venue_city venue_timezone venue_timezone_verified venue_assumption venue_assumption_changed schedule_details_observed_at source_observed_at source_sha256 scout_context home_away_form fixture_change_hold card_model_history_held').split(' '));
function allow(row,now){
 const kickoff=Date.parse(row.kickoff_at);
 if(kickoff<=now||row.result)return true;
 if(row.status!=='SAVED_PREMATCH')return true;
 const story=row.bible_v2?.daily_stories_v1?.[1];
 const commit=Date.parse(row.committed_at),decision=Date.parse(story?.decision_at);
 return row.provider_status==='NS'&&!row.fixture_change_hold&&!row.venue_assumption_changed&&
   utcDay(row.kickoff_at,now)===1&&utcDay(row.kickoff_at,commit)===1&&
   utcDay(row.kickoff_at,decision)===1&&decision<=now&&commit<=now&&
   kickoff-Math.max(commit,decision)>60000&&story?.state==='VERIFIED_FINAL'&&
   story.decision_sha256===row.prediction_record_sha256;
}
function apply(view,now){
 let withheld=0;
 view.fixtures=view.fixtures.map(row=>{
   if(allow(row,now))return row;
   withheld++;
   const kept=Object.fromEntries(Object.entries(row).filter(([key])=>retain.has(key)));
   const day=utcDay(row.current_kickoff_at||row.kickoff_at,now);
   return {...kept,status:'HELD',countdown_stage:day>=9?'PRIVATE':'EVIDENCE_REVIEW',
     hold_reason:'UTC_DAY1_RELEASE_REQUIRED',market_detail_available:false};
 });
 if(withheld&&view.counts){
   view.counts={...view.counts};
   for(const key of ['predictions','pending'])if(Number.isFinite(view.counts[key]))view.counts[key]-=withheld;
   for(const key of ['held','prediction_pipeline_held'])if(Number.isFinite(view.counts[key]))view.counts[key]+=withheld;
   const commits=view.fixtures.filter(row=>row.status==='SAVED_PREMATCH').map(row=>Date.parse(row.committed_at)).filter(Number.isFinite);
   if(commits.length)view.predictions_saved_at=new Date(Math.max(...commits)).toISOString();
   else delete view.predictions_saved_at;
 }
}
module.exports={allow,apply};

'use strict';
// Q11A is a review route. This module never changes probabilities, results or publication.
function q11aRoute(f, stage, now, receipt) {
  const id = x => /^[1-9][0-9]*$/.test(String(x)) && Number.isSafeInteger(+x);
  const time = x => typeof x==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(x) ? Date.parse(x) : NaN;
  const kickoff=time(f.current_kickoff_at||f.kickoff_at);
  const decision = (route, reason) => ({route, reason, fixture_id:f.fixture_id, kickoff, day:stage.day});
  if(stage.state==='PRIVATE'||stage.day>8)return decision('PRIVATE','STAGING');
  if(stage.state==='CLOSED'||f.result||f.locked===true||now>=kickoff)return decision('CLOSED','KEEP_RECORD');
  const pair=(a,b)=>[+a,+b].sort((x,y)=>x-y).join('/');
  const a=f.home_team_id,b=f.away_team_id;
  if(stage.state==='DECISION'||f.review_locked_at)return decision('CLOSED','KEEP_RECORD');
  if(!id(a)||!id(b)||+a===+b||!f.fixture_id||!id(f.competition_id)||!Number.isFinite(kickoff)||
     !Number.isInteger(stage.day)||stage.day<1||f.provider_status!=='NS'||f.fixture_change_hold||!Number.isFinite(now)||
     [f.home_team,f.away_team].some(x=>typeof x!=='string'||!x.trim()||/^(?:tbd|tbc|unknown|winner\b|loser\b)/i.test(x.trim()))||
     !(time(f.schedule_details_observed_at)<=now))return decision('PENDING','CHECK_FIXTURE');
  const unknown=()=>decision('Q11A','HISTORY_UNKNOWN');
  const r=receipt;
  if(!r||r.schema!=='scout-pair-review-v1'||r.fixture_id!==f.fixture_id||!r.reference||
     !r.scope||!id(r.home_id)||!id(r.away_id)||r.identity_verified!==true||pair(a,b)!==pair(r.home_id,r.away_id)||
     !r.revision||r.revision!==f.schedule_details_observed_at||r.kickoff!==new Date(kickoff).toISOString()||
     !['competitive','friendly'].includes(r.format)||!(time(r.as_of)<=now&&now<time(r.expires_at))||
     time(r.as_of)<time(r.revision)||!Array.isArray(r.matches)||r.disputed)return unknown();
  let invalid=false, friendly=false;
  for(const m of r.matches){
    if(!m||!id(m.id)||!id(m.home_id)||!id(m.away_id)||String(m.id)===String(f.provider_fixture_id)||m.id===f.fixture_id||
      m.verified!==true||!['competitive','friendly'].includes(m.format)||
      pair(m.home_id,m.away_id)!==pair(a,b)||!['FT','PEN','AET'].includes(m.status)||
      !(time(m.finished_at)<=time(r.as_of))){invalid=true;continue;}
    if(m.format==='competitive'||r.format==='friendly')return decision('Q11','PRIOR_MEETING');
    friendly=true;
  }
  if(invalid||r.complete!==true||r.search_success!==true||r.count!==r.matches.length||r.open_gaps!==false)return unknown();
  return decision('Q11A',friendly?'FIRST_COMPETITIVE_IN_SCOPE':'FIRST_IN_SCOPE');
}

module.exports={q11aRoute};
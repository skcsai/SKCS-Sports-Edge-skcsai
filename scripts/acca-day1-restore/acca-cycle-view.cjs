'use strict';
const native=require('./liveAccaPublication');
const D=Date.parse,hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function show(c,by,t){
 if(![6,12].includes(c?.leg_count)||c.legs?.length!==c.leg_count)return false;
 const {ticket_sha256,...body}=c;
 if(ticket_sha256!==native.digest(body)||!(D(c.generated_at)<=t))return false;
 return new Set(c.legs.map(l=>l.fixture_id)).size===c.leg_count&&c.legs.every(l=>{
  const f=by.get(l.fixture_id),p=f?.bible_v2?.daily_stories_v1?.[1],family=native.toSettlementLeg(l)?.family;
  if(!f||f.status!=='SAVED_PREMATCH'||f.result||f.provider_status!=='NS'||f.fixture_change_hold||f.venue_assumption_changed||f.card_model_history_held||!native.allowedLeague(f)||!native.allowedMarket(l.market)||!family||p?.presentation!=='customer-day1-v1'||p.state!=='VERIFIED_FINAL'||!hex(p.version_sha256)||!hex(p.decision_sha256)||p.decision_sha256!==l.prediction_record_sha256||p.decision_sha256!==f.prediction_record_sha256||l.kickoff_at!==f.kickoff_at||!(D(f.kickoff_at)-t>60000&&D(p.decision_at)<=D(c.generated_at)&&D(p.at)<=t)||!Number.isFinite(l.probability_pct)||l.probability_pct<75||l.probability_pct>97)return false;
  if(family==='match_result_1x2')return f.outcome_probabilities_pct?.[l.selection]===l.probability_pct;
  if(family==='double_chance_standard'){
   const keys={ '1X':['home_win','draw'],'12':['home_win','away_win'],'X2':['draw','away_win']}[native.toSettlementLeg(l).code];
   return !!keys&&Math.round(keys.reduce((s,k)=>s+f.outcome_probabilities_pct?.[k],0)*100)/100===l.probability_pct;
  }
  return Array.isArray(p.verified_families)&&p.verified_families.includes(family==='acca_draw_no_bet'?'draw_no_bet':family);
 });
}
module.exports=function project(view,t){
 const w=view.current_cycle_acca;
 delete view.current_cycle_acca;
 if(!view.accumulators)return;
 const p=w?.publication, now=D(p?.generated_at), limit=D(w?.valid_until);
 const sane=w?.schema==='skcs-current-cycle-acca-v1'&&w.source==='DAY1_LOCKED_RECORDS'&&now<=t&&t<limit&&limit<=now+300000&&p?.selection_policy===native.ACCA_POLICY&&Array.isArray(p.cards);
 const b=new Map(view.fixtures.map(f=>[f.fixture_id,f]));
 const used=new Set(),cards=[];
 if(sane)for(const c of p.cards){
  if(!show(c,b,t)||c.legs.some(l=>used.has(l.fixture_id))||cards.filter(r=>r.leg_count===c.leg_count).length>=native.ACCA_TARGETS[c.leg_count])continue;
  cards.push(c);for(const l of c.legs)used.add(l.fixture_id);
 }
 const a=view.accumulators;
 view.accumulators={...a,cards,eligible_fixtures:sane?p.eligible_fixtures:0,checked_until:sane?w.valid_until:null,diagnostics:sane?p.diagnostics:{},market_counts:sane?w.signals:{},note:'Only verified match-day selections can enter active tickets.'};
};
module.exports.show=show;


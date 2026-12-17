'use strict';
const A=require('node:assert/strict'), crypto=require('node:crypto');
const P=require('./progressive-market-policy.cjs'), B=require('./progressive-bootstrap.cjs'), E=require('./progressive-acca-eligibility.cjs');
const S='skcs-progressive-acca-',rule='PROGRESSIVE_ARCHIVE_VERIFIED_V2',targets=Object.freeze({6:6,12:4});
const H=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const D=Date.parse, sha=x=>/^[a-f0-9]{64}$/.test(x||''), iso=t=>new Date(t).toISOString();
const seal=(o,key)=>({...o,[key]:H(o)});
function sealed(o,key){if(!o||typeof o!=='object')return false;const {[key]:h,...b}=o;return sha(h)&&h===H(b);}
const named=(o)=>Object.fromEntries(Object.entries(o||{}).filter(([k])=>P.ALL.includes(k)));
const groups={
 match_result_1x2:'result',double_chance_standard:'double_chance',draw_no_bet:'draw_no_bet',
 total_goals:'totals',exact_total_goals:'totals',goal_range:'totals',correct_score:'scoreline',team_total_goals:'team_goals',team_to_score:'team_goals',clean_sheet:'team_goals',win_to_nil:'team_goals',btts:'btts',winning_margin:'handicap',handicap_asian:'handicap',handicap_european:'handicap',same_match_builder:'combo',double_chance_combination:'combo',
 half_result:'half_markets',half_total_goals:'half_markets',half_btts:'half_markets',team_win_either_half:'half_markets',team_to_score_first:'first_score',
 corners_total:'corners',corners_team:'corners',corners_range:'corners',corners_most:'corners',corners_handicap:'corners',
 cards_total:'cards',cards_team:'cards',cards_most:'cards',red_card:'cards',booking_points:'cards',penalty_awarded:'penalty',
 player_goal:'player',player_assist:'player',player_shots:'player',player_shots_on_target:'player',player_passes:'player',player_tackles:'player',player_fouls:'player',player_card:'player',goalkeeper_saves:'player'
};
function source(f,ref,now,review){
 const day=P.eligible(f,now), revision=P.identity(f);
 if(!revision||!ref||f.card_model_history_held===true)return null;
 if(ref.type==='PROVISIONAL'&&day>=2&&day<=7){
  const r=ref.receipt;
  if(!B.verifyReceipt(r,f,now)||r.status!=='PROVISIONAL'||r.stage<day||Object.keys(r.market_probabilities).length!==r.verified_families.length)return null;
  return {type:ref.type,revision,day,stage:r.stage,source_sha256:r.receipt_sha256,observed_at:r.observed_at,recorded_at:r.recorded_at,markets:named(r.market_probabilities)};
 }
 if(ref.type!=='FINAL'||day!==1||typeof review?.validate!=='function')return null;
 const r=ref.receipt, f0=ref.original||f, proof=review.validate(f0,r,ref.lock,ref.legacy===true,now);
 if(proof.reason!==null||proof.record_sha256!==r.sha256||proof.lock_sha256!==ref.lock.digest||
    !sha(r.sha256)||!sha(proof.lock_sha256)||!(D(r.committed_at)<=now&&now<D(f.kickoff_at)-60000)||P.identity(f0)!==revision)return null;
 const p=r.row?.outcome_probabilities_pct, n=[p?.home_win,p?.draw,p?.away_win];
 if(!n.every(x=>Number.isFinite(x)&&x>=0&&x<=100)||Math.abs(n.reduce((a,b)=>a+b)-100)>.03)return null;
 const markets=Object.fromEntries(Object.entries(named(r.row.market_probabilities)).filter(([k])=>proof.allowed.includes(k)));
 const round=x=>Math.round(x*100)/100;
 markets.match_result_1x2=[['HOME',n[0],f.home_team+' win'],['DRAW',n[1],'Draw'],['AWAY',n[2],f.away_team+' win']].map(([code,probability_pct,label])=>({code,probability_pct,label}));
 markets.double_chance_standard=[['1X',n[0]+n[1],'Home or draw'],['X2',n[1]+n[2],'Draw or away'],['12',n[0]+n[2],'Home or away']].map(([code,v,label])=>({code,probability_pct:round(v),label}));
 return {type:ref.type,revision,day,stage:1,source_sha256:r.sha256,lock_sha256:proof.lock_sha256,observed_at:r.committed_at,recorded_at:r.persisted_at,markets};
}
function offer(f,s,family,now,o){
 if(!o||!sealed(o,'offer_sha256')||o.schema!==S+'availability-v2'||o.revision!==P.identity(f)||o.fixture_id!==f.fixture_id||
    o.family!==family||o.selection!==s.code||o.status!=='AVAILABLE'||typeof o.bookmaker_id!=='string'||!o.bookmaker_id||
    !sha(o.archive_sha256)||!(D(o.observed_at)<=now&&now<D(o.expires_at)&&D(o.expires_at)<=D(f.kickoff_at)))return null;
 return o;
}
function pool({entries,now,native,review,offerFor,checkContradiction}){
 A.equal(typeof offerFor,'function');A.equal(typeof checkContradiction,'function');
 const out=[], held={};const note=k=>held[k]=(held[k]||0)+1;
 for(const {fixture:f,refs} of entries){
  if(!f.home_team||!f.away_team)continue;
  const ss=refs.map(r=>source(f,r,now,review)).filter(Boolean).sort((a,b)=>D(b.recorded_at)-D(a.recorded_at)||a.source_sha256.localeCompare(b.source_sha256));
  const stages=new Set();
  for(const p of ss){
   if(stages.has(p.stage))continue;stages.add(p.stage);
   for(const [family,rows] of Object.entries(p.markets)){
    if(!Array.isArray(rows)||new Set(rows.map(m=>m.code)).size!==rows.length)continue;
    for(const m of rows){
     if(!Number.isFinite(m.probability_pct)||m.probability_pct<75||m.probability_pct>97){note('CONFIDENCE');continue;}
     if(P.bannedOverHalf(m)||P.bannedOverHalf(m.code)){note('OWNER_OVER_0_5');continue;}
     if(!E.settlementSpec(family,m.code,native)){note('SETTLEMENT_VARIANT');continue;}
     if(checkContradiction(f,p,family,m)!==true){note('CONTRADICTION_UNVERIFIED');continue;}
     const offers=offerFor(f,family,m.code)||[];
     for(const o0 of offers){
      const o=offer(f,m,family,now,o0);if(!o){note('AVAILABILITY');continue;}
      out.push({fixture_id:f.fixture_id,revision:p.revision,source_type:p.type,source_stage:p.stage,source_receipt_sha256:p.source_sha256,
       source_observed_at:p.observed_at,source_recorded_at:p.recorded_at,...(p.lock_sha256?{final_lock_sha256:p.lock_sha256}:{}),
       offer_sha256:o.offer_sha256,bookmaker_id:o.bookmaker_id,home_team_id:f.home_team_id,away_team_id:f.away_team_id,
       home_team:f.home_team,away_team:f.away_team,competition:String(f.competition_id),kickoff_at:f.kickoff_at,
       family,selection:m.code,label:String(m.label||m.code),probability_pct:m.probability_pct});
     }
     if(!offers.length)note('AVAILABILITY_UNVERIFIED');
    }
   }
  }
 }
 return {legs:out,held};
}
const id=l=>H(l), group=l=>groups[l.family];
function caps(engine,size,g){
 // Existing positive category caps stay. A former zero-family ban must
 // not veto an otherwise supported selection under the owner's new policy.
 return engine.getFamilyCaps(size)[g]||1;
}
function teamIds(l){return [String(l.home_team_id),String(l.away_team_id)];}
function week(engine,l){return engine.getWeekKey(new Date(l.kickoff_at));}
const form=l=>({...l,kickoff:l.kickoff_at});
function freshState(){return {fixtures:new Set(),teams:new Set(),weekly:new Map()};}
function canAdd(engine,size,l,legs,state){
 const g=group(l);if(!g||state.fixtures.has(l.fixture_id)||legs.some(x=>x.fixture_id===l.fixture_id)||
  !engine.weeklyTeamLock([form(l)],state.weekly).valid||teamIds(l).some(t=>state.teams.has(week(engine,l)+'|'+t)||legs.some(x=>teamIds(x).includes(t))))return false;
 const gCount=legs.filter(x=>group(x)===g).length;
 const special6=size===6&&['cards','corners'].includes(g)&&legs.some(x=>['cards','corners'].includes(group(x)));
 return !special6&&gCount<caps(engine,size,g);
}
function reserve(engine,legs,state){
 for(const l of legs){state.fixtures.add(l.fixture_id);for(const t of teamIds(l))state.teams.add(week(engine,l)+'|'+t);engine.lockTeamsForWeek(form(l),state.weekly);}
}
const conf=l=>({confidence:l.probability_pct,family:group(l)});
function diversity(engine,legs){return engine.validateMarketDiversity(legs.map(conf));}
function math(engine,legs){return {compound_probability_pct:engine.calculateCardProbability(legs.map(conf)),average_leg_confidence_pct:engine.calculateAverageLegConfidence(legs.map(conf))};}
function seek(engine,size,options,state){
 // Rotate across category queues to avoid large populations of a single
 // market exhausting the bounded search; no forced ticket on exhaustion.
 const p=options.filter(l=>canAdd(engine,size,l,[],state)).sort((a,b)=>b.probability_pct-a.probability_pct||a.kickoff_at.localeCompare(b.kickoff_at)||id(a).localeCompare(id(b)));
 const gm=new Map();
 for(const l of p){const g=group(l);const m=gm.get(g)||new Map();if(!m.has(l.fixture_id))m.set(l.fixture_id,l);gm.set(g,m);}
 const queues=[...gm.values()].map(m=>[...m.values()].slice(0,48)); const take=[];
 for(let i=0;i<48;i++)for(const q of queues)if(q[i])take.push(q[i]);
 let budget=90000;
 function pick(from,legs){
  if(--budget<0)return null;
  if(legs.length===size)return diversity(engine,legs)?legs:null;
  if(take.length-from<size-legs.length)return null;
  for(let i=from;i<take.length&&budget>0;i++){
   const l=take[i];if(canAdd(engine,size,l,legs,state)){const hit=pick(i+1,[...legs,l]);if(hit)return hit;}
  }
  return null;
 }
 return pick(0,[]);
}
function ticket(size,legs,engine,now){
 return seal({schema_version:S+'ticket-v2',leg_count:size,generated_at:iso(now),bookmaker_id:legs[0].bookmaker_id,legs,
   ...math(engine,legs),probability_basis:'MODEL_INDEPENDENCE_ASSUMPTION'},'ticket_sha256');
}
function topology(c,engine,state){
 A(sealed(c,'ticket_sha256')&&c.schema_version===S+'ticket-v2'&&[6,12].includes(c.leg_count)&&c.legs.length===c.leg_count,'ticket integrity');
 const legs=[];for(const l of c.legs){
  A(l.bookmaker_id===c.bookmaker_id&&l.probability_pct>=75&&l.probability_pct<=97&&!P.bannedOverHalf(l.selection)&&!P.bannedOverHalf(l.label)&&
    D(c.generated_at)<D(l.kickoff_at)-60000&&D(l.source_recorded_at)<=D(c.generated_at)&&canAdd(engine,c.leg_count,l,legs,state),'leg or ticket constraints');
  legs.push(l);
 }
 A(diversity(engine,legs),'ticket diversity');const m=math(engine,legs);
 A(m.compound_probability_pct===c.compound_probability_pct&&m.average_leg_confidence_pct===c.average_leg_confidence_pct,'ticket probability');
 return c;
}
function build({engine,now,previous,legacyCards=[],...options}){
 const p=pool({...options,now}), available=new Set(p.legs.map(id)), byShop=new Map();
 for(const l of p.legs){if(!byShop.has(l.bookmaker_id))byShop.set(l.bookmaker_id,[]);byShop.get(l.bookmaker_id).push(l);}
 const keep=freshState(), created=[], active=[];
 const old=previous===undefined?[]:previous.cards;
 if(previous!==undefined)A(sealed(previous,'state_sha256')&&previous.schema_version===S+'state-v2','state integrity');
 // Preserved legacy tickets reserve matches/teams without modification.
 const fixtures=new Map(options.entries.map(({fixture:f})=>[f.fixture_id,f]));
 for(const c of legacyCards)reserve(engine,c.legs.map(l=>({...l,home_team_id:fixtures.get(l.fixture_id)?.home_team_id??'legacy:'+l.home_team,away_team_id:fixtures.get(l.fixture_id)?.away_team_id??'legacy:'+l.away_team})),keep);
 for(const c of old){
  A(sealed(c,'ticket_sha256'),'archive integrity');
  // Do not reissue fixtures that already appeared on an archived card.
  if(!c.legs.every(l=>available.has(id(l)))||D(c.generated_at)>now){reserve(engine,c.legs,keep);continue;}
  topology(c,engine,keep);reserve(engine,c.legs,keep);active.push(c);
 }
 const diagnostics={};
 for(const size of [6,12]){
  for(let x=active.filter(c=>c.leg_count===size).length;x<targets[size];x++){
   let best=null;
   for(const opts of byShop.values()){
    const found=seek(engine,size,opts,keep);
    if(found&&(!best||math(engine,found).compound_probability_pct>math(engine,best).compound_probability_pct))best=found;
   }
   if(!best)break;
   const c=ticket(size,best,engine,now);topology(c,engine,keep);reserve(engine,best,keep);active.push(c);created.push(c);
  }
  diagnostics[size]={target:targets[size],active:active.filter(c=>c.leg_count===size).length};
 }
 const publication=seal({schema_version:S+'publication-v2',selection_policy:rule,generated_at:iso(now),targets,cards:active,
  note:'Market availability is fixture and bookmaker specific. Model ticket probability assumes independence.',diagnostics},'publication_sha256');
 const state=seal({schema_version:S+'state-v2',cards:[...old,...created]},'state_sha256');
 return {state,publication,created,held:p.held};
}
function validatePublication(pub,{engine,now,...options}){
 A(sealed(pub,'publication_sha256')&&pub.schema_version===S+'publication-v2'&&pub.selection_policy===rule&&D(pub.generated_at)<=now,'publication integrity');
 A.deepEqual(pub.targets,targets);const p=pool({...options,now}), usable=new Set(p.legs.map(id)), state=freshState();
 for(const size of [6,12])A(pub.cards.filter(c=>c.leg_count===size).length<=targets[size],'ticket cap');
 for(const c of pub.cards){
  A(c.legs.every(l=>usable.has(id(l))),'leg receipt or availability changed');
  topology(c,engine,state);reserve(engine,c.legs,state);
 }
 return pub;
}
async function grade(c,{engine,native,review,sourceBySha,resultFor,verifyResult,now}){
 topology(c,engine,freshState());
 const legs=[];
 for(const l of c.legs){
  const r=await sourceBySha(l.source_receipt_sha256,l.fixture_id,l.revision);
  const at=D(c.generated_at), p=r&&source(r.fixture,r.ref,at,review);
  const m=p?.markets[l.family]?.find(m=>m.code===l.selection);
  A(p?.source_sha256===l.source_receipt_sha256&&p?.revision===l.revision&&p?.type===l.source_type&&p?.stage===l.source_stage&&
    p?.lock_sha256===l.final_lock_sha256&&p?.recorded_at===l.source_recorded_at&&p?.observed_at===l.source_observed_at&&
    r.fixture?.fixture_id===l.fixture_id&&m?.probability_pct===l.probability_pct&&String(m?.label||m?.code)===l.label,
    'original selection receipt changed');
  const outcome=await resultFor(l.fixture_id);
  if(!outcome||verifyResult(outcome,l,now)!==true||outcome.fixture_id!==l.fixture_id||outcome.revision!==l.revision||
   !(D(outcome.observed_at)>=D(l.kickoff_at)&&D(outcome.observed_at)<=now)||!sha(outcome.result_sha256)){
   legs.push({fixture_id:l.fixture_id,status:'UNSETTLED',source_receipt_sha256:l.source_receipt_sha256,result_sha256:null});continue;
  }
  const status=E.settle({family:l.family,code:l.selection},outcome.evidence,native);
  A(['WIN','LOSS','PUSH','UNSETTLED'].includes(status),'native settlement status unknown');
  legs.push({fixture_id:l.fixture_id,status,source_receipt_sha256:l.source_receipt_sha256,result_sha256:outcome.result_sha256});
 }
 const statuses=legs.map(l=>l.status),status=statuses.includes('LOSS')?'LOSS':statuses.includes('UNSETTLED')?'UNSETTLED':statuses.every(s=>s==='PUSH')?'PUSH':'WIN';
 return seal({schema_version:S+'grade-v2',ticket_sha256:c.ticket_sha256,graded_at:iso(now),status,
   live_legs:statuses.filter(s=>s!=='PUSH').length,refund_legs:statuses.filter(s=>s==='PUSH').length,legs},'grade_sha256');
}
module.exports={targets,groups,source,pool,build,validatePublication,grade,seal,sealed};

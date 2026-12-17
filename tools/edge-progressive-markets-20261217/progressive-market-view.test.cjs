'use strict';
const A=require('node:assert/strict'),test=require('node:test'),P=require('./progressive-market-policy.cjs'),V=require('./progressive-market-view.cjs'),fs=require('node:fs'),vm=require('node:vm');
const kickoff='2026-12-23T18:00:00.000Z',now=Date.parse('2026-12-17T17:00:00.000Z'),hash='a'.repeat(64);
const make=()=>{
 const r={fixture_id:'CANARY:API_SPORTS_FOOTBALL:323:2026:1642222',provider_fixture_id:1642222,competition_id:323,season:2026,home_team_id:11,away_team_id:22,kickoff_at:kickoff,provider_status:'NS',venue_timezone:'Europe/London',venue_timezone_verified:true,status:'HELD'};
 r.progressive_markets_v1={schema:'skcs-progressive-public-v1',fixture_id:r.fixture_id,revision:P.identity(r),stage:7,stages:[{stage:7,recorded_at:'2026-12-17T16:00:00.000Z',receipt_sha256:hash}],market_probabilities:{total_goals:[{code:'O2.5',label:'Over 2.5',probability_pct:73.1}],corners_total:[{code:'O9.5',label:'Over 9.5',probability_pct:65}]}};
 return r;
};
test('Day 7 shows verified goals and strips early corners',()=>{
 const r=make(),p=V.view(r,now);
 A.deepEqual(Object.keys(p.market_probabilities),['total_goals']);
 A.equal(p.market_probabilities.total_goals[0].probability_pct,73.1);
});
test('Day 6 accumulates Day 7 and verified Day 6 receipts only',()=>{
 const r=make(),p=r.progressive_markets_v1;
 p.stage=6;p.stages.push({stage:6,recorded_at:'2026-12-18T01:00:00.000Z',receipt_sha256:'b'.repeat(64)});
 A.equal(V.view(r,now),undefined);
 A.deepEqual(Object.keys(V.view(r,now+86400000).market_probabilities),['total_goals','corners_total']);
});
test('Previously reviewed families survive subsequent local days, not Day 1',()=>{
 const r=make();
 A.deepEqual(Object.keys(V.view(r,now+3*86400000).market_probabilities),['total_goals']);
 A.equal(V.view(r,now+6*86400000),undefined);
 A.equal(V.view(r,Date.parse(kickoff)-60000),undefined);
 A.equal(V.view(r,Date.parse(kickoff)),undefined);
 A.equal(V.view(r,now-86400000),undefined);
});
test('Day 2 1X2 lives only in separate provisional contract',()=>{
 const r=make(),p=r.progressive_markets_v1;
 p.stage=2;p.stages.push({stage:2,recorded_at:'2026-12-22T01:00:00.000Z',receipt_sha256:'b'.repeat(64)});
 p.market_probabilities.match_result_1x2=[{code:'HOME',label:'Home win',probability_pct:65},{code:'DRAW',label:'Draw',probability_pct:21},{code:'AWAY',label:'Away win',probability_pct:14}];
 const f={...r};V.attach([f],[r],now+5*86400000);
 A.deepEqual(Object.keys(f.progressive_markets_v1.market_probabilities),['total_goals','match_result_1x2']);
 A.equal(f.status,'HELD');A.equal(f.prediction_record_sha256,undefined);A.equal(f.outcome_probabilities_pct,undefined);
});
test('Changed fixture or invalid age/proof cannot appear',()=>{
 const r=make();
 for(const mutation of [
  {provider_status:'LIVE'}, {result:{}}, {venue_assumption_changed:true}, {fixture_change_hold:true}, {current_kickoff_at:'2026-12-24T12:00:00Z'}, {home_team_id:99},
 ])A.equal(V.view({...r,...mutation},now),undefined);
 r.progressive_markets_v1.stages[0].recorded_at='2026-12-17T18:00:00.000Z';
 A.equal(V.view(r,now),undefined);
});
test('Attach after cycle does not touch sealed result or historic grade',()=>{
 const r=make(),f={...r, prediction_record_sha256:hash, outcome_probabilities_pct:{home_win:30,draw:30,away_win:40}, result:{is_correct:true}};
 V.attach([f],[f],now+7*86400000);
 A.equal(f.prediction_record_sha256,hash);A.deepEqual(f.result,{is_correct:true});A.equal(f.progressive_markets_v1,undefined);
});
test('Actual patched client renders provisional markets, never a final pick caption',()=>{
 const src=fs.readFileSync('sports-match-hub-evidence.js','utf8');
 const part=src.slice(src.indexOf('  function progressiveFor'),src.indexOf('  function publishedMarkets'));
 const raw=x=>JSON.stringify(x);
 function node(tag,t='',c=''){return {tag,t,c,childNodes:[],append(...nodes){this.childNodes.push(...nodes)},appendChild(x){this.append(x)},setAttribute(){}}}
 const ctx={node,marketRegistry:{families:[{id:'total_goals',label:'Total Goals'}]},marketProbabilityCard:(c,l,p)=>node('card',l+' '+p),selectionLabel:(_,c)=>c};
 const calendar=src.slice(src.indexOf('  function utcDateSerial'),src.indexOf('var bibleReviewBank='));
 const kickoffFn=src.match(/function fixtureKickoff\(f\)\{[^\n]+\}/)[0];
 vm.createContext(ctx);
 vm.runInContext(kickoffFn+'\n'+calendar+part+';this.x={reviewStage,progressiveFor,renderProgressiveMarkets};',ctx);
 const {reviewStage,progressiveFor,renderProgressiveMarkets}=ctx.x;
 const r=make();r.progressive_markets_v1=V.view(r,now);
 const info=reviewStage(r,now);
 A.equal(info.day,7);
 const p=progressiveFor(r,info,now);A.ok(p);const out=raw(renderProgressiveMarkets(r,p));
 const groups=vm.runInContext('marketReview',ctx);
 for(const day of [7,6,5,4,3,2]){
  const review=groups({publisher:true,day},p,P.STAGES);
  A.deepEqual(review.assigned,P.STAGES[day]);
  A.equal(review.available.length,day===7?1:0);
  A.equal(review.earlier.length,day===7?0:1);
 }
 const corners=groups({publisher:true,day:6},p,P.STAGES);
 const ordered=raw(renderProgressiveMarkets(r,p,corners));
 A.match(ordered,/awaiting verified estimate/);
 A.ok(ordered.indexOf('Available from earlier reviews')<ordered.indexOf('Over 2.5 73.1'));
 A.match(out,/Provisional market estimates/);A.match(out,/Over 2.5 73.1/);
 A.doesNotMatch(out,/Corners|Final Outcome:|Match Outlook:/);
 for(const [fixture,at] of [
  [{...r,provider_status:'LIVE'},now],
  [{...r,fixture_change_hold:true},now],
  [r,now-86400000],
  [r,now+6*86400000],
  [r,Date.parse(kickoff)-60000],
  [r,Date.parse(kickoff)],
 ])A.equal(progressiveFor(fixture,reviewStage(fixture,at),at),null);
 const late=Date.parse('2026-12-17T23:30:00Z');
 const londonDay=reviewStage(r,late),sastDay=reviewStage({...r,venue_timezone:'Africa/Johannesburg'},late);
 A.equal(londonDay.day,7);
 A.equal(sastDay.day,7);
 A.ok(progressiveFor(r,sastDay,late));
 const earlierDay={...r,kickoff_at:'2026-12-24T18:00:00Z'};
 A.equal(reviewStage(earlierDay,late).day,8);
 A.equal(progressiveFor(earlierDay,reviewStage(earlierDay,late),late),null);
 const tomorrow=late+86400000;
 A.equal(reviewStage(r,tomorrow).day,6);
 A.ok(progressiveFor(r,reviewStage(r,tomorrow),tomorrow));
 A.equal(progressiveFor({...r,progressive_markets_v1:{...p,stage:5}},reviewStage(r,tomorrow),tomorrow),null);
});
test('The current daily update uses the fixture review day when its saved title disagrees',()=>{
 const src=fs.readFileSync('sports-match-hub-evidence.js','utf8');
 const review=src.slice(src.indexOf('function renderReview'),src.indexOf('  function stageFor'));
 function node(tag,textContent=''){
  return {tag,textContent,dataset:{},children:[],
   appendChild(child){this.children.push(child);},
   querySelector(tag){return this.children.find(child=>child.tag===tag);}
  };
 }
 const storyNow=now+5*86400000;
 const ctx={node,utcDateSerial:value=>Math.floor(value/86400000),Date:class extends Date{static now(){return storyNow;}},
  dayStory:()=>({title:'Local Day 2',body:[]}),fmt:x=>x,showFinalOutcome:()=>false,renderHomeAwayForm:()=>{}};
 vm.createContext(ctx);
 vm.runInContext(review+';this.render=renderReview;',ctx);
 const box=node('article'),r=make();
 r.bible_v2={daily_stories_v1:{
  2:{day:2,title:'Local Day 3: Current narrative',date_basis:'UTC_REVIEW_DATE',facts:['Current facts'],at:new Date(storyNow-1000).toISOString()},
  3:{day:3,title:'Day 3: Earlier narrative',date_basis:'UTC_REVIEW_DATE',facts:['Earlier facts'],at:new Date(storyNow-86400000).toISOString()}
 }};
 ctx.render(box,r,{day:2,state:'PROVISIONAL'});
 const area=box.children[0];
 A.equal(area.dataset.reviewStage,'day-2');
 A.equal(area.querySelector('h4').textContent,'Day 2: Current narrative');
 A.equal(area.querySelector('details').querySelector('h5').textContent,'Review Day 3: Earlier narrative');
});
test('Actual API route serves progressive list and detail from one signed snapshot load',async()=>{
 const raw=make(),calls=[];const api=fs.readFileSync('nations-league.js','utf8');
 const load=(path)=>{
  if(path==='../auth/me')return ()=>{};
  if(path==='../../lib/nationsLeagueWebsiteSnapshot')return {createEvidenceHandler:(_,handler)=>handler};
  if(path==='../../lib/nationsLeagueMarketWebsiteProjection')return {};
  if(path==='../../lib/azurePrivateBlob')return {readPrivateBlob:async args=>{calls.push(args.blob);return Buffer.from('mock signed snapshot');}};
  if(path==='../../lib/sameMatchOfferEngine')return {customerSameMatchOffers:()=>null};
  if(path==='../../backend/services/soccerLiveSmbPublication')return {selectCustomerSavedOffers:()=>({})};
  if(path==='../../lib/footballFixtureEligibility')return {fixtureReviewHold:()=>null};
  if(path==='../../lib/footballPublicationView')return {publicationView:()=>({})};
  if(path==='../../lib/edge-cycle.cjs')return view=>{view.fixtures=view.fixtures.map(({progressive_markets_v1,...r})=>r);};
  if(path==='../../lib/acca-cycle-view.cjs')return ()=>{};
  if(path==='../../lib/progressive-market-view.cjs')return V;
  if(path==='../../lib/utc-release-view.cjs')return require('./utc-release-view.cjs');
  if(path==='../../lib/progressive-market-policy.cjs')return P;
  if(path==='../../lib/soccerLiveWebsite')return {loadLiveSnapshot:()=>({schema_version:'soccer-live-run-v1',fixtures:[raw],view_sha256:hash}),digest:x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex')};
  throw Error('Unexpected '+path);
 };
 const module={exports:null};
 const env={SOCCER_LIVE_RUN_BLOB:'Live/SOCCER-LIVE-RUN-001/latest.json'};
 const date=class extends Date{static now(){return now;}};
 vm.runInNewContext(api,{require:load,module,process:{env},Date:date,Buffer,JSON});
 for(const query of [{},{fixture_id:raw.fixture_id}]){
  const body=await module.exports({query}),r=body.fixtures[0];
  A.equal(body.source_view_sha256,hash);
  A.deepEqual(body.progressive_market_groups_v1,P.STAGES);
  A.equal(r.progressive_markets_v1.market_probabilities.total_goals[0].code,'O2.5');
  A.equal(r.status,'HELD');A.equal(r.prediction_record_sha256,undefined);
 }
 A.equal(calls.length,2);A.ok(calls.every(x=>x===env.SOCCER_LIVE_RUN_BLOB));
});

test('An Indonesia venue-day final is hidden from the live payload before UTC midnight and remains on hold until a valid UTC lock',()=>{
 const guard=require('./utc-release-view.cjs');
 const r={fixture_id:'PSS',provider_status:'NS',status:'SAVED_PREMATCH',venue_timezone:'Asia/Jakarta',
  kickoff_at:'2026-12-18T08:30:00.000Z',committed_at:'2026-12-17T17:01:13.000Z',
  prediction_record_sha256:hash,prediction:'Home',outcome_probabilities_pct:{home_win:47.22},
  bible_v2:{daily_stories_v1:{1:{state:'VERIFIED_FINAL',decision_at:'2026-12-17T17:01:13.000Z',decision_sha256:hash}}}};
 const before=Date.parse('2026-12-17T21:00Z'),after=Date.parse('2026-12-18T03:00Z');
 A.equal(P.utcDay(r.kickoff_at,before),2); A.equal(P.utcDay(r.kickoff_at,after),1);
 A.equal(guard.allow(r,before),false); A.equal(guard.allow(r,after),false);
 const view={fixtures:[r]};guard.apply(view,before);
 A.equal(view.fixtures[0].status,'HELD');
 A.equal(view.fixtures[0].prediction,undefined);
 A.equal(view.fixtures[0].bible_v2,undefined);
 A.equal(r.status,'SAVED_PREMATCH');
 const at='2026-12-18T00:05:00Z';
 const valid={...r,committed_at:at,bible_v2:{daily_stories_v1:{1:{...r.bible_v2.daily_stories_v1[1],decision_at:at}}}};
 A.equal(guard.allow(valid,after),true);
 A.equal(guard.allow({...r,result:{is_correct:true}},Date.parse('2026-12-18T13:00Z')),true);
});

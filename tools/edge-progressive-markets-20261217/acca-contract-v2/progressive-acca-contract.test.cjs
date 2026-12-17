'use strict';
const A=require('node:assert/strict'), test=require('node:test'), C=require('./progressive-acca-contract.cjs'), P=require('./progressive-market-policy.cjs'), B=require('./progressive-bootstrap.cjs');
const engine=require('./app/governance/skcs-ops-reliability/edge-contract/backend/utils/insightEngine.js');
const native=require('./pinned-soccerLiveSettlement.js');
const now=Date.parse('2026-12-17T15:00:00Z');
const nowIso=new Date(now).toISOString();
const a='a'.repeat(64), b='b'.repeat(64), c='c'.repeat(64);
const entries=[], sources=new Map(), offers=new Map();
const sample={
 total_goals:'U4.5',btts:'NO',correct_score:'2-0',team_total_goals:'HOME_O1.5',winning_margin:'HOME_1_2',
 corners_total:'O8.5',cards_total:'U4.5',half_result:'FIRST_DRAW',team_to_score_first:'HOME',player_goal:'P23_ANYTIME',
 penalty_awarded:'MATCH_NO',match_result_1x2:'HOME',double_chance_standard:'1X',draw_no_bet:'HOME_WIN',same_match_builder:'HOME_U4.5'
};
function make(family,code,i,bookmaker='BOOK-A',probability_pct=85){
 const f={fixture_id:'CANARY:API_SPORTS_FOOTBALL:39:2026:'+i,provider_fixture_id:i,competition_id:39,season:2026,
   home_team_id:2*i,away_team_id:2*i+1,home_team:'Home '+i,away_team:'Away '+i,kickoff_at:'2026-12-18T18:00:00Z',
   provider_status:'NS',venue_timezone:'Africa/Johannesburg',venue_timezone_verified:true};
 const stage=Object.keys(P.STAGES).map(Number).find(d=>P.STAGES[d].includes(family));
 const task=P.taskPlan(f,now,[],P.buildBootstrap([f],now,Date.parse('2026-12-17T22:00:00Z'))).find(t=>t.stage===stage);
 const r=B.groupReceipt(task,f,{fixture_id:f.fixture_id,revision:P.identity(f),evidence_sha256:a,observed_at:nowIso,
    provider_requests:0,allowed:[family],market_probabilities:{[family]:[{code,probability_pct,label:code}]}},now);
 const ref={type:'PROVISIONAL',receipt:r}, e={fixture:f,refs:[ref]};sources.set(r.receipt_sha256,{fixture:f,ref});
 const o=C.seal({schema:'skcs-progressive-acca-availability-v2',archive_sha256:b,revision:P.identity(f),fixture_id:f.fixture_id,
   family,selection:code,status:'AVAILABLE',bookmaker_id:bookmaker,observed_at:nowIso,expires_at:'2026-12-17T16:00:00Z'},'offer_sha256');
 offers.set(f.fixture_id+'|'+family+'|'+code,[o]);return e;
}
for(let n=0;n<8;n++)for(const [family,code] of Object.entries(sample))entries.push(make(family,code,1+entries.length));
const offerFor=(f,family,code)=>offers.get(f.fixture_id+'|'+family+'|'+code)||[];
const opts={entries,engine,native,now,offerFor,checkContradiction:()=>true};
test('all 42 families mapped to diversity groups without market-family bans',()=>A.deepEqual(Object.keys(C.groups).sort(),[...P.ALL].sort()));
test('rehearses full 6- and 12-match targets using native math and distinct fixture teams',()=>{
 const z=C.build(opts);C.validatePublication(z.publication,opts);
 A.equal(z.publication.cards.filter(x=>x.leg_count===6).length,6);
 A.equal(z.publication.cards.filter(x=>x.leg_count===12).length,4);
 const all=z.publication.cards.flatMap(x=>x.legs);
 A.equal(new Set(all.map(x=>x.fixture_id)).size,84);
 A(all.every(x=>x.source_type==='PROVISIONAL'&&!Object.hasOwn(x,'prediction_record_sha256')));
 A(all.some(x=>x.family==='cards_total'));A(all.some(x=>x.family==='player_goal'));A(all.some(x=>x.family==='double_chance_standard'));
});
test('reject excluded nested Over 0.5; accept Under 4.5; reject unproved availability and contradictions',()=>{
 const e=[make('double_chance_combination','1X_O0.5',997),make('total_goals','U4.5',998),make('total_goals','U4.5',999),make('total_goals','U4.5',1000),make('total_goals','U4.5',1001,'BOOK-A',98)];
 const out=C.pool({...opts,entries:e,offerFor:(f,...s)=>f.provider_fixture_id===999?[]:offerFor(f,...s),checkContradiction:f=>f.provider_fixture_id!==1000});
 A.deepEqual(out.legs.map(l=>l.fixture_id),[e[1].fixture.fixture_id]);A.equal(out.held.OWNER_OVER_0_5,1);A.equal(out.held.AVAILABILITY_UNVERIFIED,1);A.equal(out.held.CONTRADICTION_UNVERIFIED,1);A.equal(out.held.CONFIDENCE,1);
});
test('expired/wrong bookmaker evidence never generates an ACCA; an old card is not deleted',()=>{
 const z=C.build(opts);const replay=C.build({...opts,previous:z.state});A.equal(replay.created.length,0);A.deepEqual(replay.publication.cards,z.publication.cards);
 const late=C.build({...opts,now:now+3600000,previous:z.state});A.equal(late.publication.cards.length,0);A.deepEqual(late.state,z.state);
 A.throws(()=>C.validatePublication(z.publication,{...opts,now:now+3600000}),/availability changed/);
 const mixed=entries.slice(0,6).map((e,i)=>make(Object.keys(sample)[i],Object.values(sample)[i],1010+i,'BOOK-'+i));
 A.equal(C.build({...opts,entries:mixed}).created.length,0);
});
test('native final authorization and record stay separate from provisional receipts',()=>{
 const e=make('total_goals','U4.5',1033);e.fixture={...e.fixture,kickoff_at:'2026-12-17T18:00:00Z'};
 const receipt={sha256:a,committed_at:nowIso,persisted_at:nowIso,row:{market_probabilities:{total_goals:[{code:'U4.5',probability_pct:86}]},outcome_probabilities_pct:{home_win:78,draw:13,away_win:9}}};
 const proof={reason:null,lock_sha256:b,record_sha256:a,allowed:['total_goals']}, ref={type:'FINAL',receipt,lock:{digest:b}};
 const mock={validate:()=>proof};
 A.equal(C.source(e.fixture,ref,now,mock).lock_sha256,b);
 A.equal(C.source(e.fixture,ref,now-86400000,mock),null);
 A.equal(C.source(e.fixture,ref,now,{validate:()=>({...proof,reason:'FAILED'})}),null);
 A.equal(C.source(e.fixture,e.refs[0],now,mock),null);
});
test('immutable receipt re-read controls grading; native DNB push refunds the leg',async()=>{
 const examples=[['draw_no_bet','HOME_WIN'],['total_goals','U4.5'],['btts','NO'],['correct_score','2-0'],['team_total_goals','HOME_O1.5'],['winning_margin','HOME_1_2']];
 const es=examples.map(([family,code],i)=>make(family,code,2000+i));
 const z=C.build({...opts,entries:es}), card=z.created[0];A(card);
 const args={engine,native,now:now+48*3600000,sourceBySha:async id=>sources.get(id),
  resultFor:async id=>{const l=card.legs.find(x=>x.fixture_id===id);return {fixture_id:id,revision:l.revision,observed_at:'2026-12-18T20:30:00Z',result_sha256:c,
   evidence:l.family==='draw_no_bet'?{home:1,away:1,outcome:'draw'}:{home:2,away:0,outcome:'home'}};},
  verifyResult:()=>true};
 const before=JSON.stringify(card), grade=await C.grade(card,args);
 A.equal(grade.status,'WIN');A.equal(grade.refund_legs,1);A.equal(grade.live_legs,5);A.equal(before,JSON.stringify(card));
 A.equal((await C.grade(card,{...args,verifyResult:()=>false})).status,'UNSETTLED');
 await A.rejects(C.grade(card,{...args,sourceBySha:async()=>null}),/original selection/);
});

test('archive adapter reads the committed journal layout without writing or buying anything',async()=>{
 const E=require('./progressive-acca-archive-adapter.cjs');
 const j=new Map();
 for(const e of entries){const r=e.refs[0].receipt; j.set(E.journalPaths(e.fixture)[0],{schema:'skcs-progressive-journal-v1',receipts:[r]});}
 const response=await E.project({fixtures:entries.map(e=>e.fixture)},{...opts,read:async path=>j.get(path)});
 A.equal(response.created.length,10);
 const missing=await E.project({fixtures:entries.map(e=>e.fixture)},{...opts,read:async path=>j.get(path),offerFor:()=>[]});
 A.equal(missing.created.length,0);
 const f=entries[0].fixture, path=E.journalPaths(f)[0];
 await A.rejects(E.provisionalReferences(f,async p=>p===path?j.get(E.journalPaths(entries[1].fixture)[0]):null,now),/receipt binding/);
});

test('versioned archive writer conditionally verifies readback without touching v1',async()=>{
 const W=require('./progressive-acca-archive-writes.cjs');const out=C.build(opts), map=new Map();
 const dep={verifyOnly:false,checkLease:()=>{},read:async p=>map.get(p),
  writeIfAbsent:async (p,o)=>{if(map.has(p))return 412;map.set(p,structuredClone(o));return 201;}};
 A.equal((await W.archiveTickets(out,{...dep,verifyOnly:true})).writes,0);A.equal(map.size,0);
 await W.archiveTickets(out,dep);await W.archiveTickets(out,dep);A.equal(map.size,11);
 const c=out.created[0];const make=(status,at)=>C.seal({schema_version:'skcs-progressive-acca-grade-v2',
  ticket_sha256:c.ticket_sha256,status,graded_at:at,legs:[]},'grade_sha256');
 await W.archiveGrade(make('UNSETTLED',nowIso),dep);
 await W.archiveGrade(make('WIN',nowIso),dep);
 A.equal((await W.archiveGrade(make('WIN','2026-12-17T16:30:00Z'),dep)).writes,0);
 await A.rejects(W.archiveGrade(make('LOSS',nowIso),dep),/grade conflict/);
 A.equal(map.size,13);A([...map.keys()].every(p=>p.startsWith(W.ROOT)));
});

const test=require('node:test'), assert=require('node:assert/strict');
const {requestsFor,scoutReply,modelPacket}=require('./handoff.cjs');
const bank=require('./questions.json');
const now='2026-12-15T08:00:00Z', review={day:8,venueLocalDayVerified:true,fixtureId:'1629185',revision:'A',kickoffAt:'2026-12-22T12:00:00Z',deadlineAt:'2026-12-15T20:59:59Z',checks:[{id:'Q02',status:'ASSUMPTION'},{id:'Q01',status:'VERIFIED'}]};
test('versioned bank contains all 13 approved Day 8 checks',()=>assert.equal(Object.keys(bank.questions).length,13));
test('only verified venue-local Day 8 gets work',()=>{
 for (const bad of [{day:9},{day:7},{venueLocalDayVerified:false}]) assert.deepEqual(requestsFor({...review,...bad}),[]);
});
test('stable deduplication key changes on fixture revision and skips verified answers',()=>{
 const [r]=requestsFor(review);assert.equal(requestsFor(review).length,1);
 assert.equal(r.key,requestsFor(review)[0].key);assert.notEqual(r.key,requestsFor({...review,revision:'B'})[0].key);
});
test('missing evidence stays missing, and expired cases do not read Scout',async()=>{
 const [r]=requestsFor(review);
 assert.deepEqual(await scoutReply(r,{now,lookup:async()=>null}),{key:r.key,status:'UNAVAILABLE',reason:'NO_SAVED_EVIDENCE'});
 assert.equal((await scoutReply(r,{now:r.kickoffAt,lookup:async()=>{throw Error('must not read');}})).status,'EXPIRED');
});
test('verified reply is sent as a citation, not a model decision or early pick',async()=>{
 const [r]=requestsFor(review);
 const reply=await scoutReply(r,{now,lookup:async()=>({receiptId:'E1'})});
 const e={receiptId:'E1',fixtureId:r.fixtureId,revision:r.revision,availableAt:now,verified:true,questionIds:['Q02'],approvedFact:'The verified fixture record names this stadium.'};
 const pack=await modelPacket([r],[reply],{asOf:now,resolveVerifiedReceipt:async()=>e});
 assert.deepEqual(pack.questions[0].evidence,{id:'E1',fact:e.approvedFact});
 assert.match(pack.instructions[0],/Do not make a prediction/);
 for(const bad of [{fixtureId:'9'},{verified:false},{revision:'B'},{availableAt:'2026-12-16T08:00:00Z'},{questionIds:['Q01']}]){
  const rejected=await modelPacket([r],[reply],{asOf:now,resolveVerifiedReceipt:async()=>({...e,...bad})});
  assert.equal(rejected.questions[0].state,'UNVERIFIED');assert.equal(rejected.questions[0].evidence,undefined);
 }
});
test('disagreement remains disputed and duplicate replies are rejected',async()=>{
 const [r]=requestsFor(review), reply=await scoutReply(r,{now,lookup:async()=>({conflict:true})});
 const options={asOf:now,resolveVerifiedReceipt:async()=>{throw Error('must not verify a dispute');}};
 assert.equal((await modelPacket([r],[reply],options)).questions[0].state,'DISPUTED');
 await assert.rejects(modelPacket([r],[reply,reply],options),/duplicate reply/);
});
test('deep review starts early when first pass finishes; rollover preserves unresolved fixtures',()=>{
 const {nextLane}=require('./handoff.cjs'), unresolved=['a','b','a','c'];
 assert.deepEqual(nextLane({unchecked:[],unresolved,elapsedHours:10}),{lane:'DEEP_REVIEW',fixtures:['a','b']});
 assert.deepEqual(nextLane({unchecked:['d'],unresolved,elapsedHours:24}),{lane:'ROLLOVER',fixtures:['d','a','b','c']});
});

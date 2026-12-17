'use strict';
const A=require('node:assert/strict'),{createHash}=require('node:crypto'),P=require('./progressive-market-policy.cjs');
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const isSha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function validProbability(p){return typeof p==='number'&&Number.isFinite(p)&&p>=0&&p<=100;}
function validRows(rows){return Array.isArray(rows)&&rows.length>0&&rows.every(x=>typeof x.code==='string'&&x.code&&validProbability(x.probability_pct))&&new Set(rows.map(x=>x.code)).size===rows.length;}
function bindEvidence(projected,row,now){
 A.equal(projected.fixture_id,row.fixture_id,'projection fixture mismatch');
 A.equal(projected.revision,P.identity(row),'projection revision mismatch');
 A(isSha(projected.evidence_sha256),'archive evidence digest required');
 A(Date.parse(projected.observed_at)<=now,'future evidence');
 A(now<Date.parse(row.kickoff_at)-60000,'kickoff guard');
 A.equal(projected.provider_requests,0,'archive-only exception');
 A(Array.isArray(projected.allowed),'verified families required');
 A(projected.market_probabilities&&typeof projected.market_probabilities==='object','probabilities required');
}
function groupReceipt(task,row,projected,now){
 A.equal(task.revision,P.identity(row));A.notEqual(task.stage,1,'final locks remain native');
 bindEvidence(projected,row,now);
 const entries={};
 for(const id of task.families){
  const rows=projected.market_probabilities[id];
  if(projected.allowed.includes(id)&&validRows(rows))entries[id]=rows.map(({code,label,probability_pct})=>({code,label,probability_pct}));
 }
 const body={schema:P.VERSION,fixture_id:row.fixture_id,revision:task.revision,stage:task.stage,
  task_key:task.key,observed_at:projected.observed_at,recorded_at:new Date(now).toISOString(),
  status:Object.keys(entries).length?'PROVISIONAL':'NO_PUBLISHABLE_MARKETS',
  evidence_sha256:projected.evidence_sha256,market_probabilities:entries,verified_families:Object.keys(entries)};
 return {...body,receipt_sha256:sha(body)};
}
function verifyReceipt(receipt,row,now){
 if(!receipt||receipt.schema!==P.VERSION||receipt.revision!==P.identity(row)||receipt.fixture_id!==row.fixture_id||receipt.stage<2||receipt.stage>7)return false;
 const {receipt_sha256,...body}=receipt;
 return isSha(receipt.evidence_sha256)&&sha(body)===receipt_sha256&&Date.parse(receipt.recorded_at)<=now&&Date.parse(receipt.observed_at)<=Date.parse(receipt.recorded_at)&&Date.parse(receipt.recorded_at)<Date.parse(row.kickoff_at)-60000&&Array.isArray(receipt.verified_families)&&Object.keys(receipt.market_probabilities||{}).every(k=>P.STAGES[receipt.stage].includes(k)&&receipt.verified_families.includes(k)&&validRows(receipt.market_probabilities[k]));
}
// Archive-only exception: one existing complete engine call PER FIXTURE,
// not one engine call per elapsed countdown stage. The engine adapter must
// preserve all native evidence and probability validation. This function
// NEVER seals a Day 1 prediction, publishes a ticket, or writes production.
async function bootstrapFixture({row,manifest,receipts=[],projectArchiveBundle,clock=Date.now}){
 const now=clock();
 A(P.verifyBootstrap(manifest),'invalid catch-up manifest');
 A(Date.parse(manifest.expires_at)>now,'one-time exception expired');
 const verified=receipts.filter(r=>verifyReceipt(r,row,now)).map(r=>({...r,verified:true}));
 const plan=P.taskPlan(row,now,verified,manifest);
 const provisional=plan.filter(t=>t.phase==='BOOTSTRAP'&&t.stage>=2);
 if(!provisional.length)return {receipts:[],projectCalls:0,finalDue:plan.some(t=>t.stage===1)};
 const projected=await projectArchiveBundle({row,mode:'ONCE_OFF_FULL_BUNDLE',requestedFamilies:[...P.ALL],archiveOnly:true});
 const completed=clock();
 bindEvidence(projected,row,completed);
 return {receipts:provisional.map(t=>groupReceipt(t,row,projected,completed)),projectCalls:1,finalDue:plan.some(t=>t.stage===1)};
}
function publicProjection(row,receipts,now){
 const day=P.eligible(row,now);
 if(day===null||day===8||day===1)return {};
 const latest=new Map();
 for(const r of receipts){
  if(!verifyReceipt(r,row,now)||r.stage<day)continue;
  if(!latest.has(r.stage)||Date.parse(latest.get(r.stage).recorded_at)<Date.parse(r.recorded_at))latest.set(r.stage,r);
 }
 const out={};
 for(const r of latest.values())Object.assign(out,r.market_probabilities);
 return out;
}
module.exports={bootstrapFixture,groupReceipt,verifyReceipt,publicProjection};

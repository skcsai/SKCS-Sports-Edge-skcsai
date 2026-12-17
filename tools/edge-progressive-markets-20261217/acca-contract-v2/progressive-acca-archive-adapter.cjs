'use strict';
const A=require('node:assert/strict'), C=require('./progressive-acca-contract.cjs'), P=require('./progressive-market-policy.cjs'), B=require('./progressive-bootstrap.cjs');
const root='Live/SOCCER-LIVE-RUN-001/', journal=root+'operations/bible-v2/progressive/v1/';
const sha=h=>/^[0-9a-f]{64}$/.test(h||'');
const a=x=>Array.isArray(x)?x:[];
function journalPaths(f){
 const rev=P.identity(f);
 A(sha(rev),'journal identity');
 return ['bootstrap',7,6,5,4,3,2].map(stage=>journal+rev+'/'+stage+'.json');
}
async function provisionalReferences(f,read,now){
 const seen=new Map();
 for(const path of journalPaths(f)){
  const j=await read(path); if(!j)continue;
  A(j.schema==='skcs-progressive-journal-v1'&&Array.isArray(j.receipts),'invalid progressive journal');
  for(const r of j.receipts){
   A(B.verifyReceipt(r,f,now),'progressive journal receipt binding');
   const previous=seen.get(r.stage);
   if(!previous||Date.parse(previous.recorded_at)<Date.parse(r.recorded_at))seen.set(r.stage,r);
   else if(Date.parse(previous.recorded_at)===Date.parse(r.recorded_at))A(previous.receipt_sha256===r.receipt_sha256,'ambiguous stage receipt');
  }
 }
 return [...seen.values()].map(receipt=>({type:'PROVISIONAL',receipt}));
}
async function finalReference(f,{read,day1Cycle},now){
 const row=day1Cycle.currentRow(f);
 if(!day1Cycle.candidate(row,now))return null;
 const p=[f.competition_id,f.season,f.provider_fixture_id];
 A(p.every(x=>/^\d+$/.test(String(x))),'invalid final lookup path');
 const k=p.join('/')+'.json';
 if(f===row){
  const [receipt,lock]=await Promise.all([read(root+'predictions/'+k),read(root+'reviews/day1/native/'+k)]);
  return receipt&&lock?{type:'FINAL',receipt,lock,original:f}:null;
 }
 const lock=await read(root+'operations/bible-v2/final/'+k);
 if(!lock?.receipt||lock.digest!==row.receipt_digest)return null;
 return {type:'FINAL',receipt:lock.receipt,lock,original:f,legacy:true};
}
async function project(snapshot,opt){
 const {read,day1Cycle,review,engine,native,offerFor,checkContradiction,now,previous}=opt;
 A.equal(typeof read,'function','archive reader required');
 A.equal(typeof offerFor,'function','bookmaker offer resolver required');
 const entries=[], candidates=a(snapshot.fixtures).filter(f=>{const day=P.eligible(f,now);return day>=1&&day<=7;});
 // No other provider reads, writes, or schedule actions. Concurrency is bounded.
 for(let i=0;i<candidates.length;i+=6)await Promise.all(candidates.slice(i,i+6).map(async f=>{
   const day=P.eligible(f,now);
   if(day!==1){entries.push({fixture:f,refs:await provisionalReferences(f,read,now)});return;}
   const ref=await finalReference(f,opt,now);if(ref)entries.push({fixture:day1Cycle.currentRow(f),refs:[ref]});
 }));
 entries.sort((a,b)=>a.fixture.fixture_id.localeCompare(b.fixture.fixture_id));
 const legacyCards=a(snapshot.current_cycle_acca?.state?.cards).filter(c=>Date.parse(c.generated_at)>now-14*86400000);
 const input={entries,review,engine,native,offerFor,checkContradiction,now,previous,legacyCards};
 const out=C.build(input);
 C.validatePublication(out.publication,input);
 return out;
}
module.exports={journalPaths,provisionalReferences,finalReference,project};

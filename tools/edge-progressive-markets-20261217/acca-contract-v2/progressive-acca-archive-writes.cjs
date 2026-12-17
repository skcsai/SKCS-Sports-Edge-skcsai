'use strict';
const A=require('node:assert/strict'), C=require('./progressive-acca-contract.cjs');
const ROOT='Live/SOCCER-LIVE-RUN-001/acca/progressive-v2/';
const sha=s=>/^[a-f0-9]{64}$/.test(s||'');
async function persistImmutable({writeIfAbsent,read,checkLease,path,record,digestField}){
 // Keep these paths separate from v1; no writes occur without an injected
 // live lease and explicit caller write authorization.
 A(path.startsWith(ROOT)&&!path.includes('..'),'archive path');
 A(C.sealed(record,digestField),'record integrity');
 await checkLease();
 const status=await writeIfAbsent(path,record);
 A([200,201,412].includes(status),'archive conditional write failed');
 const archived=await read(path);
 A(C.sealed(archived,digestField)&&archived[digestField]===record[digestField],'archive readback mismatch');
 return archived;
}
async function archiveTickets(out,{writeIfAbsent,read,checkLease,verifyOnly=true}){
 if(verifyOnly)return {writes:0};
 A(C.sealed(out.state,'state_sha256')&&C.sealed(out.publication,'publication_sha256'),'publication integrity');
 for(const card of out.created){
  A(C.sealed(card,'ticket_sha256')&&card.schema_version==='skcs-progressive-acca-ticket-v2','ticket integrity');
  await persistImmutable({writeIfAbsent,read,checkLease,path:ROOT+'tickets/'+card.ticket_sha256+'.json',record:card,digestField:'ticket_sha256'});
 }
 // Persist only immutable versioned snapshots. The caller's validated Azure
 // publisher owns promotion through its normal publication lease.
 await persistImmutable({writeIfAbsent,read,checkLease,path:ROOT+'state/'+out.state.state_sha256+'.json',record:out.state,digestField:'state_sha256'});
 return {writes:out.created.length+1};
}
async function archiveGrade(grade,{writeIfAbsent,read,checkLease,verifyOnly=true}){
 if(verifyOnly)return {writes:0};
 A(C.sealed(grade,'grade_sha256')&&grade.schema_version==='skcs-progressive-acca-grade-v2'&&sha(grade.ticket_sha256),'grade integrity');
 const ticket=await read(ROOT+'tickets/'+grade.ticket_sha256+'.json');
 A(C.sealed(ticket,'ticket_sha256')&&ticket.ticket_sha256===grade.ticket_sha256,'ticket absent from archive');
 // UNSETTLED is explicitly nonfinal; no ticket is changed while evidence is incomplete.
 const path=grade.status==='UNSETTLED'?ROOT+'observations/'+grade.ticket_sha256+'/'+grade.grade_sha256+'.json':ROOT+'grades/'+grade.ticket_sha256+'.json';
 const existing=await read(path);
 if(existing){
  // Repeated grading after the first immutable result is idempotent even
  // if graded_at differs. A changed result is not overwritten silently.
  A(C.sealed(existing,'grade_sha256')&&existing.ticket_sha256===grade.ticket_sha256&&
    existing.status===grade.status&&JSON.stringify(existing.legs)===JSON.stringify(grade.legs),'grade conflict; keep original');
  return {writes:0};
 }
 await persistImmutable({writeIfAbsent,read,checkLease,path,record:grade,digestField:'grade_sha256'});
 return {writes:1};
}
module.exports={ROOT,archiveTickets,archiveGrade};

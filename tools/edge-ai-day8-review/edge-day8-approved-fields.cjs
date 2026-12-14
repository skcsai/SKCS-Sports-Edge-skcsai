'use strict';
/**
 * Private pilot reference adapter. Only the checked evidence package supplies
 * customer-facing fields. The model has no authority to override them.
 */
const assert=require('node:assert/strict');
const norm=x=>x.trim().replace(/\s+/gu,' ').replace(/[.!?]+$/u,'').toLowerCase();
const exact=f=>Array.isArray(f)&&f.every(o=>o&&/^[FU][1-9]$/.test(o.id)&&typeof o.text==='string'&&o.text.trim()&&o.text.length<=300);
function project(evidence,completion){
 assert(evidence&&exact(evidence.facts)&&exact(evidence.cautions),'Evidence package invalid');
 const facts=new Map(evidence.facts.map(x=>[x.id,x.text]));
 const caution=new Map(evidence.cautions.map(x=>[x.id,x.text]));
 assert(facts.size===evidence.facts.length&&caution.size===evidence.cautions.length,'Repeated evidence identifiers');
 assert(![...facts.keys()].some(id=>!id.startsWith('F'))&&![...caution.keys()].some(id=>!id.startsWith('U')),'Evidence type mismatch');
 const kickoff=facts.get('F3')?.match(/^The saved kickoff is (\d{4}-\d\d-\d\d \d\d:\d\d) UTC\.$/u)?.[1]??null;
 assert(!kickoff||Number.isFinite(Date.parse(kickoff.replace(' ','T')+'Z')),'Invalid kickoff instant');
 const confirmedVenue=facts.get('F4')?.match(/^Scout identifies (.+) as the venue\.$/u)?.[1]??null;
 const assumedVenue=caution.get('U2')?.match(/^(.+) is the usual home ground, not a confirmed match venue\.$/u)?.[1]??null;
 const kickoffState=caution.has('U1')?'DISPUTED':kickoff?'SAVED_SCHEDULE':'NOT_VERIFIED';
 const venueState=caution.has('U2')?(assumedVenue?'USUAL_GROUND_ASSUMPTION':'NOT_VERIFIED'):confirmedVenue?'VERIFIED_FROM_SCOUT':'NOT_VERIFIED';
 const exactContext=new Map([...facts].filter(([id])=>!['F1','F2','F3','F4'].includes(id)).map(([id,t])=>[norm(t),{id,text:t}]));
 const cited=new Set(Array.isArray(completion?.fact_ids)?completion.fact_ids:[]);
 const candidates=typeof completion?.story==='string'&&completion.story.length<=650?completion.story.split(/(?<=[.!?])\s+/u):[];
 // In this reference adapter, only a sentence that exactly matches an independently
 // checked context statement may supplement the fixed fields. Otherwise omit the draft.
 const accepted=[];
 for(const sentence of candidates){
   const match=exactContext.get(norm(sentence));
   if(match&&cited.has(match.id)&&!accepted.includes(match.text))accepted.push(match.text);
 }
 const visible={
  match:facts.get('F1')??null,
  competition:facts.get('F2')??null,
  kickoff:{status:kickoffState,utc:kickoffState==='SAVED_SCHEDULE'?kickoff.replace(' ','T')+':00Z':null},
  venue:{status:venueState,name:venueState==='VERIFIED_FROM_SCOUT'?confirmedVenue:venueState==='USUAL_GROUND_ASSUMPTION'?assumedVenue:null},
  warnings:[...caution.values()],
  explanation:accepted.length?accepted:[...exactContext.values()].map(x=>x.text),
  finalOutcome:null
 };
 assert(!(visible.kickoff.status==='DISPUTED'&&visible.kickoff.utc),'Disputed kickoff exposed');
 assert(!(visible.venue.status==='VERIFIED_FROM_SCOUT'&&caution.has('U2')),'Unverified venue exposed as confirmed');
 return {visible,aiContextSentences:accepted.length};
}
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function render(x){
 const v=x.visible,{utc}=v.kickoff;
 const time=utc?'<time datetime="'+esc(utc)+'">'+esc(utc.slice(0,16).replace('T',' '))+' UTC</time>':esc(v.kickoff.status==='DISPUTED'?'Kickoff on hold: saved records disagree.':'Kickoff not verified.');
 const venue=v.venue.status==='VERIFIED_FROM_SCOUT'?v.venue.name:v.venue.status==='USUAL_GROUND_ASSUMPTION'?v.venue.name+' (usual ground, not confirmed)':'Not verified';
 return '<article><h2>'+esc(v.match)+'</h2><p>'+esc(v.competition)+'</p><p><b>Kickoff:</b> '+time+'</p><p><b>Venue:</b> '+esc(venue)+'</p>'+v.warnings.map(x=>'<p class="review-warning">'+esc(x)+'</p>').join('')+v.explanation.map(x=>'<p>'+esc(x)+'</p>').join('')+'</article>';
}
module.exports={project,render};

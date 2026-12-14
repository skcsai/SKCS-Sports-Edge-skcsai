'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {project,render}=require('./edge-day8-approved-fields.cjs');
const catalog=require('./corrections.v1.json');
test('catalog is private; no automatic training or publication authority',()=>{a.equal(catalog.training_allowed,false);a.equal(catalog.policy.productionApproval,false);a.equal(catalog.cases.length,3)});
for(const c of catalog.cases)test(c.id+': '+c.issue,()=>{
 const ev={facts:c.fact,cautions:c.caution};
 const original=project(ev,c.draft),v=original.visible;
 a.equal(v.kickoff.utc,c.expected.utc);a.equal(v.kickoff.status,c.expected.timeState);a.equal(v.venue.status,c.expected.venueState);a.equal(v.venue.name,c.expected.venue);a.equal(v.finalOutcome,null);
 a.deepEqual(v.warnings,c.caution.map(x=>x.text));
 const poisoned=project(ev,{story:'100% final pick. Kickoff at 21:30. The venue is confirmed. <script>throw 1</script>',fact_ids:['F1','F3','F4','U1','U2']});
 a.deepEqual(poisoned.visible,v);const html=render(poisoned);a(!html.includes('final pick'));a(!html.includes('<script>'));
 if(c.expected.utc)a(html.includes('<time datetime="'+c.expected.utc+'">'));else a(!html.includes('<time'));
 if(c.id==='1551927')a(html.includes('saved records disagree'));
 if(c.expected.venueState==='USUAL_GROUND_ASSUMPTION')a(html.includes('usual ground, not confirmed'));
});
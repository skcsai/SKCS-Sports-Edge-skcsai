'use strict';
const P=require('./progressive-market-policy.cjs');
const schema='skcs-progressive-public-v1',sha=/^[a-f0-9]{64}$/;
function selection(x){
 return x&&typeof x.code==='string'&&x.code.length>0&&x.code.length<=120&&typeof x.probability_pct==='number'&&Number.isFinite(x.probability_pct)&&x.probability_pct>=0&&x.probability_pct<=100;
}
function view(row,now=Date.now()){
 const p=row.progressive_markets_v1,kick=Date.parse(row.kickoff_at),day=P.utcDay(row.kickoff_at,now);
 if(row.provider_status!=='NS'||row.result||row.fixture_change_hold||row.venue_assumption_changed||
    !(kick-now>60000)||(row.current_kickoff_at&&Date.parse(row.current_kickoff_at)!==kick))return undefined;
 if(!p||day===null||day<2||day>7||p.schema!==schema||p.fixture_id!==row.fixture_id||p.revision!==P.identity(row)||!Number.isInteger(p.stage)||p.stage>7||!Array.isArray(p.stages)||!p.market_probabilities||typeof p.market_probabilities!=='object'||Array.isArray(p.market_probabilities))return undefined;
 const stages=new Map();
 for(const x of p.stages){
  if(!x||!Number.isInteger(x.stage)||x.stage<p.stage||x.stage>7||stages.has(x.stage)||!sha.test(x.receipt_sha256||''))return undefined;
  const at=Date.parse(x.recorded_at);
  if(!(at<=now&&at<kick-60000))return undefined;
  if(x.stage<day)continue;
  stages.set(x.stage,{stage:x.stage,recorded_at:x.recorded_at,receipt_sha256:x.receipt_sha256});
 }
 const markets={};
 for(const [key,rows] of Object.entries(p.market_probabilities)){
  if(![...stages.keys()].some(d=>P.STAGES[d].includes(key))||!Array.isArray(rows)||!rows.length||rows.length>250||!rows.every(selection)||new Set(rows.map(r=>r.code)).size!==rows.length)continue;
  markets[key]=rows.map(x=>({code:x.code,label:typeof x.label==='string'?x.label.slice(0,160):'',probability_pct:x.probability_pct}));
 }
 if(!Object.keys(markets).length)return undefined;
 return {schema,fixture_id:p.fixture_id,revision:p.revision,stage:day,stages:[...stages.values()],market_probabilities:markets};
}
function attach(customerRows,sourceRows,now){
 const byId=new Map(sourceRows.map(row=>[row.fixture_id,row]));
 for(const f of customerRows){
  delete f.progressive_markets_v1;
  const s=byId.get(f.fixture_id);
  if(!s||f.fixture_change_hold||f.venue_assumption_changed)continue;
  const p=view(s,now);
  if(p)f.progressive_markets_v1=p;
 }
}
module.exports={view,attach};

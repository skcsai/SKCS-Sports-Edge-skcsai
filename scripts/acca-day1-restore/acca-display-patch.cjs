'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),h=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
function api(bytes){
 a.equal(h(bytes),'8be67da9f3d28eb30c026e912f720bae199cddd1e8a0cd541173c2609db45b2c');
 const n="   require('../../lib/edge-cycle.cjs')(view);";
 const s=bytes.toString('utf8');a.equal(s.split(n).length,2);
 return s.replace(n,n+"\n   require('../../lib/acca-cycle-view.cjs')(view,Date.now());");
}
function renderer(bytes){
 a.equal(h(bytes),'7cc7c4a394f4796fced34ec0aec513bcfbf3fa2889fcedd1bac6c115f02d4287');
 let s=bytes.toString('utf8');
 const start=s.indexOf('  function renderAccumulators(){'),end=s.indexOf('  function accaPerformance(size)',start);a.ok(start>0&&end>start);
 const replacement=[
 "  function activeAccaTickets(byId){",
 "    var acc=data.accumulators;",
 "    if(!acc||Date.parse(acc.checked_until)<=Date.now()||!Number.isFinite(Date.parse(acc.checked_until)))return [];",
 "    return acc.cards.filter(function(c){return c.legs.every(function(l){var f=byId.get(l.fixture_id);return !!f&&Date.parse(f.kickoff_at)-Date.now()>60000&&f.prediction_record_sha256===l.prediction_record_sha256&&showFinalOutcome(f,stageFor(f));});});",
 "  }",
 "  function renderAccumulators(){",
 "    var panel=$('acca-panel'),root=$('acca-content');if(!panel||!root)return;",
 "    panel.hidden=!data||!data.accumulators;if(panel.hidden)return;root.replaceChildren();",
 "    var byId=new Map(data.fixtures.map(function(f){return [f.fixture_id,f];})),acc=data.accumulators,cards=activeAccaTickets(byId);",
 "    var counts=[6,12].map(function(n){return cards.filter(function(c){return c.leg_count===n;}).length;});",
 "    root.appendChild(node('h3','Active ACCA tickets: '+counts[0]+'/6 six-leg · '+counts[1]+'/4 twelve-leg'));",
 "    var n=acc.eligible_fixtures;",
 "    if(!(Date.parse(acc.checked_until)>Date.now()))root.appendChild(node('p','The current ticket check is unavailable. Older tickets are not shown as active.'));",
 "    else {",
 "      if(!n)root.appendChild(node('p',acc.market_counts?.match_result?'No verified match-day forecasts qualify for the current ACCA pool.':'No upcoming match has a verified match-day forecast yet. There are no selections to combine.'));",
 "      else root.appendChild(node('p',String(n)+' verified '+(n===1?'match is':'matches are')+' in the ACCA pool. A ticket needs at least 6 or 12 eligible matches, plus the published confidence and diversity checks.'));",
 "      var m=acc.market_counts||{};root.appendChild(node('p','Verified match forecasts: 1X2 '+(m.match_result||0)+' · Secondary '+(m.secondary||0)+' · Same Match '+(m.same_match||0)+' · Double Chance '+(m.double_chance||0)+'.'));",
 "      root.appendChild(node('p','Same Match combines outcomes within one game and is separate from the six- and twelve-match tickets.'));",
 "    }",
 "    [6,12].forEach(function(size){var group=cards.filter(function(c){return c.leg_count===size;});if(!group.length)return;root.appendChild(node('h3',size+'-leg ACCA tickets ('+group.length+')'));group.forEach(function(c){root.appendChild(renderAccaCard(c,byId,null));});});",
 "  }",
 "",
 ].join('\n');
 s=s.slice(0,start)+replacement+'\n'+s.slice(end);
 const n='active=data.accumulators.cards||[];'; a.equal(s.split(n).length,2); s=s.replace(n,"active=activeAccaTickets(new Map(data.fixtures.map(function(f){return [f.fixture_id,f];})));");
 const old="    if(!smb||!smb.sizes){\n      section.appendChild(renderUnavailableMarket('Same Match Bet','Insufficient data'));";
 a.equal(s.split(old).length,2);
 s=s.replace(old,()=> "    if(!smb||!smb.sizes){\n      var locked=renderSavedMarketSelections(f,{id:'same_match_builder',label:'Verified two-outcome combinations'});\n      section.appendChild(locked||renderUnavailableMarket('Same Match Bet','No compatible combination has passed the match-day checks.'));");
 return s;
}
if(require.main===module){
 for(const [path,patch] of [['/usr/src/app/api/evidence/nations-league.js',api],['/usr/src/app/public/js/sports-match-hub-evidence.js',renderer]])fs.writeFileSync(path,patch(fs.readFileSync(path)));
}
module.exports={api,renderer};


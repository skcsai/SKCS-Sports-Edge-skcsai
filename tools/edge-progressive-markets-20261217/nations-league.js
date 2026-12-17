'use strict';
const authenticate=require('../auth/me');
const {
 createEvidenceHandler,
 loadWebsiteSnapshotFromEnvironment,
 loadWebsiteSnapshotFromAzureBytes,
 load1X2ProbabilityProjectionFromEnvironment,
 attach1X2Probabilities
}=require('../../lib/nationsLeagueWebsiteSnapshot');
const {
 ACTIVE_PROJECTION_VERSION,
 MAX_PROJECTION_BYTES,
 validateMarketProjectionBytes,
 loadMarketProjectionFromEnvironment,
 loadMarketProjectionFromPrivateBlob,
 attachMarketProbabilities
}=require('../../lib/nationsLeagueMarketWebsiteProjection');
const {readPrivateBlob}=require('../../lib/azurePrivateBlob');
const {customerSameMatchOffers}=require('../../lib/sameMatchOfferEngine');
const {selectCustomerSavedOffers}=require('../../backend/services/soccerLiveSmbPublication');
function customerView(snapshot){
 // Preserve the original saved records/hash; add a separate publication decision.
 const live=snapshot.schema_version==='soccer-live-run-v1';
 const hide=f=>!f.result&&require('../../lib/progressive-market-policy.cjs').utcDay(f.current_kickoff_at||f.kickoff_at,Date.now())>=9;
 const hidden=live?snapshot.fixtures.filter(hide):[];
 const fixtures=hidden.length?snapshot.fixtures.filter(f=>!hide(f)):snapshot.fixtures;

 const view={...snapshot,fixtures:fixtures.map(original=>{const hold=require('../../lib/footballFixtureEligibility').fixtureReviewHold(original),f=hold?{...original,fixture_change_hold:hold}:original,selected=selectCustomerSavedOffers(f);return {...f,customer_publication:require('../../lib/footballPublicationView').publicationView(f),customer_same_match_offers:customerSameMatchOffers(selected.offers,f),customer_same_match_offers_source:selected.source,customer_same_match_offers_generated_at:selected.generated_at};})};
 if(hidden.length){
     const nScope=hidden.filter(f=>f.hold_reason==='PREDICTION_SCOPE_NOT_AUTHORIZED').length;
     view.counts={...snapshot.counts,fixtures:view.fixtures.length,held:snapshot.counts.held-hidden.length};
     if(Number.isSafeInteger(snapshot.counts.scope_held))view.counts.scope_held=snapshot.counts.scope_held-nScope;
     if(Number.isSafeInteger(snapshot.counts.prediction_pipeline_held))view.counts.prediction_pipeline_held=snapshot.counts.prediction_pipeline_held-(hidden.length-nScope);
   }
 if(live){
   require('../../lib/edge-cycle.cjs')(view);
   require('../../lib/utc-release-view.cjs').apply(view,Date.now());
   require('../../lib/progressive-market-view.cjs').attach(view.fixtures,fixtures,Date.now());
   view.progressive_market_groups_v1=require('../../lib/progressive-market-policy.cjs').STAGES;
   require('../../lib/acca-cycle-view.cjs')(view,Date.now());
   view.source_view_sha256=snapshot.view_sha256;
   delete view.view_sha256;
   view.view_sha256=require('../../lib/soccerLiveWebsite').digest(view);
 }
 return view;
}

module.exports=createEvidenceHandler(authenticate,async(req)=>{
 if(process.env.SOCCER_LIVE_RUN_BLOB){
   if(process.env.SOCCER_LIVE_RUN_BLOB!=='Live/SOCCER-LIVE-RUN-001/latest.json')throw Error('Invalid live publication path');
   const fixtureId=req?.query?.fixture_id;
   if(fixtureId){
     const match=String(fixtureId).match(/^CANARY:API_SPORTS_FOOTBALL:(\d+):(\d{4}):(\d+)$/);
     if(!match)throw Error('Invalid fixture detail identity');
     const currentSnapshot=require('../../lib/soccerLiveWebsite').loadLiveSnapshot(await readPrivateBlob({account:process.env.AZURE_EVIDENCE_STORAGE_ACCOUNT,container:process.env.AZURE_EVIDENCE_STORAGE_CONTAINER,blob:process.env.SOCCER_LIVE_RUN_BLOB,maxBytes:10*1024*1024}));
     const current=currentSnapshot.fixtures.find(row=>row.fixture_id===fixtureId);
     if(!current||(!current.result&&require('../../lib/progressive-market-policy.cjs').utcDay(current.current_kickoff_at||current.kickoff_at,Date.now())>=9))throw Error('Fixture current publication binding invalid');
     if(!current.bible_final&&!require('../../lib/utc-release-view.cjs').allow(current,Date.now()))return customerView({...currentSnapshot,fixtures:[current],accumulators:null});
     if(current.bible_final){
       const base=customerView({...currentSnapshot,fixtures:[current],accumulators:null});
       const f=base.fixtures[0];
       if(f.status!=='SAVED_PREMATCH'||f.review_generation!==2||f.fixture_change_hold||!f.market_detail_available)return base;
       const blob='Live/SOCCER-LIVE-RUN-001/operations/bible-v2/final/'+match[1]+'/'+match[2]+'/'+match[3]+'.json';
       const proof=JSON.parse((await readPrivateBlob({account:process.env.AZURE_EVIDENCE_STORAGE_ACCOUNT,container:process.env.AZURE_EVIDENCE_STORAGE_CONTAINER,blob,maxBytes:2*1024*1024})).toString('utf8'));
       const {digest:receiptDigest,...envelope}=proof;
       const {sha256,...payload}=proof.receipt||{};
       const digest=require('../../lib/soccerLiveWebsite').digest;
       const saved=payload.row, commit=Date.parse(payload.committed_at), marketAt=Date.parse(payload.market_committed_at), kickoff=Date.parse(f.kickoff_at);
       if(envelope.schema!=='bible-v2-result-1'||receiptDigest!==f.receipt_digest||digest(envelope)!==receiptDigest||sha256!==f.prediction_record_sha256||digest(payload)!==sha256||envelope.fixture_id!==fixtureId||payload.fixture_id!==fixtureId||saved?.fixture_id!==fixtureId||saved.home_team_id!==f.home_team_id||saved.away_team_id!==f.away_team_id||Date.parse(payload.kickoff_at)!==kickoff||commit!==Date.parse(f.committed_at)||!(marketAt>=commit&&kickoff-marketAt>60000)||digest(saved.outcome_probabilities_pct)!==digest(f.outcome_probabilities_pct))throw Error('Current-cycle market binding invalid');
       if(!saved.market_probabilities)return base;
       const selected=selectCustomerSavedOffers(saved);
       Object.assign(f,{market_probabilities:saved.market_probabilities,customer_same_match_offers:customerSameMatchOffers(selected.offers,saved),customer_same_match_offers_source:selected.source??null,customer_same_match_offers_generated_at:selected.generated_at??null});
       delete base.view_sha256;base.view_sha256=digest(base);
       return base;
     }
     if(Date.parse(current.committed_at)<=Date.parse('2026-12-14T04:50:22.920Z')){
       return customerView({...currentSnapshot,fixtures:[current],accumulators:null});
     }
     if(current.progressive_markets_v1&&!current.prediction_record_sha256)return customerView({...currentSnapshot,fixtures:[current],accumulators:null});
     const read=blob=>readPrivateBlob({account:process.env.AZURE_EVIDENCE_STORAGE_ACCOUNT,container:process.env.AZURE_EVIDENCE_STORAGE_CONTAINER,blob,maxBytes:2*1024*1024});
     const receipt=JSON.parse((await read('Live/SOCCER-LIVE-RUN-001/predictions/'+match[1]+'/'+match[2]+'/'+match[3]+'.json')).toString('utf8'));
     const {sha256,...payload}=receipt,digest=require('../../lib/soccerLiveWebsite').digest;
     if(digest(payload)!==sha256||receipt.fixture_id!==fixtureId||receipt.row?.fixture_id!==fixtureId)throw Error('Fixture receipt binding invalid');
     const f={...receipt.row,prediction_record_sha256:sha256};delete f.result;
     if(current.prediction_record_sha256!==sha256)throw Error('Fixture current publication binding invalid');
     for(const key of ['fixture_change_hold','current_kickoff_at','provider_status','countdown_stage'])if(current[key]!==undefined)f[key]=current[key];
     delete f.card_model_history_held;
     if(current.card_model_history_held===true)f.card_model_history_held=true;
     try{
       const supplement=JSON.parse((await read('Live/SOCCER-LIVE-RUN-001/smb-supplements/'+match[1]+'/'+match[2]+'/'+match[3]+'.json')).toString('utf8'));
       const {supplement_sha256,...body}=supplement;
       if(digest(body)!==supplement_sha256||body.fixture_id!==fixtureId||body.prediction_record_sha256!==sha256||body.kickoff_at!==f.kickoff_at||Date.parse(body.generated_at)>=Date.parse(f.kickoff_at)||body.source_market_sha256!==digest({market_probabilities:f.market_probabilities,outcome_probabilities_pct:f.outcome_probabilities_pct}))throw Error('Fixture supplement binding invalid');
       f.same_match_offer_supplement=supplement;
     }catch(error){if(error.status!==404)throw error;}
     const body={schema_version:'soccer-live-run-v1',project_id:'SOCCER-LIVE-RUN-001',test_only:true,continuously_updated:true,refresh_interval_seconds:300,last_success_at:f.persisted_at,fixtures:[f],counts:{fixtures:1,predictions:1,held:0,results:0,correct:0,accuracy_pct:null}};
     return customerView({...body,view_sha256:digest(body)});
   }
   const bytes=await readPrivateBlob({account:process.env.AZURE_EVIDENCE_STORAGE_ACCOUNT,container:process.env.AZURE_EVIDENCE_STORAGE_CONTAINER,blob:process.env.SOCCER_LIVE_RUN_BLOB,maxBytes:10*1024*1024});
   return customerView(require('../../lib/soccerLiveWebsite').loadLiveSnapshot(bytes));
 }
 const azureAccount=String(process.env.AZURE_EVIDENCE_STORAGE_ACCOUNT||'').trim();
 const azureContainer=String(process.env.AZURE_EVIDENCE_STORAGE_CONTAINER||'').trim();
 const azureWebsiteBlob=String(process.env.SOCCER_WEB_001_AZURE_BLOB||'').trim();
 const azureMarketBlob=String(process.env.SOCCER_MARKETS_001_AZURE_BLOB||'').trim();
 const azureConfigured=Boolean(azureAccount||azureContainer||azureWebsiteBlob||azureMarketBlob);

 if(azureConfigured&&(!azureAccount||!azureContainer||!azureWebsiteBlob||!azureMarketBlob)){
   throw new Error('Azure evidence transport configuration incomplete');
 }

 let snapshot;
 if(azureConfigured){
   const websiteBytes=await readPrivateBlob({
     account:azureAccount,
     container:azureContainer,
     blob:azureWebsiteBlob,
     maxBytes:131072
   });
   snapshot=loadWebsiteSnapshotFromAzureBytes(
     websiteBytes,
     process.env.SOCCER_WEB_001_AZURE_SHA256
   );
 }else{
   snapshot=loadWebsiteSnapshotFromEnvironment(process.env.SOCCER_WEB_001_SNAPSHOT_GZIP_BASE64);
   const probabilityConfig=process.env.SOCCER_WEB_001_1X2_JSON;
   if(probabilityConfig){
     snapshot=attach1X2Probabilities(
       snapshot,
       load1X2ProbabilityProjectionFromEnvironment(probabilityConfig)
     );
   }
 }

 let marketView=null;
 let transport=null;
 if(azureConfigured){
   const marketBytes=await readPrivateBlob({
     account:azureAccount,
     container:azureContainer,
     blob:azureMarketBlob,
     maxBytes:MAX_PROJECTION_BYTES
   });
   marketView=validateMarketProjectionBytes(marketBytes);
   if(marketView.v!==ACTIVE_PROJECTION_VERSION){
     throw new Error('Azure market projection is not active');
   }
   transport='AZURE_PRIVATE_BLOB_W7';
 }else if(process.env.BLOB_STORE_ID){
   try{
     marketView=await loadMarketProjectionFromPrivateBlob();
     transport='PRIVATE_BLOB_W7';
   }catch(error){
     const marketConfig=process.env.SOCCER_MARKETS_001_PROJECTION_GZIP_BASE64;
     if(!marketConfig)throw error;
     marketView=loadMarketProjectionFromEnvironment(marketConfig);
     transport='ENV_ROLLBACK';
   }
 }else{
   const marketConfig=process.env.SOCCER_MARKETS_001_PROJECTION_GZIP_BASE64;
   if(marketConfig){
     marketView=loadMarketProjectionFromEnvironment(marketConfig);
     transport='ENV_ROLLBACK';
   }
 }

 if(marketView){
   snapshot=attachMarketProbabilities(snapshot,marketView,transport);
 }
 return customerView(snapshot);
});

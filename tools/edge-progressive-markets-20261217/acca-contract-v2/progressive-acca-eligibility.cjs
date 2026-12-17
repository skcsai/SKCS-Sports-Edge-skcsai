'use strict';
const P=require('./progressive-market-policy.cjs');
const B=require('./progressive-bootstrap.cjs');
const halfLine='(?:\\d+\\.5)',side='(?:HOME|AWAY)',yn='(?:YES|NO)',scope='(?:MATCH|HOME|AWAY)',period='(?:FIRST|SECOND)',hda='(?:HOME|DRAW|AWAY)';
const patterns={
 match_result_1x2:/^(HOME|DRAW|AWAY|home_win|draw|away_win)$/,
 double_chance_standard:/^(1X|X2|12)$/,
 total_goals:new RegExp('^[OU]'+halfLine+'$'),team_total_goals:new RegExp('^'+side+'_[OU]'+halfLine+'$'),
 btts:/^(YES|NO)$/,correct_score:/^\d+[-:]\d+$/,exact_total_goals:/^\d+$/,goal_range:/^\d+-\d+$/,
 clean_sheet:new RegExp('^'+side+'_'+yn+'$'),team_to_score:new RegExp('^'+side+'_'+yn+'$'),win_to_nil:new RegExp('^'+side+'_'+yn+'$'),
 draw_no_bet:/^(HOME|AWAY)_WIN$/,
 handicap_european:/^(HOME|AWAY)_[+-]?\d+_(WIN|DRAW|LOSS)$/,
 handicap_asian:/^(HOME|AWAY)_[+-]?\d+(?:\.5)?_WIN$/,
 winning_margin:/^(HOME|AWAY)_\d+_(\d+|PLUS)$/,
 half_result:new RegExp('^'+period+'_'+hda+'$'),half_total_goals:new RegExp('^'+period+'_[OU]'+halfLine+'$'),half_btts:new RegExp('^'+period+'_'+yn+'$'),
 team_win_either_half:/^(HOME|AWAY)_YES$/,
 same_match_builder:new RegExp('^(?:'+hda+'_(?:[OU]'+halfLine+'|BTTS_'+yn+')|BTTS_'+yn+'_[OU]'+halfLine+')$'),
 double_chance_combination:new RegExp('^(?:1X|12|X2)_(?:[OU]'+halfLine+'|BTTS_'+yn+')$'),
 corners_total:new RegExp('^[OU]'+halfLine+'$'),corners_team:new RegExp('^'+side+'_[OU]'+halfLine+'$'),corners_most:new RegExp('^'+hda+'$'),
 corners_range:/^(0_7|8_10|11_13|14_PLUS)$/,corners_handicap:/^(HOME|AWAY)_[+-]?\d+\.5_(COVER|NO)$/,
 cards_total:new RegExp('^[OU]'+halfLine+'$'),cards_team:new RegExp('^'+side+'_[OU]'+halfLine+'$'),cards_most:new RegExp('^'+hda+'$'),
 red_card:new RegExp('^'+scope+'_'+yn+'$'),penalty_awarded:new RegExp('^'+scope+'_'+yn+'$'),booking_points:new RegExp('^'+scope+'_[OU]'+halfLine+'$'),
 team_to_score_first:/^(HOME|AWAY|NO_GOAL)$/,
 player_goal:/^P\d+_ANYTIME$/,player_assist:/^P\d+_YES$/,player_card:/^P\d+_(YES|NO)$/,
 player_shots:new RegExp('^P\\d+_SHOTS_TOTAL_[OU]'+halfLine+'$'),player_shots_on_target:new RegExp('^P\\d+_SHOTS_ON_[OU]'+halfLine+'$'),
 player_passes:new RegExp('^P\\d+_PASSES_[OU]'+halfLine+'$'),player_tackles:new RegExp('^P\\d+_TACKLES_TOTAL_[OU]'+halfLine+'$'),
 player_fouls:new RegExp('^P\\d+_FOULS_(?:COMMITTED|WON)_[OU]'+halfLine+'$'),goalkeeper_saves:new RegExp('^P\\d+_SAVES_[OU]'+halfLine+'$')
};
function settlementSpec(family,code,native){
 if(!P.ALL.includes(family)||!patterns[family]?.test(code))return null;
 const needs={statistics:native.TEAM_STAT.has(family),events:native.EVENT.has(family),players:native.PLAYER.has(family)};
 if(!native.SCORE_ONLY.has(family)&&!needs.statistics&&!needs.events&&!needs.players)return null;
 return {family,code,...needs,scoreOnly:!needs.statistics&&!needs.events&&!needs.players};
}
function settle(selection,evidence,native){
 const spec=settlementSpec(selection.family,selection.code,native);
 if(!spec)return 'UNSETTLED';
 const r=evidence?.result||evidence;
 // DNB/Asian selections must refund a push rather than be recorded as
 // a losing prediction of a settlement-state event.
 if(selection.family==='draw_no_bet'&&Number.isInteger(r?.home)&&r.home===r.away)return 'PUSH';
 if(selection.family==='handicap_asian'&&Number.isInteger(r?.home)&&Number.isInteger(r?.away)){
  const [,s,line]=selection.code.match(/^(HOME|AWAY)_([+-]?\d+(?:\.5)?)_WIN$/);
  if((s==='HOME'?1:-1)*(r.home-r.away)+Number(line)===0)return 'PUSH';
 }
 return native.settleLeg({family:spec.family,code:spec.code},evidence);
}
function candidate({fixture,receipt,family,code,now,native,marketAvailability,contradictionCheck,minConfidence=75,maxConfidence=97}){
 const fail=reason=>({eligible:false,reason});
 if(!B.verifyReceipt(receipt,fixture,now)||!receipt.verified_families.includes(family))return fail('PROVISIONAL_EVIDENCE_UNVERIFIED');
 const selection=receipt.market_probabilities[family]?.find(x=>x.code===code);
 if(!selection)return fail('SELECTION_NOT_PUBLISHED');
 if(P.bannedOverHalf({family,code,label:selection.label}))return fail('OWNER_EXCLUSION_OVER_0_5');
 const spec=settlementSpec(family,code,native);
 if(!spec)return fail('SELECTION_SETTLEMENT_NOT_VERIFIED');
 if(!(selection.probability_pct>=minConfidence&&selection.probability_pct<=maxConfidence))return fail('CONFIDENCE_GATE');
 AFunction(marketAvailability,'market availability resolver');AFunction(contradictionCheck,'contradiction validator');
 const availability=marketAvailability(fixture,selection,family);
 if(availability!=='AVAILABLE')return fail(availability==='UNAVAILABLE'?'FIXTURE_MARKET_NOT_OFFERED':'FIXTURE_MARKET_AVAILABILITY_UNVERIFIED');
 if(contradictionCheck(fixture,receipt,family,selection)!==true)return fail('CONTRADICTION_OR_UNVERIFIED');
 return {eligible:true,fixture_id:fixture.fixture_id,revision:P.identity(fixture),source:'PROVISIONAL',source_receipt_sha256:receipt.receipt_sha256,
  family,selection:code,label:selection.label,probability_pct:selection.probability_pct,settlement:spec};
}
function AFunction(fn,name){if(typeof fn!=='function')throw Error(name+' required');}
module.exports={patterns,settlementSpec,settle,candidate};

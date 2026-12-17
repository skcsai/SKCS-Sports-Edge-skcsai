(function(){
  'use strict';

  var data=null;
  var marketRegistry=null;
  var teamLogoRegistry=null;
  var selectedDay=0;
  var lifecycle='';
  var query='';
  var competition='';
  var detailId='';
  var lifecycleTimer=null;
  var listScrollY=null;

  var $=function(id){return document.getElementById(id);};
  var DAY_LABELS=['Today','Tomorrow'];
  var STAGES=[
    {code:'ADMITTED',label:'Admitted',cls:'admitted'},
    {code:'EVIDENCE_REVIEW',label:'Evidence Review',cls:'evidence'},
    {code:'CONTEXT_REVIEW',label:'Context Review',cls:'context'},
    {code:'STABILITY_REVIEW',label:'Stability Review',cls:'stability'},
    {code:'PUBLICATION_REVIEW',label:'Publication Review',cls:'publication'},
    {code:'FINAL_DECISION',label:'Final Decision',cls:'final'}
  ];

  function node(tag,text,cls){
    var e=document.createElement(tag);
    if(text!==undefined)e.textContent=text;
    if(cls)e.className=cls;
    return e;
  }

  function fixtureLeagueId(f){
    var match=String(f.fixture_id||'').match(/^CANARY:API_SPORTS_FOOTBALL:(\d+):/);
    return match?match[1]:'';
  }

  function competitionLabel(f){
    var country=f.competition_country||(fixtureLeagueId(f)==='5'?'World':fixtureLeagueId(f)==='39'?'England':'Country unavailable');
    return country+' · '+(f.competition||'League unavailable');
  }

  function competitionKey(f){
    return competitionLabel(f)+'|'+fixtureLeagueId(f);
  }

  function fixtureKickoff(f){return f.current_kickoff_at||f.kickoff_at;}
  function isUpcoming(f){
    return !f.result&&Date.parse(fixtureKickoff(f))>Date.now()&&(!f.provider_status||f.provider_status==='NS'||f.provider_status==='TBD');
  }

  function renderTeamLabel(f,side){
    var name=f[side+'_team'];
    var label=node('span',undefined,'fixture-team');
    var league=teamLogoRegistry&&teamLogoRegistry.competitions[fixtureLeagueId(f)];
    var asset=league&&league.teams&&league.teams[name];
    var source=asset&&String(asset.src||'').match(/^\/images\/football\/teams\/(\d+)\.(png|gif|jpg|webp)$/);
    var image=null;
    if(source&&Number.isSafeInteger(asset.id)&&asset.id===Number(source[1])){image=node('img',undefined,'fixture-team__logo');image.src=asset.src;}
    else{var teamId=Number(f[side+'_team_id']);if(Number.isSafeInteger(teamId)&&teamId>0){image=node('img',undefined,'fixture-team__logo');image.src='/api/assets/football-team-logo?id='+encodeURIComponent(String(teamId));}}
    if(image){image.alt='';image.width=32;image.height=32;image.loading='lazy';image.setAttribute('aria-hidden','true');image.addEventListener('error',function(){image.remove();},{once:true});label.appendChild(image);}
    label.appendChild(node('span',name,'fixture-team__name'));
    return label;
  }

  function renderTeamPair(f){
    var pair=node('span',undefined,'fixture-teams__names fixture-team-pair');
    pair.append(renderTeamLabel(f,'home'),node('span',' vs ','fixture-teams__vs'),renderTeamLabel(f,'away'));
    return pair;
  }

  async function loadTeamLogos(){
    try{
      var response=await fetch('/data/football-team-logos.json?v=20261114',{
        credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(5000)
      });
      if(!response.ok)return;
      var registry=await response.json();
      if(registry.schema_version!=='football-team-logo-registry-v1'||!registry.competitions)return;
      teamLogoRegistry=registry;
      if(data){renderFixtures();renderAccumulators();}
    }catch(e){}
  }

  function fmt(value){
    return new Intl.DateTimeFormat('en-ZA',{
      timeZone:'Africa/Johannesburg',
      day:'2-digit',month:'short',year:'numeric',
      hour:'2-digit',minute:'2-digit',hourCycle:'h23'
    }).format(new Date(value))+' SAST';
  }

  function ymd(value){
    return new Intl.DateTimeFormat('en-CA',{
      timeZone:'Africa/Johannesburg',
      year:'numeric',month:'2-digit',day:'2-digit'
    }).format(new Date(value));
  }

  function windowBase(){
    return new Date(ymd(new Date())+'T12:00:00+02:00');
  }

  function dateForOffset(offset){
    return new Date(windowBase().getTime()+offset*86400000);
  }

  function ymdForOffset(offset){
    return ymd(dateForOffset(offset));
  }

  function tabLabel(offset){if(offset===-1)return 'History / Results';if(offset===0||offset===1)return DAY_LABELS[offset];return new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',weekday:'long'}).format(dateForOffset(offset));}
  function tabDate(offset){
    if(offset===-1)return 'Started / completed';
    return new Intl.DateTimeFormat('en-ZA',{
      timeZone:'Africa/Johannesburg',
      day:'2-digit',month:'short'
    }).format(dateForOffset(offset));
  }

  function showStatus(text){
    $('system-status-text').textContent=text;
  }

  function announce(text){
    var live=$('status-announcer');
    if(!live)return;
    live.textContent='';
    setTimeout(function(){live.textContent=text;},10);
  }

  function message(title,text,login){
    var box=$('fixture-panel');
    box.replaceChildren(node('h2',title),node('p',text));
    if(login){
      var a=node('a','Sign in with Microsoft','btn btn--primary');
      a.href='login.html?next=sports-match-hub.html';
      a.addEventListener('click',function(){
        try{sessionStorage.setItem('c13_after_auth','sports-match-hub.html');}catch(e){}
      });
      box.appendChild(a);
    }
  }

  function isArchivedSchedule(f){
    return f.status==='HELD'&&f.hold_reason==='ARCHIVE_ONLY_NO_LIVE_PREDICTION';
  }

  function isCatalogueFixture(f){
    return isArchivedSchedule(f)||(f.status==='HELD'&&f.hold_reason==='PREDICTION_SCOPE_NOT_AUTHORIZED');
  }

  // Use only the publisher's fixture-bound venue clock, never the SAST calendar tab.
  var localDayFormatters=new Map(),localKickFormatters=new Map();
  function localDateSerial(value,zone){
    var formatter=localDayFormatters.get(zone);
    if(!formatter){formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric'});localDayFormatters.set(zone,formatter);}
    var x=formatter.formatToParts(new Date(value)),d={};x.forEach(function(p){d[p.type]=p.value;});return Date.UTC(+d.year,+d.month-1,+d.day);
  }
  function fixtureClock(f,now){
    var kick=Date.parse(fixtureKickoff(f)),g=f.venue_assumption;
    if(!Number.isFinite(kick)||f.venue_assumption_changed||f.fixture_change_hold)return null;
    var zone=f.bible_v2?.zone||f.venue_timezone,zones,assumed=false;
    if(g?.kind==='USUAL_HOME_GROUND_UNCONFIRMED'){
      if(Number(g.team_id)!==Number(f.home_team_id)||!(Number(g.fixture_id)===Number(f.provider_fixture_id)||(g.fixture_id==null&&g.source_kind==='VERIFIED_TEAM_ARCHIVE'&&Number(g.id)>0&&g.name&&g.city))||!/^[a-f0-9]{64}$/i.test(g.source_sha256||'')||!g.timezone||g.timezone!==zone)return null;
      zones=Array.isArray(g.possible_timezones)&&g.possible_timezones.length?[...new Set(g.possible_timezones)]:[g.timezone];
      if(!zones.includes(zone))return null;assumed=true;
    }else{
      if(f.venue_timezone_verified!==true||f.venue_timezone_assumed===true||!zone||zone!==f.venue_timezone)return null;zones=[zone];
    }
    try{var days=zones.map(function(z){return 1+(localDateSerial(kick,z)-localDateSerial(now,z))/86400000;});
      if(!days.length||!days.every(function(d){return Number.isSafeInteger(d)&&d===days[0];}))return null;
      return {zone:zone,zones:zones,assumed:assumed,day:days[0],kick:kick};
    }catch(_){return null;}
  }
  function venueAssumptionNote(f){
    var g=f.venue_assumption;if(!g||g.kind!=='USUAL_HOME_GROUND_UNCONFIRMED')return '';
    if(f.venue_assumption_changed||f.fixture_change_hold)return 'Fixture or venue evidence has changed. Scout must reassess the previous home-ground assumption.';
    return g.name?'Venue unconfirmed; assumed home ground: '+g.name+'.':'Venue unconfirmed; the home team’s usual ground is assumed. Scout is checking.';
  }
  function venueLocalKickoff(f,now){
    var clock=fixtureClock(f,now);if(!clock)return '';
    if(clock.zones.length>1)return 'Venue-local review day agreed; exact local clock not confirmed.';
    var z=clock.zone,formatter=localKickFormatters.get(z);
    if(!formatter){formatter=new Intl.DateTimeFormat('en-ZA',{timeZone:z,day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'});localKickFormatters.set(z,formatter);}
    return 'Venue local: '+formatter.format(new Date(clock.kick))+(clock.assumed?' (assumed clock)':'');
  }
  function day1Release(f,now){
    const p=f.bible_v2?.daily_stories_v1?.[1], k=Date.parse(f.kickoff_at), d=Date.parse(p?.decision_at), at=Date.parse(p?.at);
    return p?.presentation==='customer-day1-v1'&&p.state==='VERIFIED_FINAL'&&/^[a-f0-9]{64}$/.test(p.version_sha256||'')&&p.decision_sha256===f.prediction_record_sha256&&p.decision_sha256&&f.provider_status==='NS'&&!f.fixture_change_hold&&!f.venue_assumption_changed&&d<=at&&at<=now&&d<=now&&k-d>60000&&now<k?p:null;
  }
  function reviewStage(f,now){
    var code=f.countdown_stage,kick=Date.parse(fixtureKickoff(f));
    function out(state,label,day){return {code:state==='CLOSED'||state==='DECISION'?'FINAL_DECISION':'EVIDENCE_REVIEW',label:label,state:state,stateLabel:label,publisher:true,day:day};}
    if(code==='PRIVATE')return out('PRIVATE','Private');
    if(f.result||Number.isFinite(kick)&&now>=kick)return out('CLOSED','Started / completed');
    if(f.venue_assumption_changed||f.fixture_change_hold)return out('HOLD','Fixture or venue changed: review needed');
    if(f.provider_status&&f.provider_status!=='NS'&&f.provider_status!=='TBD')return out('HOLD','Fixture status changed: review needed');
    var c=fixtureClock(f,now),day=c?.day;
    if(!Number.isSafeInteger(day)){if(Number.isFinite(kick)&&kick-now>=9*86400000)return out('PRIVATE','Private');return out('HOLD','Local countdown awaiting confirmation');}
    if(day>=9)return out('PRIVATE','Private',day);
    if(day>=7)return out('EVIDENCE',day===8?'Local Day 8: Fixture opens':'Local Day 7: First evidence review',day);
    if(day>=2)return out('PROVISIONAL','Local Day '+day+': Evidence in review',day);
    var saved=Date.parse(f.committed_at||f.persisted_at);
    if(day===1&&code==='DECISION'&&day1Release(f,now)&&f.provider_status==='NS'&&!f.fixture_change_hold&&Number.isFinite(saved)&&saved<=now&&kick-saved>60000&&Date.parse(f.kickoff_at)===kick&&c.zones.every(function(z){return localDateSerial(saved,z)===localDateSerial(kick,z);}))return out('DECISION','Local Day 1: Final decision',day);
    return out('HOLD','Local Day 1: Final outcome not verified',day);
  }
var bibleReviewBank=[{"id":"Q01","day":8,"q":"Is this the right fixture, with the correct teams, league, season, round, kickoff and status?","title":"Identity"},{"id":"Q02","day":8,"q":"Is the home side at its usual ground, a different ground or a neutral venue?","title":"Venue"},{"id":"Q03","day":8,"q":"Is this a league match, cup tie, second leg or friendly, and what result is needed?","title":"Competition rules"},{"id":"Q36","day":8,"q":"What sources, fixture IDs, dates, minutes and sample sizes support the finding, and were they available before kickoff?","title":"Provenance and timing"},{"id":"Q37","day":8,"q":"Are sources independent; what if they disagree?","title":"Source agreement"},{"id":"Q38","day":8,"q":"Is the answer a genuine zero, not collected, unavailable, disputed or not applicable?","title":"Missing evidence"},{"id":"Q04","day":7,"q":"What were the positions and games played before kickoff?","title":"Pre-match table"},{"id":"Q05","day":7,"q":"What is at stake, and what supports it?","title":"Incentives"},{"id":"Q06","day":7,"q":"What do the last five and ten completed matches show, including dates, scores and opponents?","title":"Recent results"},{"id":"Q07","day":7,"q":"How do the host at home and visitor away compare with their overall records?","title":"Home and away"},{"id":"Q08","day":7,"q":"Do opponent quality, cups, dismissals or outliers explain apparent form?","title":"Form distortion"},{"id":"Q09","day":7,"q":"Do results agree with shot quality and chances created or conceded?","title":"Chances versus goals"},{"id":"Q10","day":7,"q":"What changes in manager, squad, formation or approach make older matches less comparable?","title":"Recent change"},{"id":"Q11","day":6,"q":"What happened in previous meetings, and who hosted at which ground?","title":"Team history"},{"id":"Q21","day":6,"q":"How does each side usually press, defend and attack, and has it changed?","title":"Playing style"},{"id":"Q23","day":6,"q":"How does each side behave when ahead, level or behind?","title":"Game state"},{"id":"Q26","day":6,"q":"What has each expected starter or key substitute contributed in comparable roles and minutes?","title":"Individual contribution"},{"id":"Q42","day":6,"q":"Is the same history counted in form, venue and head-to-head?","title":"Double counting"},{"id":"Q12","day":5,"q":"Has the lower-ranked host repeatedly troubled this visitor at this exact ground, even when the visitor ranked higher at the time?","title":"Challenge the favourite"},{"id":"Q13","day":5,"q":"Is this pattern unusual against comparable opponents, not just normal home performance?","title":"Comparison group"},{"id":"Q14","day":5,"q":"Is there repeated evidence of how the host causes problems?","title":"Mechanism"},{"id":"Q15","day":5,"q":"What weakens or contradicts the historical pattern?","title":"Counterexamples"},{"id":"Q22","day":5,"q":"Where might one team exploit the other: width, set plays, transitions or build-up pressure?","title":"Tactical weakness"},{"id":"Q31","day":5,"q":"Is a surprising result a repeatable matchup issue or one exceptional game?","title":"Repeatability"},{"id":"Q32","day":5,"q":"Is there evidence for why the match went that way, or only a score and timeline?","title":"Explanation"},{"id":"Q33","day":5,"q":"Was an unusual booking for the challenge, tactical misconduct, dissent or something else?","title":"Unusual card"},{"id":"Q34","day":5,"q":"Did a red card, penalty, own goal, keeper error or finishing swing distort the result?","title":"Distorting incident"},{"id":"Q35","day":5,"q":"Did a new manager, big transfer, injury return or changed role invalidate earlier evidence?","title":"Regime change"},{"id":"Q41","day":5,"q":"What is the strongest case against the baseline, including credible home, draw and away paths?","title":"Challenge the baseline"},{"id":"Q16","day":4,"q":"Who is current, expected, confirmed or unavailable, including transfers and loans?","title":"Squad identity"},{"id":"Q17","day":4,"q":"Who is injured, suspended, doubtful, returning or likely rested, and how fresh is the source?","title":"Availability"},{"id":"Q18","day":4,"q":"Who replaces a missing player, and what changes in role or style?","title":"Replacement"},{"id":"Q19","day":4,"q":"Who creates chances, takes set pieces, defends crosses and organises the back line?","title":"Responsibilities"},{"id":"Q20","day":4,"q":"Who carries recent minutes and where is there evidence of fatigue, rotation or reduced depth?","title":"Workload"},{"id":"Q24","day":4,"q":"Do rest, travel, weather, pitch, crowd or kickoff differ in a meaningful way?","title":"Conditions"},{"id":"Q25","day":4,"q":"Who is officiating and what relevant team or player history is verified?","title":"Referee"},{"id":"Q27","day":4,"q":"Which expected player duels could change the match?","title":"Individual duel"},{"id":"Q28","day":4,"q":"Was it the same fixture, shared minutes, overlapping roles or a directly evidenced interaction?","title":"Proven interaction"},{"id":"Q29","day":4,"q":"Which teammate combinations matter, and how did they perform together or apart?","title":"Partnerships"},{"id":"Q30","day":4,"q":"How has the player performed against this opponent, venue, manager or referee?","title":"Specific player history"},{"id":"Q43","day":3,"q":"Which findings should affect estimates, be shown only, or remain out?","title":"Evidence action"},{"id":"Q44","day":3,"q":"Can the probabilities agree with the same possible match outcomes?","title":"Cross-outcome consistency"},{"id":"Q46","day":3,"q":"Can we reproduce the exact pre-kickoff assessment?","title":"Reproducibility"},{"id":"Q39","day":2,"q":"What changed after the first review in availability, venue, kickoff or conditions?","title":"Late evidence"},{"id":"Q40","day":2,"q":"What needs rerunning, what stays unchanged and why?","title":"Dependency and revision"},{"id":"Q45","day":1,"q":"Can Edge explain the output, what could make it wrong and when it must hold?","title":"Final pre-match call"},{"id":"Q47","day":0,"q":"Did the match follow the expected scenario, or did something else decide it?","title":"Result versus reasoning"},{"id":"Q48","day":0,"q":"If Edge warned of an upset, did the predicted matchup issue actually occur?","title":"Upset follow-through"},{"id":"Q49","day":0,"q":"Does the additional question improve performance on unseen matches across scopes?","title":"Out-of-sample testing"},{"id":"Q50","day":0,"q":"Should the question remain in scoring, become conditional or be removed from scoring?","title":"Keep, restrict or retire"},{"id":"M25","day":8,"q":"Is the fixture postponed, interrupted, abandoned or rescheduled, and what can safely remain valid?","title":"Interrupted, abandoned or rescheduled matches"},{"id":"M01","day":6,"q":"What supports a home win, draw or away win in regulation, and what is the strongest credible path for each?","title":"Win / draw / win"},{"id":"M02","day":6,"q":"How do double chance, draw-no-bet and handicap outcomes follow from the regulation score distribution, including pushes and split lines?","title":"Double chance, draw-no-bet and handicaps"},{"id":"M03","day":6,"q":"What supports qualification separately from the regulation result, extra time and a shootout?","title":"Qualification, extra time and penalties"},{"id":"M04","day":6,"q":"What is the evidence for each over/under goals line after separating ordinary matches from outliers?","title":"Total goals, over / under"},{"id":"M05","day":6,"q":"What goal distribution does each team support, and does it add up consistently to the match total?","title":"Goals by team"},{"id":"M06","day":6,"q":"What supports both teams scoring or either team keeping a clean sheet, and do these agree with the same score distribution?","title":"Both teams to score and clean sheets"},{"id":"M07","day":6,"q":"Do exact scores, goal bands and margins agree, including the probability of scorelines not displayed?","title":"Correct score, exact goals, goal bands and winning margin"},{"id":"M08","day":6,"q":"What supports each half and the half-time/full-time combination without contradicting the full match?","title":"First half, second half and half-time/full-time"},{"id":"M09","day":6,"q":"What supports first or next scorer team and timing, and have we included the possibility of no goal?","title":"First or next team to score, timing and no-goal state"},{"id":"M10","day":4,"q":"What supports each total corners line after adjusting for opposition and score state?","title":"Corners, over / under"},{"id":"M11","day":4,"q":"What supports each team's corners, who wins the corner count, and where are ties or pushes possible?","title":"Team corners, most corners, spread and ties"},{"id":"M12","day":4,"q":"What evidence supports first corner and corners by half, and is timing coverage reliable?","title":"First-half, second-half and first corner"},{"id":"M13","day":4,"q":"What supports total and team cards after accounting for the matchup, referee and score state?","title":"Match cards and team cards"},{"id":"M14","day":4,"q":"Which counts are we predicting: yellows, straight reds, second cautions, dismissals or card points?","title":"Yellow, red, second yellow and card points"},{"id":"M15","day":4,"q":"Does the player's role, expected minutes and relevant history support any player-card or first-card assessment?","title":"Player card and first card"},{"id":"M16","day":4,"q":"What supports fouls committed and suffered, and are those events attributed correctly without treating cards as a proxy?","title":"Fouls committed and fouls suffered"},{"id":"M17","day":4,"q":"What supports team shots, shots on target and blocked attempts under the same event definitions?","title":"Team shots, shots on target and blocked attempts"},{"id":"M18","day":4,"q":"Does this player's role and likely time on the pitch support shots or shots on target?","title":"Player shots and shots on target"},{"id":"M19","day":4,"q":"Does the evidence support a named goalscorer, assist provider, or headed or set-piece goal under the stated definition?","title":"Goalscorers, assists and headed or set-piece goals"},{"id":"M20","day":4,"q":"How many saves could the goalkeeper face given the opponent's eligible on-target chances and the confirmed keeper?","title":"Goalkeeper saves"},{"id":"M21","day":4,"q":"Are possession, passes and other player counts comparable across sources, roles, minutes and match states?","title":"Possession, passes and other player counts"},{"id":"M22","day":4,"q":"Is there enough reliable, comparable evidence to assess penalties, VAR, offsides or other rare events?","title":"Penalties, VAR, offsides and other rare events"},{"id":"M23","day":3,"q":"Can all components of a combined outcome occur together, and does the combined probability account for dependence?","title":"Combined outcomes and same-match scenarios"},{"id":"M26","day":3,"q":"Do the event definition, model and actual evidence support this outcome, or should we hold it?","title":"Unsupported, new or low-coverage outcomes"},{"id":"M24","day":2,"q":"What changed in the lineup, and which team, player and combined outcomes must be rechecked?","title":"Late changed lineup and linked outputs"},{"id":"M28","day":1,"q":"Does the outcome qualify for this publication stage, and do we still have enough time to verify before cutoff?","title":"Publication stage and late deadline"},{"id":"M27","day":0,"q":"How should we grade genuine results or later corrections without changing the locked forecast?","title":"Settlement and later corrections"},{"id":"W09","day":8,"q":"Does the nominal home side have any of its usual home advantage at the replacement ground?","title":"The official host is playing at a different ground."},{"id":"W03","day":7,"q":"Does the five-win streak survive comparison with stronger opposition?","title":"Five wins look strong, but most were against weaker opposition."},{"id":"W08","day":7,"q":"Does needing only a draw change the stronger side’s credible match paths?","title":"The stronger side only needs a draw."},{"id":"W01","day":5,"q":"What does a first recorded yellow actually tell us about the player’s next match?","title":"A rarely penalised player gets a first recorded yellow."},{"id":"W02","day":5,"q":"Does the weak host have a repeatable advantage against this opponent at this exact ground?","title":"A weak host repeatedly beats the leader at this exact ground."},{"id":"W04","day":5,"q":"How much of the heavy defeat reflected the early red card rather than ordinary team strength?","title":"An early red card preceded a heavy defeat."},{"id":"W05","day":5,"q":"Does the old matchup pattern survive a change of ground, coach or squad?","title":"The historical bogey team changes ground, manager or squad."},{"id":"W06","day":4,"q":"Can the star still play the same role without the teammate who enables it?","title":"A star is available but the player who makes that role work is missing."},{"id":"W07","day":4,"q":"Do the same names on the team sheet mean the same tactical roles?","title":"The same players start but one changes role."},{"id":"W10","day":4,"q":"Is the referee’s average relevant to this competition and specific matchup?","title":"A referee has a high card average, but this matchup has been clean."},{"id":"W11","day":4,"q":"Is there evidence that the weather forecast changes this fixture’s outcomes?","title":"Severe weather is forecast but there’s no comparable evidence."},{"id":"W12","day":4,"q":"Which sources can confirm the player’s availability, and what depends on the answer?","title":"Conflicting reports say a key player is out or starts."},{"id":"W13","day":3,"q":"state. Can these predictions coexist under the same match scope, assumptions and probability rules?","title":"Two probabilities cannot both be right or depend on the same match"},{"id":"W14","day":0,"q":"Did Edge identify why the upset occurred, or merely name the right outcome?","title":"The upset happens, but for a different reason than Edge gave."},{"id":"N01","day":9,"q":"Which player, club, league, coach and official team-news sources are approved for this fixture and permitted for this use?","title":"Scout news and evidence"},{"id":"N02","day":9,"q":"What was actually reported, when was it published and first seen, and which fixture, player or coach does it relate to?","title":"Scout news and evidence"},{"id":"N03","day":8,"q":"Are these independent sources, or are they repeating the same original claim?","title":"Scout news and evidence"},{"id":"N04","day":7,"q":"Is this news genuinely new, or is an old injury, transfer or quote being presented as current?","title":"Scout news and evidence"},{"id":"N05","day":6,"q":"Did an injury report confirm absence, report doubt, or only describe a training session?","title":"Scout news and evidence"},{"id":"N06","day":5,"q":"Does a confirmed coaching change or departure actually change the likely setup for this match?","title":"Scout news and evidence"},{"id":"N07","day":4,"q":"Who can deputise, and do their expected role, minutes or set-piece duties change specific outcomes?","title":"Scout news and evidence"},{"id":"N08","day":4,"q":"Are team reports, coach quotes and lineup information confirmed for this specific fixture, or are they projected or conflicting?","title":"Scout news and evidence"},{"id":"N09","day":3,"q":"Does the latest evidence change a number, the explanation only, or neither?","title":"Scout news and evidence"},{"id":"N10","day":2,"q":"Is a change in odds supported by a verified football update, or is it only a reason to investigate?","title":"Scout news and evidence"},{"id":"N11","day":1,"q":"Did a confirmed lineup, withdrawal or other material correction arrive early enough to verify and rerun the affected outcomes before kickoff?","title":"Scout news and evidence"},{"id":"N12","day":1,"q":"Is the reported change actually new, late, retracted, or available only after the pre-match cutoff?","title":"Scout news and evidence"},{"id":"C01","day":3,"q":"Do all assertions concern the same fixture, period, counting definition, condition and version?","title":"Check matching scope first"},{"id":"C02","day":3,"q":"Do home win, draw and away win each lie from 0% to 100% and sum to 100% before display rounding?","title":"Complete result probabilities"},{"id":"C03","day":3,"q":"Are BTTS Yes and No, or equivalent opposing outcomes, complements in the same scope?","title":"Complementary events"},{"id":"C04","day":3,"q":"Does Over 3.5 ever exceed Over 2.5 for the same total? Does Under 2.5 ever exceed Under 3.5?","title":"Nested goal, corner and card lines"},{"id":"C05","day":3,"q":"Is BTTS Yes at most each team’s chance of scoring and at most Over 1.5 overall?","title":"Both sides scoring"},{"id":"C06","day":3,"q":"Does home clean sheet equal away no-goal? Does away clean sheet equal home no-goal?","title":"Clean sheets and team goals"},{"id":"C07","day":3,"q":"Is the probability for 2-1 no larger than home win, BTTS Yes and Over 2.5 individually? Do disjoint exact scores fit the published distribution?","title":"Correct scores and wider events"},{"id":"C08","day":3,"q":"Does 1X equal home win plus draw? Is a draw reported distinctly as a push in draw-no-bet?","title":"Double chance and draw-no-bet"},{"id":"C09","day":3,"q":"Does a first-half event imply that same event in full time? Can a joint simulation assign more first-half goals or corners than full-match totals?","title":"Segment and whole counts"},{"id":"C10","day":3,"q":"For each supported path, do both team counts add to the total under the same event definitions?","title":"Teams and combined counts"},{"id":"C11","day":3,"q":"Are shots on target bounded by total shots when the source uses that inclusive definition?","title":"Shot categories"},{"id":"C12","day":3,"q":"Is a combined outcome no larger than its least likely component and no smaller than their mathematically possible minimum?","title":"Joint outcomes"},{"id":"C13","day":3,"q":"Are raw yellow/red events distinguished from dismissals, second cautions, team staff cards and points?","title":"Card-count classes"},{"id":"C14","day":3,"q":"Do all combined values, text and claims belong to compatible review versions, and are all called locked only if eligible?","title":"Stage and evidence"},{"id":"C15","day":3,"q":"Can both signals be true, such as a stronger visitor overall and a weak same-ground record?","title":"Evidence disagreement versus impossibility"},{"id":"C16","day":3,"q":"Can we release independent outputs without leaking a held assumption into them?","title":"Cross-family dependency"}];
bibleReviewBank=bibleReviewBank.concat([{"id":"X01","day":8,"q":"Does an apparently independent signal come from a shared data feed or copied report?","title":"Does an apparently independent signal come from a shared data feed or copied report?"},{"id":"X06","day":8,"q":"Are goals and events attributed to the correct team and event type?","title":"Are goals and events attributed to the correct team and event type?"},{"id":"X07","day":8,"q":"Does missing coverage concentrate in specific teams, leagues or event types?","title":"Does missing coverage concentrate in specific teams, leagues or event types?"},{"id":"X08","day":8,"q":"Was the information available early enough for the phase being audited?","title":"Was the information available early enough for the phase being audited?"},{"id":"X02","day":7,"q":"Can a tactical change be distinguished from the change in opponents?","title":"Can a tactical change be distinguished from the change in opponents?"},{"id":"X04","day":7,"q":"What if season averages and a relevant subgroup point in opposite directions?","title":"What if season averages and a relevant subgroup point in opposite directions?"},{"id":"X05","day":7,"q":"Did promoted or relegated sides bring comparable numbers from a different level?","title":"Did promoted or relegated sides bring comparable numbers from a different level?"},{"id":"X10","day":7,"q":"Are set-piece opportunities and conversion telling different stories?","title":"Are set-piece opportunities and conversion telling different stories?"},{"id":"X16","day":7,"q":"Are two features measuring the same underlying event?","title":"Are two features measuring the same underlying event?"},{"id":"X19","day":7,"q":"Is a neutral baseline being described as evidence of no effect?","title":"Is a neutral baseline being described as evidence of no effect?"},{"id":"X03","day":6,"q":"How does the side behave when it concedes first against an opponent of this strength?","title":"How does the side behave when it concedes first against an opponent of this strength?"},{"id":"X13","day":6,"q":"Did the team change strategy when defending an aggregate lead rather than a league lead?","title":"Did the team change strategy when defending an aggregate lead rather than a league lead?"},{"id":"X20","day":6,"q":"Could the same result have very different paths for goals, corners and cards?","title":"Could the same result have very different paths for goals, corners and cards?"},{"id":"X11","day":5,"q":"Can two rival scenarios explain the same evidence but lead to opposite outcomes?","title":"Can two rival scenarios explain the same evidence but lead to opposite outcomes?"},{"id":"X17","day":5,"q":"What visible evidence would make us reverse our favourite or just weaken it?","title":"What visible evidence would make us reverse our favourite or just weaken it?"},{"id":"X09","day":4,"q":"Could a player’s disciplinary rate change because of who he faces rather than who he is?","title":"Could a player’s disciplinary rate change because of who he faces rather than who he is?"},{"id":"X12","day":4,"q":"Are we confusing the player starting, playing any minutes and playing enough minutes?","title":"Are we confusing the player starting, playing any minutes and playing enough minutes?"},{"id":"X14","day":4,"q":"Could changed fixture spacing or venue shift only part of the forecast?","title":"Could changed fixture spacing or venue shift only part of the forecast?"},{"id":"X15","day":4,"q":"Does an injury or disciplinary report affect availability, performance or neither yet?","title":"Does an injury or disciplinary report affect availability, performance or neither yet?"},{"id":"X18","day":3,"q":"Is a published explanation using the same assumptions as the displayed outcomes?","title":"Is a published explanation using the same assumptions as the displayed outcomes?"},{"id":"X22","day":3,"q":"Do displayed percentages use the same time, units and source definitions?","title":"Do displayed percentages use the same time, units and source definitions?"},{"id":"X24","day":3,"q":"What if a contradiction remains near kickoff but only affects one family?","title":"What if a contradiction remains near kickoff but only affects one family?"},{"id":"X21","day":2,"q":"Can one component of a combined assessment become invalid after an update?","title":"Can one component of a combined assessment become invalid after an update?"},{"id":"X23","day":1,"q":"Could our evaluation unfairly exclude difficult leagues or held matches?","title":"Could our evaluation unfairly exclude difficult leagues or held matches?"}]);
function reviewAnswers(f,info){
  if(info.state==='PRIVATE')return []; const undated=!Number.isInteger(info.day)||info.state==='CLOSED';
  const c=f.scout_context?.schema_version==='scout-match-context-v1'?f.scout_context:{};
  const kickoff=Date.parse(f.current_kickoff_at||f.kickoff_at),now=Date.now();
  const validTime=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=now&&Date.parse(x)<kickoff;
  const ts=x=>fmt(x);
  const teams=[[f.home_team,c.home],[f.away_team,c.away]];
  function facts(code){
    if(code==='Q01'&&typeof f.fixture_id==='string'&&f.home_team&&f.away_team&&Number.isFinite(kickoff)&&validTime(f.schedule_details_observed_at)){
      return 'Saved Scout fixture: '+f.home_team+' vs '+f.away_team+'. Kickoff: '+ts(new Date(kickoff).toISOString())+'. Schedule saved '+ts(f.schedule_details_observed_at)+'. Fixture ID: '+(f.provider_fixture_id||f.fixture_id)+'. This confirms the saved fixture details, not whether kickoff may change.';
    }
    if(code==='Q04'){
      const list=teams.filter(([,o])=>Number.isInteger(o?.standing?.rank)&&o.standing.rank>0&&validTime(o.standing.observed_at)).map(([t,o])=>t+': '+o.standing.rank+(Number.isInteger(o.standing.played)?', '+o.standing.played+' played':'')+' (Scout standings saved '+ts(o.standing.observed_at)+')');
      if(list.length)return list.join('; ')+'.';
    }
    if(code==='Q06'&&!f.card_model_history_held){
      const list=teams.filter(([,o])=>validTime(o?.recent_form?.observed_at)&&Array.isArray(o.recent_form.matches)).map(([t,o])=>{
        const rows=o.recent_form.matches.filter(m=>m.fixture_id&&validTime(m.kickoff_at)&&/^[WDL]$/.test(m.outcome||'')).sort((a,b)=>Date.parse(b.kickoff_at)-Date.parse(a.kickoff_at)).slice(0,5);
        return rows.length?t+': '+rows.map(m=>m.outcome+' ('+ts(m.kickoff_at)+', fixture '+m.fixture_id+')').join(', ')+'; list saved '+ts(o.recent_form.observed_at):null;
      }).filter(Boolean);
      if(list.length)return 'Saved results, newest first (up to five per team; not a ten-match analysis). '+list.join('. ')+'.';
    }
    return null;
  }
  const rows=bibleReviewBank.filter(r=>undated?['Q01','Q04','Q06'].includes(r.id):r.day>=info.day&&r.day>=1&&r.day<=8&&r.id[0]!=='W').sort((a,b)=>b.day-a.day||a.id.localeCompare(b.id)).map(r=>({...r,answer:facts(r.id)})); return undated?rows.filter(r=>r.answer):rows;
}
function reviewReason(f){
 const b=f.bible_v2;
 if(b){
 if(b.reason==='PROVIDER_MATCH_STATS_UNSUPPORTED')return 'This competition lacks the match statistics required for this review.';
 if(b.reason==='ARCHIVE_REQUIRED /teams/statistics')return 'A team played again after the latest usable statistics, or its statistics are missing.';
 if(b.reason==='ARCHIVE_REQUIRED /fixtures/statistics')return 'A previous match still needs verified statistics.';
 if((Array.isArray(b.holds)?b.holds:[]).includes('IDENTITY_CONFLICT'))return 'Team or kickoff details disagree. The match needs verification.';
 if((Array.isArray(b.holds)?b.holds:[]).includes('VENUE_UNVERIFIED'))return 'The venue or its local match date needs verification.';
 if((Array.isArray(b.holds)?b.holds:[]).some(x=>/^C[0-9][0-9]$/.test(x)))return 'The outcome checks found a contradiction. The affected selection is on hold.';
 if(b.reason==='TEAM_HISTORY_CHECKPOINT_STALE')return 'The team history needs refreshing.';
 if(b.reason==='CONFIRMATION_NEXT_CYCLE')return 'Waiting for the next kickoff confirmation.';
 }
 if(f.previous_outcome_cancelled)return 'The earlier prediction was cancelled. This fixture needs a fresh match-day review.';
 if(f.fixture_change_hold)return 'The fixture details changed. Scout must verify the new schedule.';
 const why=String(f.prediction_hold_reason||f.hold_reason||'');
 if(why==='TEAM_STATS_NOT_ARCHIVED'||why.startsWith('ARCHIVE_REQUIRED /teams/statistics'))return 'Current team statistics have not been verified.';
 if(why.startsWith('ARCHIVE_REQUIRED /fixtures/statistics'))return 'Statistics for a previous match still need verification.';
 if(why.startsWith('TEAM_HISTORY_CHECKPOINT'))return 'Recent team results need a fresh check.';
 if(why==='MATCH_DAY_VENUE_TIMEZONE_UNVERIFIED'&&!fixtureClock(f,Date.now()))return 'The local match day still needs confirmation.';
 if(why==='HOME_GROUND_LOCAL_DAY_UNRESOLVED')return 'The home ground is assumed, but the possible local clocks do not yet establish one match day.';
 if(why==='VENUE_CONFLICT_OR_NEUTRAL')return 'The venue evidence is conflicting or indicates a neutral ground.';
 if(why==='IDENTITY_CONFLICT')return 'The fixture details disagree across sources.';
 if(why==='ARCHIVE_ONLY_NO_LIVE_PREDICTION')return 'The schedule is available. No verified decision has been recorded.';
 return '';
}
function venueHoldExplanation(f,info){
  if(reviewReason(f))return reviewReason(f);
  const listed=[f.venue_name, f.venue_city].filter(Boolean).join(', ');
  if(f.status==='HELD'&&f.hold_reason==='ARCHIVE_ONLY_NO_LIVE_PREDICTION'){
    return (f.venue_name?'Scout lists '+listed+' for this match. ':'')+'Scout has saved the schedule, but Edge has no verified forecast to publish.';
  }
  if(!Number.isInteger(info.day)){
    if(f.venue_name)return 'Scout lists '+listed+'. The venue’s local match day is not verified, so Edge has not published a final outcome.';
    if(f.venue_city||f.venue_id)return 'The stadium is not verified'+(f.venue_city?' (Scout lists '+f.venue_city+')':'')+'. Edge has not published a final outcome.';
    return 'The stadium has not been confirmed. The home team’s usual ground is only a working assumption, not a verified venue. Edge has not published a final outcome.';
  }
  if(f.status==='SAVED_PREMATCH')return 'An earlier forecast is saved. It is not a verified match-day decision.';
  return 'Edge has not verified a match-day decision for this fixture.';
}
function dayStory(f,info,now){
  const ctx=f.scout_context?.schema_version==='scout-match-context-v1'?f.scout_context:{};
  const kickoff=Date.parse(f.current_kickoff_at||f.kickoff_at);
  const dated=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&Date.parse(x)<kickoff&&Date.parse(x)<=now;
  const side=(name,v)=>{
    const rank=Number.isInteger(v?.standing?.rank)&&v.standing.rank>0&&dated(v.standing.observed_at)?v.standing:null;
    const map=new Map();
    if(!f.card_model_history_held&&dated(v?.recent_form?.observed_at)&&Array.isArray(v.recent_form.matches)){
      for(const m of v.recent_form.matches)if(m.fixture_id&&dated(m.kickoff_at)&&/^[WDL]$/.test(m.outcome||''))map.set(String(m.fixture_id),m);
    }
    const games=Array.from(map.values()).sort((a,b)=>Date.parse(b.kickoff_at)-Date.parse(a.kickoff_at)).slice(0,5);
    return {name,rank,games,formDate:games.length?v.recent_form.observed_at:null,w:games.filter(x=>x.outcome==='W').length,d:games.filter(x=>x.outcome==='D').length,l:games.filter(x=>x.outcome==='L').length};
  };
  const h=side(f.home_team,ctx.home),a=side(f.away_team,ctx.away);
  const titleByDay={8:'The fixture opens',7:'What the early evidence says',6:'The first read on the matchup',5:'What could change the picture',4:'Players and match conditions',3:'Checking the evidence together',2:'The latest verified picture',1:'Match-day review'};
  const before=info.state==='CLOSED',day=!before&&Number.isInteger(info.day)?info.day:null;
  function title(){return day?'Local Day '+day+' — '+titleByDay[day]:before?'What was known before kickoff':'Local review day awaiting confirmation';}
  const body=[],sources=[];
  if(day===8){
    body.push(f.home_team+' host '+f.away_team+' in '+(f.competition||'this competition')+'. The saved kickoff is '+fmt(f.kickoff_at)+(f.venue_name?' at '+f.venue_name:'')+'. This opens the review. Form and other supporting evidence are considered from Day 7.');
    if(dated(f.schedule_details_observed_at))sources.push('Fixture schedule saved '+fmt(f.schedule_details_observed_at)+'.');
    return {title:title(),body,sources};
  }
  const win=n=>n+' '+(n===1?'win':'wins'),draw=n=>n+' '+(n===1?'draw':'draws'),loss=n=>n+' '+(n===1?'loss':'losses');
  const sameTable=h.rank&&a.rank&&h.rank.group&&h.rank.group===a.rank.group&&h.rank.source_sha256&&h.rank.source_sha256===a.rank.source_sha256; if(sameTable&&h.rank.rank!==a.rank.rank){
    const higher=h.rank.rank<a.rank.rank?h:a, lower=higher===h?a:h;
    body.push(higher.name+' sit higher in Scout’s saved table: '+higher.rank.rank+' vs '+lower.rank.rank+' for '+lower.name+'.');
  }else{
    const have=[h,a].filter(x=>x.rank);
    if(have.length)body.push(have.map(x=>x.name+' were '+x.rank.rank+' in the saved table').join('; ')+'.');
  }
  for(const x of [h,a]){
    if(x.rank)sources.push(x.name+' standings saved '+fmt(x.rank.observed_at)+'.');
    if(x.formDate)sources.push(x.name+' recent results saved '+fmt(x.formDate)+'.');
  }
  const inForm=[h,a].filter(x=>x.games.length);
  if(inForm.length){
    body.push(inForm.map(x=>x.l===0?x.name+' went unbeaten in the '+x.games.length+' saved matches ('+win(x.w)+', '+draw(x.d)+')':x.name+' recorded '+[win(x.w),draw(x.d),loss(x.l)].join(', ')+' across '+x.games.length+' saved matches').join('. ')+'.');
  }
  if(!body.length)body.push('The fixture is listed, but there isn’t enough dated evidence to publish a match insight yet.');
  else if(day!==7){
    const diff=sameTable&&h.games.length===a.games.length&&h.games.length>=3?(a.rank.rank-h.rank.rank)*(h.w-a.w):0;
    if(diff<0)body.push('The table and the recent win counts point in different directions. That’s worth investigating, not a reason to pick a winner.');
    else body.push('Recent results give context, but they don’t tell us whether either team has an edge at this stadium.');
  }
  if(day>=2&&day<=6)body.push('The review is still provisional.');
  if(info.state==='HOLD')body.push(venueHoldExplanation(f,info));
  if(before)body.push('This is the saved evidence, not a recreation of earlier daily updates.');
  return {title:title(),body,sources:[...new Set(sources)]};
}
function renderHomeAwayForm(area,f,info,now){
 const data=f.home_away_form, kickoff=Date.parse(f.kickoff_at), built=Date.parse(data?.built_at);
 if(!data||data.schema!=='scout-home-away-form-v1'||data.fixture_id!==f.fixture_id||
   Date.parse(data.kickoff_at)!==kickoff||!Number.isFinite(built)||built>now||!(built<kickoff)||
   (info.state!=='CLOSED'&&now-built>=6*3600000))return false;
 const names=[f.home_team,f.away_team], blocks=[];
 function verified(side){
  const card=data[side], cutoff=Date.parse(card?.observed_at),team=+f[side+'_team_id'];
  if(!card||card.side!==side||card.team_id!==team||card.competition_id!==f.competition_id||
    card.season!==f.season||!Number.isFinite(cutoff)||cutoff>built||built-cutoff>=6*3600000||
    !/^[a-f0-9]{64}$/.test(card.source_sha256||''))return null;
  function rows(list,role){
   if(!Array.isArray(list)||list.length>5)return [];
   const ids=new Set(),out=[];
   for(const r of list){
    if(!r||!Number.isSafeInteger(r.fixture_id)||r.fixture_id===f.provider_fixture_id||ids.has(r.fixture_id)||
      !['W','D','L'].includes(r.outcome)||!['home','away'].includes(r.role)||
      (role&&(r.role!==role||r.neutral===true))||
      !Number.isFinite(Date.parse(r.kickoff_at))||Date.parse(r.kickoff_at)>=cutoff)return [];
    ids.add(r.fixture_id);out.push(r);
   }
   return out.sort((x,y)=>Date.parse(y.kickoff_at)-Date.parse(x.kickoff_at)||y.fixture_id-x.fixture_id);
  }
  return {overall:rows(card.overall),venue:rows(card.venue,side)};
 }
 const ver=[verified('home'),verified('away')];if(!ver.some(v=>v&&(v.overall.length||v.venue.length)))return false;
 const wrapper=node('section',undefined,'soccer-role-form');wrapper.setAttribute('aria-label','Overall form and home or away form');
 const words={W:'Win',D:'Draw',L:'Loss'};
 function tally(rows){const t={W:0,D:0,L:0};rows.forEach(r=>t[r.outcome]++);return t;}
 function line(container,rows,role){
  const line=node('div',undefined,'soccer-role-form__line');const roleText=role?' '+role:' overall';
  const label=rows.length===5?(role?'Last 5 '+role+' matches':'Last 5 matches · overall form'):'Verified'+roleText+' results ('+rows.length+' of 5)';
  line.appendChild(node('p',label,'soccer-role-form__label'));
  if(!rows.length){line.appendChild(node('p','No verified results in this sample.','soccer-role-form__meta'));container.appendChild(line);return;}
  const seq=node('div',undefined,'soccer-role-form__sequence');
  rows.forEach(r=>{const badge=node('span',r.outcome,'soccer-role-form__badge is-'+r.outcome.toLowerCase());
    badge.setAttribute('aria-label',words[r.outcome]);badge.title=words[r.outcome]+' · '+r.kickoff_at.slice(0,10);
    seq.appendChild(badge);});
  const t=tally(rows);seq.appendChild(node('span',t.W+'W · '+t.D+'D · '+t.L+'L','soccer-role-form__meta'));
  line.appendChild(seq);container.appendChild(line);
 }
 ['home','away'].forEach(function(side,i){
  const v=ver[i];const team=node('div',undefined,'soccer-role-form__team');
  team.appendChild(node('h5',names[i]));
  team.appendChild(node('p',i?'Away team':'Home team','soccer-role-form__meta'));
  line(team,v?.overall||[],null);line(team,v?.venue||[],side);wrapper.appendChild(team);
  if(v?.venue?.length){const t=tally(v.venue);blocks.push(names[i]+' recorded '+t.W+' '+(t.W===1?'win':'wins')+', '+t.D+' '+(t.D===1?'draw':'draws')+' and '+t.L+' '+(t.L===1?'loss':'losses')+' in '+v.venue.length+' listed '+side+' '+(v.venue.length===1?'match':'matches')+'.');}
 });
 wrapper.appendChild(node('h5','Home and away assessment'));
 if(blocks.length)wrapper.appendChild(node('p',blocks.join(' ')));
 wrapper.appendChild(node('p','Same competition and season. Latest first. Saved form, not a forecast.','soccer-role-form__meta'));
 area.appendChild(wrapper);return true;
}

function renderReview(box,f,info){
  if(info.state==='CLOSED'||showFinalOutcome(f,info))appendFixtureAuditHeadings(box,f);
  if(info.state==='PRIVATE')return;
  const story=dayStory(f,info,Date.now());
  const area=node('section',undefined,'fixture-evidence soccer-daily-story');
  area.dataset.reviewStage=info.state==='CLOSED'?'history':Number.isInteger(info.day)?'day-'+info.day:'hold';
  area.dataset.reviewState=info.state.toLowerCase();
  area.appendChild(node('h3','Daily match update'));
  area.appendChild(node('h4',story.title));
  const reviewCopyCorrections = [[/^Scout['\u2019]s schedule identifies this as a league match\.$/u,"This is a league match."],[/^Scout checked a saved league record against this fixture\. It matched the teams and kickoff; other opening checks are still unresolved\.$/u,"The saved league record agrees on the teams and kickoff. Other opening checks are still unresolved."],[/^Scout has conflicting saved fixture details\. Those details have not been confirmed\.$/u,"The saved fixture details disagree and have not been confirmed."],[/^Scout could not confirm the remaining opening checks from the records it could read\. No missing detail is assumed\.$/u,"The saved records did not confirm the remaining opening checks."],[/^The opening review could not verify this fixture against Scout['\u2019]s saved schedule\.$/u,"The opening review could not confirm this fixture against the saved schedule."],[/^Scout['\u2019]s saved fixture marks this as a neutral venue\.$/u,"The fixture record lists a neutral venue."],[/\bin Scout['\u2019]s saved standings\b/u,"in the saved standings"],[/^Scout['\u2019]s saved report for /u,"The saved report for "]];
function customerStoryLine(line){for(const [pattern,replacement] of reviewCopyCorrections){if(pattern.test(line))return line.replace(pattern,replacement);}return line;}
const saved=Object.values(f.bible_v2?.daily_stories_v1||{}).filter(x=>x&&Number.isInteger(x.day)&&x.day>=1&&x.day<=8&&Array.isArray(x.facts)&&x.facts.every(y=>typeof y==='string')&&Date.parse(x.at)<Date.parse(f.kickoff_at)&&Date.parse(x.at)<=Date.now()).sort((a,b)=>a.day-b.day);
  // Select a dated review by its venue-local review day, not by the SAST date tab.
  const localDay=Number.isInteger(info.day)?info.day:null;
  const current=localDay!==null?saved.find(x=>x.day===localDay):null;
  const visibleDay=localDay;
  const dateOnly=current?.date_basis==='MATCH_HUB_DATE_ONLY';
  const fallback=!current&&localDay===null&&info.state==='HOLD'&&!f.venue_assumption_changed&&!f.fixture_change_hold?saved.filter(x=>x.day>=2&&x.date_basis==='MATCH_HUB_DATE_ONLY').sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]:null;
  if(current?.title)area.querySelector('h4').textContent=dateOnly?'Calendar-date evidence — local review day separately shown':String(current.title).replace(/^(?:Local )?Day \d+\b/i,'Local Day '+localDay);
  if(fallback){
    area.appendChild(node('p','Saved calendar-date evidence is available, but the venue-local review day is not yet confirmed.'));
    for(const line of fallback.facts)area.appendChild(node('p',customerStoryLine(line)));
    area.appendChild(node('p','Evidence saved '+fmt(fallback.at)+'.','soccer-role-form__meta'));
  }
  if(current){
    for(const line of current.facts)area.appendChild(node('p',customerStoryLine(line)));
    area.appendChild(node('p','Review saved '+fmt(current.at)+'.','soccer-role-form__meta'));
  }else{
    if(!fallback)for(const p of story.body)area.appendChild(node('p',p));
    if(info.state!=='CLOSED')area.appendChild(node('p','No dated review has been saved for this stage yet.','soccer-role-form__meta'));
  }
  const earlier=saved.filter(x=>x!==current&&(info.state==='CLOSED'||Number.isInteger(visibleDay)&&x.day>visibleDay));
  if(earlier.length){
    const history=node('details',undefined,'soccer-role-form');
    history.appendChild(node('summary','Previous daily updates'));
    for(const item of earlier){
      history.appendChild(node('h5',(item.date_basis==='MATCH_HUB_DATE_ONLY'?'Calendar-date evidence: ':'Local review Day '+item.day+': ')+String(item.title).replace(/^Day \d+[: –—-]+/,'')));
      for(const line of item.facts)history.appendChild(node('p',customerStoryLine(line)));
      history.appendChild(node('p','Review saved '+fmt(item.at)+'.','soccer-role-form__meta'));
    }
    area.appendChild(history);
  }
  const audit=f.bible_v2;
  if(audit&&info.state!=='CLOSED'){
    if(audit.reasons?.some(x=>x.startsWith('VENUE_SPLIT_')))area.appendChild(node('p','Recent form and results at this type of ground point in different directions. The venue split is shown for context.'));
    if(audit.branches?.some(x=>x[0]==='W03'))area.appendChild(node('p','A five-win run needs an opponent-strength check before it can support a stronger forecast.'));
    if(f.review_generation===2&&info.state==='DECISION')area.appendChild(node('p','The earlier prediction was cancelled. A new match-day assessment passed the fixture check at '+fmt(f.confirmed)+'.'));
  }
  renderHomeAwayForm(area,f,info,Date.now());
  box.appendChild(area);
}
  function stageFor(f){return reviewStage(f,Date.now());}

  function showFinalOutcome(f,info){
    if(f.status!=='SAVED_PREMATCH')return false;
    if(!info.publisher)return false;
    if(f.fixture_change_hold||!(/^[a-f0-9]{64}$/i.test(f.prediction_record_sha256||'')))return false;
    return (info.state==='DECISION'&&!!day1Release(f,Date.now()))||(info.state==='CLOSED'&&!!f.result);
  }

  function stateClass(code){
    return 'lifecycle-badge lifecycle-badge--'+String(code||'').toLowerCase().replace(/_/g,'-');
  }

  function stageClass(code){
    var match=STAGES.find(function(s){return s.code===code;});
    return 'stage-badge stage-badge--'+(match?match.cls:'admitted');
  }

  function publishedPct(value){
    var n=Number(value);
    return Number.isFinite(n)?Math.min(n,95):null;
  }

  function accaLegLabel(leg){
    if(leg&&leg.customer_label)return leg.customer_label;
    var market=String(leg&&leg.market||'').toLowerCase(),selection=String(leg&&leg.selection||''),m=market.match(/_(\d+)_(\d+)$/),line=m?m[1]+'.'+m[2]:null,side=selection.indexOf('O')===0?'Over':'Under';
    if(/^corners_(over|under)_\d+_\d+$/.test(market))return side+' '+line+' corners';
    if(/^cards_(over|under)_\d+_\d+$/.test(market))return side+' '+line+' cards';
    if(/^yellow_cards_(over|under)_\d+_\d+$/.test(market))return side+' '+line+' yellow cards';
    if(/^booking_points_(over|under)_\d+_\d+$/.test(market))return side+' '+line+' booking points';
    if(/^(over|under)_\d+_\d+$/.test(market))return side+' '+line+' goals';
    if(market==='btts_yes')return 'Both teams to score – Yes';
    if(market==='btts_no')return 'Both teams to score – No';
    if(market.indexOf('double_chance_')===0)return 'Double chance '+market.replace('double_chance_','').toUpperCase();
    return leg&&leg.label?leg.label:market.replace(/_/g,' ');
  }

  function publishedConfidence(f){
    var customer=publishedPct(f.customer_published_confidence_pct);
    return customer===null?publishedPct(f.confidence_pct):customer;
  }

  function publishedOutcomes(f){
    return f.outcome_probabilities_pct||f.customer_published_outcome_probabilities_pct||null;
  }

  function progressiveFor(f, info, now) {
    var p=f.progressive_markets_v1,day=info.day,kickoff=Date.parse(f.kickoff_at);
    if(!info.publisher||(info.state!=='EVIDENCE'&&info.state!=='PROVISIONAL')||
      !Number.isInteger(day)||day<2||day>7||!p||p.schema!=='skcs-progressive-public-v1'||
      p.fixture_id!==f.fixture_id||!Number.isInteger(p.stage)||p.stage<day||p.stage>7||
      !(kickoff-now>60000)||f.provider_status!=='NS'||f.result||f.fixture_change_hold||
      f.venue_assumption_changed||(f.current_kickoff_at&&Date.parse(f.current_kickoff_at)!==kickoff))return null;
    return p;
  }
  const marketReviewTitles={8:'Fixture foundation',7:'Goals and scoring',6:'Corners',5:'Cards, discipline and penalties',4:'Halves and timing',3:'Player markets',2:'Results, handicaps and combinations',1:'Final assessment of all 42 market families'};

  function marketReview(info,p,allocation){
    if(!info.publisher||!Number.isInteger(info.day)||!marketReviewTitles[info.day])return null;
    const assigned=allocation?.[info.day]||[];
    const markets=Object.keys(p?.market_probabilities||{});
    return {title:marketReviewTitles[info.day],assigned,available:assigned.filter(key=>markets.includes(key)),earlier:markets.filter(key=>!assigned.includes(key))};
  }

  function marketFamilyName(key){
    return marketRegistry?.families?.find(item=>item.id===key)?.label||key.split('_').map(word=>word[0].toUpperCase()+word.slice(1)).join(' ');
  }

  function marketReviewSummary(f,info,p){
    const review=marketReview(info,p,data?.progressive_market_groups_v1);
    if(!review)return null;
    const section=node('section',undefined,'fixture-evidence');
    section.appendChild(node('strong',review.title));
    if(info.day<2||info.day>7)return section;
    const summary=review.assigned.length
      ?review.available.length+' of '+review.assigned.length+' families have a saved estimate for this review.'
      :'This review has no verified estimates yet.';
    section.appendChild(node('p',summary+(review.earlier.length?' Earlier reviews have '+review.earlier.length+' available.':'')));
    const details=node('details',undefined,'fixture-market-family');
    details.appendChild(node('summary','View '+review.title.toLowerCase()+' markets','fixture-market-family__summary'));
    details.addEventListener('toggle',function loadMarketReview(){
      if(!details.open)return;
      details.appendChild(renderProgressiveMarkets(f,p,review));
      details.removeEventListener('toggle',loadMarketReview);
    });
    section.appendChild(details);
    return section;
  }

  function renderProgressiveMarkets(f,p,review){
    var wrap=node('section',undefined,'fixture-market-tabs');
    wrap.setAttribute('aria-label','Provisional market estimates');
    wrap.appendChild(node('h3','Provisional market estimates','fixture-probabilities__title'));
    var catalogue=node('div',undefined,'fixture-market-catalogue');
    const probabilities=p?.market_probabilities||{};
    function renderFamily(key){
      var entry=[key,probabilities[key]];
      var heading=marketFamilyName(key);
      if(!entry[1]){
        catalogue.appendChild(node('p',heading+' — awaiting verified estimate','fixture-evidence'));
        return;
      }
      var details=node('details',undefined,'fixture-market-family fixture-market-family--available');
      var summary=node('summary',heading,'fixture-market-family__summary');
      var grid=node('div',undefined,'fixture-probabilities__grid');
      entry[1].forEach(function(x){
        if(Number.isFinite(x.probability_pct)&&x.probability_pct>=0&&x.probability_pct<=100)grid.appendChild(marketProbabilityCard(x.code,x.label||selectionLabel(entry[0],x.code,f),x.probability_pct,false));
      });
      if(grid.childNodes.length){details.append(summary,grid);catalogue.appendChild(details);}
    }
    if(review){
      if(review.assigned.length){
        catalogue.appendChild(node('h4',review.title));
        review.assigned.forEach(renderFamily);
      }
      if(review.earlier.length){
        catalogue.appendChild(node('h4','Available from earlier reviews'));
        review.earlier.forEach(renderFamily);
      }
    }else{
      Object.keys(probabilities).forEach(renderFamily);
    }
    wrap.appendChild(catalogue);
    return wrap;
  }

  function publishedMarkets(f){
    var v=f.market_probabilities||f.customer_published_market_probabilities||null;
    if(f.result||Date.now()>=Date.parse(f.kickoff_at))return v;
    var gate=day1Release(f,Date.now());
    if(!gate||!v)return null;
    return Object.fromEntries(Object.entries(v).filter(([k])=>Array.isArray(gate.verified_families)&&gate.verified_families.includes(k)));
  }

  function pickText(f){
    if(isArchivedSchedule(f))return 'Pre-match outlook unavailable';
    if(f.status!=='SAVED_PREMATCH')return 'No supported outcome';
    if(f.prediction==='home_win')return f.home_team;
    if(f.prediction==='away_win')return f.away_team;
    if(f.prediction==='draw')return 'Draw';
    return 'Outcome recorded before kickoff';
  }

  function summaryText(f){
    if(f.historical_score)return 'Final score '+f.historical_score.home+' - '+f.historical_score.away+'. Previous prediction cancelled.';
    if(f.previous_outcome_cancelled)return reviewReason(f);
    if(f.result)return 'Final score '+f.result.result.home+'–'+f.result.result.away+'. Recorded match outcome '+(f.result.is_correct?'correct':'incorrect')+'. Original pre-match record unchanged.';
    if(f.fixture_change_hold)return 'Kickoff changed after the outcome was recorded. Review required; original record retained.';
    if(isArchivedSchedule(f))return 'Schedule saved by Scout.';
    if(f.status==='HELD'&&data&&data.continuously_updated){
      var reasons={PREDICTION_SCOPE_NOT_AUTHORIZED:'Fixture visible for observation. Outcome evaluation is not enabled for this competition.',NO_PREMATCH_PREDICTION_SEALED:'The fixture started without a recorded pre-match outcome.',KICKOFF_TOO_CLOSE:'Kickoff is too close to record a new outcome safely.',RUN_CAPACITY_DEFERRED:'Waiting for scheduled evaluation; this fixture has not been assessed yet.',PROCESSING:'Evaluation is in progress; no outcome has been recorded yet.',UNL_HISTORY_UNVERIFIED:'Not enough verified completed-match history.',BELOW_MINIMUM_CONFIDENCE:'Below the existing confidence requirement.',EXISTING_UNFINISHED_SEAL_REQUIRES_REVIEW:'An earlier outcome record needs review before publication.',LIVE_PREDICTION_INPUT_UNAVAILABLE:'Required outcome evidence could not be verified.'};
      return reasons[f.hold_reason]||'On hold: '+String(f.hold_reason||'Evidence unavailable').replace(/_/g,' ').toLowerCase()+'.';
    }
    if(f.status==='HELD' && f.hold_reason==='INSUFFICIENT_COMPLETED_MATCH_HISTORY'){
      return 'Stopped at Evidence Review: insufficient completed-match history.';
    }
    if(f.status==='HELD'){
      return 'Stopped at Stability Review: below the existing confidence requirement.';
    }
    return 'Outcome recorded before kickoff. Result pending.';
  }

  function publicationText(f){
    if(f.fixture_change_hold)return 'Recommendation on hold: kickoff changed. Original pre-match record retained for review.';
    var p=f.customer_publication;if(!p)return '';
    var confidence=publishedConfidence(f);
    if(p.preferred_family==='1X2')return 'Most Supported Outcome: '+pickText(f)+' · Outcome Confidence: '+(confidence===null?'—':confidence.toFixed(2)+'%');
    var pick=p.secondary_recommendations&&p.secondary_recommendations[0];
    if(p.preferred_family==='SECONDARY_OUTCOMES'&&pick)return 'Most Supported Outcome: '+pick.name+' · Outcome Confidence: '+publishedPct(pick.confidence).toFixed(2)+'%';
    if(p.preferred_family==='SAME_MATCH_BET')return 'Most Supported Outcome: Same Match Bet — open this section.';
    if(p.preferred_family==='DOUBLE_CHANCE_AND_COMBINATIONS'&&p.double_chance[0])return 'Most Supported Outcome: '+p.double_chance[0].name+' · Outcome Confidence: '+publishedPct(p.double_chance[0].confidence).toFixed(2)+'%';
    return 'Match Outlook is available. No outcome currently meets the support threshold.';
  }

  function teamSearchTerm(value){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\u00df/g,'ss').replace(/[^a-z0-9\p{L}]+/gu,' ').trim();}
  function teamMatches(f,term){return !term||[f.home_team,f.away_team].some(function(name){var t=teamSearchTerm(name); return term.split(' ').every(function(word){return t.includes(word);});});}
  function inTeamSearchScope(f){return selectedDay===-1?!isUpcoming(f):isUpcoming(f)&&(selectedDay===0||matchesDay(f));}
  function selectedRows(){
    if(!data)return [];
    var date=ymdForOffset(selectedDay);
    return data.fixtures.filter(function(f){
      var info=stageFor(f);
      if(!(query?inTeamSearchScope(f):matchesDay(f)))return false;
      if(info.state==='PRIVATE')return false;
      if(competition&&competitionKey(f)!==competition)return false;
      if(lifecycle && info.state!==lifecycle)return false;
      if(!teamMatches(f,query))return false;
      return true;
    }).sort(function(a,b){if(query){var au=isUpcoming(a),bu=isUpcoming(b);if(au!==bu)return au?-1:1;if(!au)return b.kickoff_at.localeCompare(a.kickoff_at);}return String(fixtureKickoff(a)).localeCompare(String(fixtureKickoff(b)));});
  }

  function matchesDay(f){
    return selectedDay===-1?!isUpcoming(f):isUpcoming(f)&&ymd(fixtureKickoff(f))===ymdForOffset(selectedDay);
  }

  function renderDayTabs(){
    var root=$('day-tabs');
    root.replaceChildren();
    for(var i=0;i<9;i++){
      (function(offset){
        var b=node('button',undefined,'day-tab'+(selectedDay===offset?' day-tab--active':''));
        b.type='button';
        b.setAttribute('role','tab');
        b.setAttribute('aria-selected',selectedDay===offset?'true':'false');
        b.setAttribute('aria-controls','fixture-panel');
        b.dataset.day=String(offset);
        b.append(node('span',tabLabel(offset),'day-tab__label'),node('span',tabDate(offset),'day-tab__date'));
        b.addEventListener('click',function(){
          selectedDay=offset;
          detailId='';
          if(query)populateCompetitionFilter();
          render();
          announce(tabLabel(offset)+' selected — SAST calendar');
        });
        root.appendChild(b);
      })(i===8?-1:i);
    }
  }

  function funnelCard(stage,count,total){
    var card=node('article',undefined,'funnel-stage funnel-stage--'+stage.cls);
    var pct=total?Math.round((count/total)*100):0;
    card.append(
      node('span',String(STAGES.indexOf(stage)+1)+'.','funnel-stage__seq'),
      node('div','●','funnel-stage__icon'),
      node('p',stage.label,'funnel-stage__label'),
      node('p',String(count),'funnel-stage__count'),
      node('p',String(pct)+'%','funnel-stage__percent')
    );
    return card;
  }

  function renderFunnel(){
    var dayRows=data.fixtures.filter(matchesDay);
    var total=dayRows.length;
    var scope=dayRows.filter(isCatalogueFixture).length;
    var history=dayRows.filter(function(f){return f.status==='HELD'&&f.hold_reason==='INSUFFICIENT_COMPLETED_MATCH_HISTORY';}).length;
    var other=dayRows.filter(function(f){return f.status==='HELD'&&f.hold_reason!=='INSUFFICIENT_COMPLETED_MATCH_HISTORY'&&!isCatalogueFixture(f);}).length;
    var queued=dayRows.filter(function(f){return stageFor(f).state==='QUEUED';}).length;
    var admitted=total-scope,afterHistory=admitted-history-queued,passed=afterHistory-(other-queued);
    var values=[total,admitted,afterHistory,passed,passed,passed];
    var root=$('lifecycle-funnel');root.replaceChildren();
    STAGES.forEach(function(stage,i){root.appendChild(funnelCard(stage,values[i],total));});
  }

  function movementCard(label,value){
    var c=node('div',undefined,'movement-card');
    c.append(node('p',label,'movement-card__label'),node('p',String(value),'movement-card__value'));
    return c;
  }

  function renderMovement(){
    var dateRows=data.fixtures.filter(matchesDay);
    var complete=dateRows.filter(function(f){return f.status==='SAVED_PREMATCH';}).length;
    var scope=dateRows.filter(isCatalogueFixture).length;
    var history=dateRows.filter(function(f){return f.status==='HELD'&&f.hold_reason==='INSUFFICIENT_COMPLETED_MATCH_HISTORY';}).length;
    var queued=dateRows.filter(function(f){return stageFor(f).state==='QUEUED';}).length;
    var other=dateRows.length-complete-scope-history-queued;
    var root=$('movement-counters');
    root.replaceChildren(movementCard('Fixtures on selected day',dateRows.length),movementCard('Review complete',complete),movementCard('Catalogue only',scope),movementCard('Queued',queued),movementCard('Evidence holds',history+other),movementCard('History holds',history),movementCard('Pending results',dateRows.filter(function(f){return f.status==='SAVED_PREMATCH'&&!f.result;}).length));
  }

  function renderLegend(){
    var root=$('lifecycle-legend');
    root.replaceChildren(
      node('span','Lifecycle States:','smh-legend__title'),
      node('span','Review Complete',stateClass('FINAL_APPROVED')),
      node('span','On Hold',stateClass('HELD')),node('span','Queued',stateClass('QUEUED'))
    );
  }

  function renderChips(){
    var root=$('filter-chips');
    root.replaceChildren();
    if(lifecycle){
      root.appendChild(node('span',lifecycle==='HELD'?'On Hold':lifecycle==='QUEUED'?'Queued':'Review Complete','filter-chip'));
    }
    if(query){
      root.appendChild(node('span','Team: '+query,'filter-chip'));
    }
    $('clear-filters').hidden=!lifecycle&&!query;
  }

  function renderEdgeMind(){
    var all=data.fixtures.filter(matchesDay);
    var complete=all.filter(function(f){return f.status==='SAVED_PREMATCH';}).length;
    var scope=all.filter(isCatalogueFixture).length;
    var history=all.filter(function(f){return f.status==='HELD'&&f.hold_reason==='INSUFFICIENT_COMPLETED_MATCH_HISTORY';}).length;
    var queued=all.filter(function(f){return stageFor(f).state==='QUEUED';}).length;
    var other=all.length-complete-scope-history-queued;
    var root=$('edgemind-content');root.replaceChildren(node('p','Saved-evidence summary — no live inference.','smh-edgemind-mock-note'));
    var ul=node('ul',undefined,'smh-edgemind-list');
    [all.length+' fixtures in the selected day.',complete+' reached Review Complete.',scope+' are catalogue-only because outcome evaluation is not enabled.',queued+' are awaiting scheduled evaluation.',(history+other)+' are evidence HOLDs.','All shown outcomes were recorded before kickoff.'].forEach(function(t){var li=node('li');li.append(node('span','•','smh-edgemind-list__icon'),node('span',t));ul.appendChild(li);});
    root.appendChild(ul);
  }

  function renderTable(rows){
    var wrap=node('div',undefined,'fixture-table-wrap');
    var table=node('table',undefined,'fixture-table');
    var thead=node('thead');
    var hr=node('tr');
    ['Fixture','Competition','Kickoff (SAST / venue local)','Local review stage','Status / Evidence',''].forEach(function(t){hr.appendChild(node('th',t));});
    thead.appendChild(hr);
    table.appendChild(thead);

    const now=Date.now();
    rows.forEach(function(f,index){
      var body=node('tbody',undefined,'fixture-card');
      var info=reviewStage(f,now);
      var finalVisible=showFinalOutcome(f,info);
      var provisional=progressiveFor(f,info,now);
      var tr=node('tr',undefined,'fixture-card__overview');
      var teams=node('td',undefined,'fixture-card__teams');
      teams.setAttribute('data-label','Fixture');
      var teamWrap=node('div',undefined,'fixture-teams');
      teamWrap.appendChild(renderTeamPair(f));
      teams.appendChild(teamWrap);

      var comp=node('td',competitionLabel(f),'fixture-competition');comp.setAttribute('data-label','Competition');comp.title=competitionLabel(f);
      var ko=node('td',undefined,'fixture-card__kickoff');ko.setAttribute('data-label','Kickoff');ko.appendChild(node('div',fmt(fixtureKickoff(f))));var local=venueLocalKickoff(f,Date.now());if(local)ko.appendChild(node('div',local,'fixture-local-kickoff'));
      var st=node('td',undefined,'fixture-card__stage');st.setAttribute('data-label','Local review stage');st.appendChild(node('span',info.stateLabel,stateClass(info.state)));
      var sum=node('td',undefined,'fixture-card__summary');sum.setAttribute('data-label','Status / Evidence');
      if(finalVisible)sum.appendChild(node('strong','Match Outlook: '+pickText(f),'fixture-expected-outcome'));
      else sum.appendChild(node('strong',info.state==='CLOSED'?(f.historical_score?'Match completed':'No active outcome'):info.state==='HOLD'?(reviewReason(f)||'The match-day checks are incomplete.'):'Review in progress; no final outcome','fixture-expected-outcome'));
      var venueNote=venueAssumptionNote(f);if(venueNote)sum.appendChild(node('p',venueNote,'fixture-evidence'));
      if(finalVisible){
        var probs=publishedOutcomes(f);
        if(probs){
          sum.appendChild(node('div',f.home_team+' win '+Number(probs.home_win).toFixed(2)+'% · Draw '+Number(probs.draw).toFixed(2)+'% · '+f.away_team+' win '+Number(probs.away_win).toFixed(2)+'%','fixture-evidence'));
        }
        var confidence=publishedConfidence(f);
        sum.appendChild(node('div','Match Result Confidence: '+(confidence===null?'—':confidence.toFixed(2)+'%'),'fixture-evidence'));
      }
      const dailyMarkets=marketReviewSummary(f,info,provisional);
      if(dailyMarkets)sum.appendChild(dailyMarkets);
      if(!dailyMarkets||finalVisible||info.state==='CLOSED'||info.state==='HOLD'){
        sum.append(node('span',finalVisible||info.state==='CLOSED'?summaryText(f):'Open the fixture to review the available evidence.','fixture-summary'));
      }
      var action=node('td');action.setAttribute('data-label','Action');action.className='fixture-table__action-cell';
      var btn=node('button','View fixture','btn btn--ghost');
      btn.type='button';
      btn.addEventListener('click',function(){listScrollY=window.scrollY;detailId=detailKey(f);renderFixtures();});
      action.appendChild(btn);
      tr.append(teams,comp,ko,st,sum,action);
      body.appendChild(tr);

      if(finalVisible){
        var marketRow=node('tr',undefined,'fixture-table__markets-row');
        var marketCell=node('td');
        marketCell.colSpan=6;
        marketCell.className='fixture-table__markets-cell';
        marketCell.setAttribute('data-label','Markets');
        marketCell.appendChild(node('div','Markets — choose a tab','fixture-table__markets-heading'));
        marketCell.appendChild(renderFixtureMarketTabs(f,f.outcome_probabilities_pct,'list-'+index,true));
        marketRow.appendChild(marketCell);
        body.appendChild(marketRow);
      }
      table.appendChild(body);
    });
    wrap.appendChild(table);
    return wrap;
  }

  function detailKey(f){
    return f.fixture_id||f.prediction_record_id||f.pending_record_id||f.home_team+'|'+f.away_team;
  }

  function findDetail(){
    return data.fixtures.find(function(f){
      return (detailKey(f))===detailId;
    });
  }

  function marketProbabilityCard(code,label,value,selected){
    var shown=typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?value:null;
    var card=node('div',undefined,'fixture-probability'+(selected?' fixture-probability--selected':''));
    card.append(
      node('span',code,'fixture-probability__code'),
      node('strong',(shown===null?'—':shown.toFixed(2)+'%'),'fixture-probability__value'),
      node('span',label,'fixture-probability__label')
    );
    return card;
  }

  function renderUnavailableMarket(title,explanation,examples){
    var wrap=node('div',undefined,'fixture-market-empty');
    wrap.appendChild(node('h4',title));
    wrap.appendChild(node('p',explanation));
    if(examples)wrap.appendChild(node('p',examples,'fixture-evidence'));
    wrap.appendChild(node('p','SKCS does not invent a percentage when the required governed pre-match evidence was not saved.','fixture-evidence'));
    return wrap;
  }

  function registryFamilies(tab){
    if(!marketRegistry||!Array.isArray(marketRegistry.families))return [];
    return marketRegistry.families.filter(function(f){return f.tab===tab;});
  }

  function marketStatusText(status){
    if(status==='ACTIVE')return 'Active governed probability';
    if(status==='DERIVABLE')return 'Derived from governed probability';
    return 'Requires governed market evidence';
  }

  function selectionLabel(familyId,code,f){
    var raw=String(code||'');
    var home=f.home_team,away=f.away_team;
    var m;
    if(familyId==='total_goals'&&(m=raw.match(/^([OU])(\d+(?:\.\d+)?)$/)))return (m[1]==='O'?'Over ':'Under ')+m[2]+' goals';
    if(familyId==='team_total_goals'&&(m=raw.match(/^(HOME|AWAY)_([OU])(\d+(?:\.\d+)?)$/)))return (m[1]==='HOME'?home:away)+' '+(m[2]==='O'?'Over ':'Under ')+m[3]+' goals';
    if(familyId==='btts')return 'Both teams to score – '+(raw==='YES'?'Yes':'No');
    if(familyId==='clean_sheet'&&(m=raw.match(/^(HOME|AWAY)_YES$/)))return (m[1]==='HOME'?home:away)+' clean sheet';
    if(familyId==='win_to_nil'&&(m=raw.match(/^(HOME|AWAY)_YES$/)))return (m[1]==='HOME'?home:away)+' win to nil';
    if(familyId==='team_to_score'&&(m=raw.match(/^(HOME|AWAY)_YES$/)))return (m[1]==='HOME'?home:away)+' to score';
    if(familyId==='correct_score')return raw;
    if(familyId==='exact_total_goals')return raw+' total goals';
    if(familyId==='goal_range')return raw==='6-10'?'6+ goals':raw+' goals';
    if(familyId==='draw_no_bet'){
      if((m=raw.match(/^(HOME|AWAY)_(WIN|PUSH|LOSS)$/))){
        var dnbTeam=m[1]==='HOME'?home:away;
        return m[2]==='PUSH'?'Draw – push/refund':dnbTeam+' DNB – '+m[2].toLowerCase();
      }
    }
    if((familyId==='handicap_asian'||familyId==='handicap_european')&&(m=raw.match(/^(HOME|AWAY)_([^_]+)_(WIN|DRAW|PUSH|LOSS)$/))){
      return (m[1]==='HOME'?home:away)+' '+m[2]+' – '+m[3].toLowerCase();
    }
    if(familyId==='winning_margin'&&(m=raw.match(/^(HOME|AWAY)_(\d+)_(\d+|PLUS)$/))){
      return (m[1]==='HOME'?home:away)+' by '+(m[3]==='PLUS'?m[2]+'+':m[2]===m[3]?m[2]:m[2]+'–'+m[3])+' goal'+(m[2]==='1'&&m[3]==='1'?'':'s');
    }
    if(familyId==='half_result'&&(m=raw.match(/^(FIRST|SECOND)_(HOME|DRAW|AWAY)$/))){
      return (m[1]==='FIRST'?'1st':'2nd')+' half '+(m[2]==='HOME'?home+' win':m[2]==='AWAY'?away+' win':'draw');
    }
    if(familyId==='half_total_goals'&&(m=raw.match(/^(FIRST|SECOND)_([OU])(\d+(?:\.\d+)?)$/))){
      return (m[1]==='FIRST'?'1st':'2nd')+' half '+(m[2]==='O'?'Over ':'Under ')+m[3]+' goals';
    }
    if(familyId==='half_btts'&&(m=raw.match(/^(FIRST|SECOND)_(YES|NO)$/))){
      return (m[1]==='FIRST'?'1st':'2nd')+' half BTTS '+(m[2]==='YES'?'Yes':'No');
    }
    if(familyId==='team_win_either_half'&&(m=raw.match(/^(HOME|AWAY)_YES$/)))return (m[1]==='HOME'?home:away)+' to win either half';
    if(familyId==='corners_range'){
      if((m=raw.match(/^(\d+)_(\d+|PLUS)$/)))return m[2]==='PLUS'?m[1]+'+ corners':m[1]+'–'+m[2]+' corners';
      if((m=raw.match(/^EXACT_(\d+)$/)))return 'Exactly '+m[1]+' corners';
    }
    if(familyId==='corners_handicap'&&(m=raw.match(/^(HOME|AWAY)_([^_]+)_(COVER|NO)$/))){
      return (m[1]==='HOME'?home:away)+' corners '+m[2]+' – '+(m[3]==='COVER'?'cover':'not cover');
    }
    if((familyId==='corners_total'||familyId==='cards_total')&&(m=raw.match(/^([OU])(\d+(?:\.\d+)?)$/)))return (m[1]==='O'?'Over ':'Under ')+m[2]+(familyId==='corners_total'?' corners':' yellow cards');
    if((familyId==='corners_team'||familyId==='cards_team')&&(m=raw.match(/^(HOME|AWAY)_([OU])(\d+(?:\.\d+)?)$/)))return (m[1]==='HOME'?home:away)+' '+(m[2]==='O'?'Over ':'Under ')+m[3]+(familyId==='corners_team'?' corners':' yellow cards');
    if(familyId==='corners_most'||familyId==='cards_most'){
      if(raw==='HOME')return home+' most';
      if(raw==='AWAY')return away+' most';
      if(raw==='DRAW')return 'Equal';
    }
    function resultName(token){return token==='HOME'?home+' win':token==='AWAY'?away+' win':token==='DRAW'?'Draw':token;}
    if(familyId==='same_match_builder'){
      if((m=raw.match(/^(HOME|AWAY|DRAW)_([OU])(\d+(?:\.\d+)?)$/)))return resultName(m[1])+' + '+(m[2]==='O'?'Over ':'Under ')+m[3];
      if((m=raw.match(/^(HOME|AWAY|DRAW)_BTTS_(YES|NO)$/)))return resultName(m[1])+' + BTTS '+(m[2]==='YES'?'Yes':'No');
      if((m=raw.match(/^BTTS_(YES|NO)_([OU])(\d+(?:\.\d+)?)$/)))return 'BTTS '+(m[1]==='YES'?'Yes':'No')+' + '+(m[2]==='O'?'Over ':'Under ')+m[3];
    }
    if(familyId==='double_chance_combination'){
      if((m=raw.match(/^(1X|12|X2)_([OU])(\d+(?:\.\d+)?)$/)))return m[1]+' + '+(m[2]==='O'?'Over ':'Under ')+m[3];
      if((m=raw.match(/^(1X|12|X2)_BTTS_(YES|NO)$/)))return m[1]+' + BTTS '+(m[2]==='YES'?'Yes':'No');
    }
    return raw.replace(/_/g,' ');
  }

  function renderSavedMarketSelections(f,family){
    var markets=publishedMarkets(f);
    var all=markets&&markets[family.id];
    if(!Array.isArray(all)||!all.length)return null;
    var valid=all.filter(function(item){return item&&typeof item.probability_pct==='number'&&Number.isFinite(item.probability_pct)&&item.probability_pct>=0&&item.probability_pct<=100;})
      .map(function(item){return {code:item.code,value:item.probability_pct,label:item.label?String(item.label):''};});
    if(!valid.length)return null;
    var wrap=node('details',undefined,'fixture-market-family fixture-market-family--available');
    var summary=node('summary',undefined,'fixture-market-family__summary');
    summary.append(
      node('span',family.label,'fixture-market-family__title'),
      node('span','View '+valid.length+' '+(valid.length===1?'probability':'probabilities'),'fixture-market-family__best')
    );
    wrap.appendChild(summary);
    var grid=node('div',undefined,'fixture-probabilities__grid');
    valid.forEach(function(item){
      grid.appendChild(marketProbabilityCard(
        item.code,
        (item.label||selectionLabel(family.id,item.code,f)),
        item.value,
        false
      ));
    });
    wrap.appendChild(grid);
    if(family.id==='draw_no_bet')wrap.appendChild(node('p','A draw is a refund, not a win. The table shows win, refund and loss separately.','fixture-evidence'));
    wrap.appendChild(node('p','Saved pre-match estimates, not additional picks. Some entries overlap and are not meant to be added.','fixture-evidence'));
    return wrap;
  }

  function renderMarketCatalogue(f,tab,title,intro,excludeIds){
    var section=node('div');
    section.appendChild(node('h3',title,'fixture-probabilities__title'));
    if(intro)section.appendChild(node('p',intro,'fixture-evidence'));
    var excluded=new Set(Array.isArray(excludeIds)?excludeIds:[]);
    var families=registryFamilies(tab).filter(function(family){return !excluded.has(family.id);});
    if(!families.length){
      section.appendChild(renderUnavailableMarket(title,'The canonical football market registry could not be loaded for this tab.'));
      return section;
    }
    var list=node('div',undefined,'fixture-market-catalogue');
    families.forEach(function(family){
      var saved=renderSavedMarketSelections(f,family);
      if(saved){list.appendChild(saved);return;}
      var card=node('article',undefined,'fixture-market-family fixture-market-family--pending');
      card.appendChild(node('h4',family.label,'fixture-market-family__title'));
      card.appendChild(node('p',marketStatusText(family.status),'fixture-market-family__status'));
      var semantics=String(family.probability_semantics||'').replace(/_/g,' ').toLowerCase();
      if(semantics)card.appendChild(node('p','Probability: '+semantics+'.','fixture-evidence'));
      card.appendChild(node('p','No verified probability was saved for this fixture. This does not mean the event is impossible.','fixture-evidence'));
      list.appendChild(card);
    });
    section.appendChild(list);
    return section;
  }

  function render1X2Market(f,probs){
    var section=node('div');
    section.appendChild(node('h3','Match Outlook','fixture-probabilities__title'));
    var grid=node('div',undefined,'fixture-probabilities__grid');
    [
      {code:'Home',label:f.home_team+' win',value:probs.home_win,outcome:'home_win'},
      {code:'Draw',label:'Draw',value:probs.draw,outcome:'draw'},
      {code:'Away',label:f.away_team+' win',value:probs.away_win,outcome:'away_win'}
    ].forEach(function(item){
      grid.appendChild(marketProbabilityCard(item.code,item.label,item.value,f.prediction===item.outcome));
    });
    section.appendChild(grid);
    section.appendChild(node('p','These are the three possible match results. The main outlook is highlighted; the others are alternatives.','fixture-evidence'));
    return section;
  }

  function renderDoubleChanceMarket(f,probs){
    var section=node('div');
    section.appendChild(node('h3','Standard Double Chance','fixture-probabilities__title'));
    var grid=node('div',undefined,'fixture-probabilities__grid');
    var oneX=probs.home_win+probs.draw;
    var oneTwo=probs.home_win+probs.away_win;
    var xTwo=probs.draw+probs.away_win;
    [
      {code:'1X',label:f.home_team+' or Draw',value:oneX},
      {code:'12',label:f.home_team+' or '+f.away_team,value:oneTwo},
      {code:'X2',label:'Draw or '+f.away_team,value:xTwo}
    ].forEach(function(item){
      grid.appendChild(marketProbabilityCard(item.code,item.label,item.value,false));
    });
    section.appendChild(grid);
    section.appendChild(node('p','Standard Double Chance is derived from the three mutually exclusive match-result probabilities. Combination probabilities appear below only when a governed joint pre-match projection was recorded.','fixture-evidence'));
    return section;
  }

  function sameMatchLegLabel(leg){
    var family=marketRegistry&&Array.isArray(marketRegistry.families)?marketRegistry.families.find(function(item){return item.id===leg.family;}):null;
    var title=family?family.label:String(leg.family||'Unidentified market').replace(/_/g,' ');
    return title+': '+leg.label;
  }

  function renderSameMatchOffers(f){
    var section=node('div',undefined,'smb-builder');
    section.appendChild(node('h3','Same Match Bet','fixture-probabilities__title'));
    section.appendChild(node('p','SKCS selects and ranks the strongest compatible multi-market combinations for this fixture.','fixture-evidence'));
    var smb=f.customer_same_match_offers;
    if(!smb||!smb.sizes){
      var locked=renderSavedMarketSelections(f,{id:'same_match_builder',label:'Verified two-outcome combinations'});
      section.appendChild(locked||renderUnavailableMarket('Same Match Bet','No compatible combination has passed the match-day checks.'));
      return section;
    }

    var sizes=[4,6,8];
    var tierNames={4:'Statistical Edge',6:'Speculative Edge',8:'High-Variance Play'};
    var tabs=node('div',undefined,'smb-size-tabs');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label','Same Match Bet leg count');
    var panel=node('div',undefined,'smb-size-panel');
    panel.setAttribute('role','tabpanel');
    var firstAvailable=sizes.find(function(size){
      var slot=smb.sizes[String(size)];
      return slot&&slot.available;
    });
    var active=firstAvailable||4;
    var buttons={};

    function tierClass(id){
      return id==='TIER_1'?'smb-tier--one':id==='TIER_2'?'smb-tier--two':'smb-tier--three';
    }

    function paint(){
      sizes.forEach(function(size){
        var slot=smb.sizes[String(size)]||{available:false};
        var button=buttons[size];
        var selected=size===active&&slot.available;
        button.className='smb-size-tab'+(selected?' smb-size-tab--active':'')+(!slot.available?' smb-size-tab--disabled':'');
        button.setAttribute('aria-selected',selected?'true':'false');
        button.setAttribute('aria-disabled',slot.available?'false':'true');
        button.disabled=!slot.available;
        button.textContent=slot.available?(size+'-Leg - '+tierNames[size]):(size+'-Leg - '+tierNames[size]+' · Insufficient data');
      });

      panel.replaceChildren();
      var slot=smb.sizes[String(active)];
      if(!slot||!slot.available){
        panel.appendChild(node('p','Insufficient data','smb-insufficient'));
        return;
      }

      var list=node('div',undefined,'smb-offers');
      slot.offers.forEach(function(offer,index){
        var card=node('article',undefined,'smb-offer');
        var head=node('div',undefined,'smb-offer__head');
        head.append(
          node('span','Option #'+(index+1),'smb-tier '+tierClass(slot.tier_id||offer.tier_id)),
          node('strong',publishedPct(offer.joint_probability_pct).toFixed(2)+'%','smb-offer__probability')
        );
        card.appendChild(head);
        card.appendChild(node('p','Published joint confidence','smb-offer__caption'));

        var legs=node('ol',undefined,'smb-offer__legs');
        offer.legs.forEach(function(leg){
          var item=node('li',undefined,'smb-offer__leg');
          item.append(
            node('span',sameMatchLegLabel(leg),'smb-offer__leg-label'),
            node('span',publishedPct(leg.probability_pct).toFixed(2)+'%','smb-offer__leg-probability')
          );
          legs.appendChild(item);
        });
        card.appendChild(legs);
        list.appendChild(card);
      });
      panel.appendChild(list);
    }

    sizes.forEach(function(size){
      var button=node('button',size+'-Leg - '+tierNames[size],'smb-size-tab');
      button.type='button';
      button.setAttribute('role','tab');
      button.addEventListener('click',function(){
        var slot=smb.sizes[String(size)];
        if(!slot||!slot.available)return;
        active=size;
        paint();
      });
      buttons[size]=button;
      tabs.appendChild(button);
    });

    section.append(tabs,panel);
    paint();
    return section;
  }

  function marketTabInstanceKey(f,instanceId){
    var raw=String(instanceId||'detail')+'-'+String(f.provider_fixture_id||f.fixture_id||f.prediction_record_id||f.pending_record_id||f.home_team+'-'+f.away_team);
    return raw.replace(/[^A-Za-z0-9_-]+/g,'-').replace(/-+/g,'-').slice(0,96);
  }

  async function loadFixtureMarkets(f){
    var token=sessionStorage.getItem('c13_microsoft_access_token');
    var response=await fetch('/api/evidence/nations-league?fixture_id='+encodeURIComponent(f.fixture_id),{headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('Saved market evidence unavailable');
    var detail=await response.json(),row=detail.fixtures&&detail.fixtures[0];
    if(!row||row.fixture_id!==f.fixture_id||row.prediction_record_sha256!==f.prediction_record_sha256)throw Error('Saved market binding mismatch');
    var keys=day1Release(f,Date.now())?['market_probabilities']:['market_probabilities','same_match_offers','same_match_offer_supplement','customer_same_match_offers','customer_same_match_offers_source','customer_same_match_offers_generated_at'];
    keys.forEach(function(key){if(row[key]!==undefined)f[key]=row[key];});
    f.market_detail_available=false;
  }

  function renderFixtureMarketTabs(f,probs,instanceId,collapsed){
    if(f.fixture_change_hold)return node('p','Market recommendations are on hold because kickoff changed. The original record is retained for review.','fixture-evidence');
    var g=day1Release(f,Date.now());
    if(g){f={...f,same_match_offers:null,same_match_offer_supplement:null,customer_same_match_offers:null,customer_same_match_offers_source:null,customer_same_match_offers_generated_at:null};}
    var key=marketTabInstanceKey(f,instanceId);
    var shell=node('section',undefined,'fixture-market-tabs');
    shell.setAttribute('aria-label','Outcome markets for '+f.home_team+' vs '+f.away_team);
    var tabs=node('div',undefined,'fixture-market-tabs__list');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label','Outcome market groups');
    var panel=node('div',undefined,'fixture-market-tabs__panel');
    panel.id='fixture-market-panel-'+key;
    panel.setAttribute('role','tabpanel');

    var definitions=[
      {id:'1x2',label:'Match Result'},
      {id:'secondary',label:'Secondary Outcomes'},
      {id:'same-match',label:'Same Match Bet'},
      {id:'double-chance',label:'Double Chance & Combinations'}
    ];
    var active=collapsed?'':'1x2';
    var buttons={};

    function paint(){
      definitions.forEach(function(def){
        var b=buttons[def.id];
        var on=def.id===active;
        b.className='fixture-market-tab'+(on?' fixture-market-tab--active':'');
        b.setAttribute('aria-selected',on?'true':'false');
        b.tabIndex=on?0:(!active&&def.id==='1x2'?0:-1);
      });
      panel.replaceChildren();
      if(!active){
        panel.hidden=true;
        panel.removeAttribute('aria-labelledby');
        announce('Market panel collapsed');
        return;
      }
      panel.hidden=false;
      if(active!=='1x2'&&f.market_detail_available){
        panel.appendChild(node('p','Loading saved pre-match market evidence…'));
        if(!f.market_detail_loading)f.market_detail_loading=loadFixtureMarkets(f).finally(function(){delete f.market_detail_loading;});
        f.market_detail_loading.then(paint).catch(function(){panel.replaceChildren(node('p','Saved market evidence could not be loaded. Select the tab again to retry; no substitute probabilities are shown.'));});
        return;
      }
      if(active==='1x2'){
        panel.appendChild(probs
          ? render1X2Market(f,probs)
          : renderUnavailableMarket('Match Result','The governed pre-match result distribution is not available for this fixture.'));
      }else if(active==='secondary'){
        panel.appendChild(renderMarketCatalogue(
          f,'SECONDARY_OUTCOMES','Secondary Outcomes',
          'The Match Result tab shows the main outlook. These are separate estimates for different events, not a second set of picks. Expand a market to see its saved probabilities.'
        ));
      }else if(active==='same-match'){
        panel.appendChild(renderSameMatchOffers(f));
      }else{
        var dc=probs
          ? renderDoubleChanceMarket(f,probs)
          : renderUnavailableMarket('Standard Double Chance','The pre-match result distribution required to derive Double Chance is not available for this fixture.');
        dc.appendChild(renderMarketCatalogue(
          f,'DOUBLE_CHANCE_AND_COMBINATIONS','Double Chance combination catalogue',
          'Standard Double Chance is available above only when the pre-match match-result probabilities exist. Combination percentages below come from the recorded joint pre-match model.',
          ['double_chance_standard']
        ));
        panel.appendChild(dc);
      }
      panel.setAttribute('aria-labelledby',buttons[active].id);
      announce(definitions.find(function(def){return def.id===active;}).label+' tab selected');
    }

    definitions.forEach(function(def){
      var b=node('button',def.label,'fixture-market-tab');
      b.type='button';
      b.id='fixture-market-tab-'+def.id+'-'+key;
      b.setAttribute('role','tab');
      b.setAttribute('aria-controls',panel.id);
      b.addEventListener('click',function(){active=collapsed&&active===def.id?'':def.id;paint();});
      buttons[def.id]=b;
      tabs.appendChild(b);
    });
    shell.append(tabs,panel);
    paint();
    return shell;
  }

  function appendFixtureAuditHeadings(box,f){
    var tpl=document.getElementById('smh-fixture-audit-template');
    if(!tpl||!tpl.content)return;
    var panel=tpl.content.cloneNode(true), list=panel.querySelector('.sk-audit-list');
    var targets=node('div',undefined,'sk-audit-destinations');
    var headingNodes=Array.from(list.querySelectorAll('h4')); var headingLabels=headingNodes.map(function(h){return h.textContent;});
    var shortLabels=['Match details and saved prediction','Historical match counts','Fixture IDs and source records','Provider and SKCS statistics','Team form and head-to-head','Historical weighting','Squads, injuries and lineups','Player contributions','Prediction trace','Match Hub vs the model','Unused data','Findings and approvals'];
    var states=['Saved evidence','Partial evidence','Saved evidence','Partial evidence','Partial evidence','Not audited','Partial evidence','Partial evidence','Not audited','Not audited','Not audited','Not audited'];
    var ctx=f.scout_context?.schema_version==='scout-match-context-v1'?f.scout_context:{};
    if(f.card_model_history_held){
      function hideHistory(side){return {...side,recent_form:null,last_archived_match:null,completed_match:null};}
      ctx={...ctx,home:hideHistory(ctx.home),away:hideHistory(ctx.away)};
    }
    function savedOutlook(){if(f.prediction==='home_win')return f.home_team+' win';if(f.prediction==='away_win')return f.away_team+' win';if(f.prediction==='draw')return 'Draw';return f.prediction||'No saved outlook';}
    function para(e,s){e.appendChild(node('p',s));}
    function field(e,k,v){if(v===null||v===undefined||v==='')return;var r=node('div',undefined,'sk-audit-field');r.appendChild(node('dt',k));r.appendChild(node('dd',String(v)));e.appendChild(r);}
    function definition(e,name,values){if(name)e.appendChild(node('h5',name));var dl=node('dl');values.forEach(function(v){field(dl,v[0],v[1]);});if(dl.children.length)e.appendChild(dl);}
    function forTeams(fn){['home','away'].forEach(function(k){fn(ctx[k],k==='home'?f.home_team:f.away_team);});}
    function show(v){return v===null||v===undefined||v===''?'Unavailable':v;}
    function playerRows(e,rows,fields){
      if(!Array.isArray(rows)||!rows.length)return;
      var ul=node('ul');
      rows.forEach(function(p){
        if(!p?.name)return;
        var parts=[p.name];
        fields.forEach(function(field){parts.push(field[0]+show(p[field[1]]));});
        ul.appendChild(node('li',parts.join(' | ')));
      });
      if(ul.children.length)e.appendChild(ul);
    }
    function forArchived(d,fn){
      if(f.card_model_history_held)return;
      [['Completed fixture',d?.completed_match],['Previous archived match (not the upcoming fixture)',d?.last_archived_match]].forEach(function(row){if(row[1])fn(row[0],row[1]);});
    }
    function when(x){return x?fmt(x):null;}
    function previous(e,x){definition(e,null,[['Archived fixture ID',x.fixture_id],['Played',when(x.kickoff_at)],['Archive saved',when(x.observed_at)]]);}
    function populate(i,e){
      if(i===0){definition(e,null,[['Fixture',f.home_team+' vs '+f.away_team],['Competition',competitionLabel(f)],['Kickoff',fmt(f.kickoff_at)],['Venue',venueAssumptionNote(f)||[f.venue_name,f.venue_city].filter(Boolean).join(', ')],['Round',f.competition_round],['Referee',f.referee],['Scout schedule saved',when(f.schedule_details_observed_at||f.source_observed_at)],['Saved state',stageFor(f).stateLabel],['Saved outlook',f.status==='SAVED_PREMATCH'&&f.prediction?savedOutlook():'No saved outlook'],['Forecast recorded',when(f.committed_at||f.persisted_at)]]);return;}
      if(i===1){forTeams(function(d,n){definition(e,n,[['Recent matches visible on this page',d?.recent_form?.matches?.length??'Unavailable'],['Season matches in the saved team statistics',d?.season_statistics?.played??'Unavailable']]);});para(e,'These are display counts, not the size of the Azure archive or the number of matches the model used. Those counts are not audited here yet.');return;}
      if(i===2){definition(e,null,[['Provider fixture ID',f.provider_fixture_id],['Edge fixture ID',f.fixture_id],['Home / away team IDs',[f.home_team_id,f.away_team_id].filter(Boolean).join(' / ')],['Scout schedule saved',when(f.schedule_details_observed_at||f.source_observed_at)]]);forTeams(function(d,n){e.appendChild(node('h5',n));var found=false;forArchived(d,function(label,m){found=true;para(e,label);previous(e,m);});if(!found)para(e,'No archived match detail is displayed.');});para(e,'These are the published references. Matching every statistic and lineup to its raw source is still an audit task.');return;}
      if(i===3){forTeams(function(d,n){e.appendChild(node('h5',n));var found=false;forArchived(d,function(label,m){if(!m.team_statistics?.length)return;found=true;para(e,label);previous(e,m);definition(e,null,m.team_statistics.map(function(s){return [s.name,s.value];}));});if(!found)para(e,'No detailed team statistics are available in the saved evidence.');});para(e,'These are archived provider values for the named match, not season averages or values recalculated by SKCS.');return;}
      if(i===4){forTeams(function(d,n){var s=d?.season_statistics,st=d?.standing;definition(e,n,[['League position',st?.rank],['League points',st?.points],['Standings saved',when(st?.observed_at)],['Season matches played',s?.played],['Wins / draws / losses',s?[s.won,s.drawn,s.lost].map(show).join(' / '):null],['Goals scored',s?.goals_for],['Goals conceded',s?.goals_against],['Clean sheets',s?.clean_sheets],['Season form (latest five)',s?.form],['Team statistics saved',when(s?.observed_at)],['Historical fixture list saved',when(d?.recent_form?.observed_at)]]);var fms=d?.recent_form?.matches;if(fms?.length){para(e,'Archived completed matches (latest first)');var ul=node('ul');fms.slice().sort(function(a,b){return Date.parse(b.kickoff_at)-Date.parse(a.kickoff_at);}).forEach(function(m){ul.appendChild(node('li',fmt(m.kickoff_at)+' | '+show(m.outcome)+' '+show(m.goals_for)+'-'+show(m.goals_against)));});e.appendChild(ul);}});para(e,'Home/away trends and head-to-head inputs are not verified in this section yet.');return;}
      if(i===5){para(e,'Not audited yet. This section will show how the model weights recent matches, older matches and previous seasons.');return;}
      if(i===6){forTeams(function(d,n){e.appendChild(node('h5',n));var injuries=d?.reported_injuries;if(injuries){definition(e,null,[['Fixture injury report saved',when(injuries.observed_at)]]);if(injuries.players?.length){var ul=node('ul');injuries.players.forEach(function(p){ul.appendChild(node('li',[p.name,p.type,p.reason].filter(Boolean).join(' | ')));});e.appendChild(ul);}else para(e,'No players are listed in the saved injury report. That does not confirm availability.');}else para(e,'No injury report is shown here. That does not confirm availability.');forArchived(d,function(label,m){if(!m.lineup)return;para(e,label);previous(e,m);definition(e,null,[['Formation',m.lineup.formation]]);if(m.lineup.players?.length){para(e,'Confirmed historical starting XI');playerRows(e,m.lineup.players,[]);}});});para(e,'Current squad membership and transfers still need an audit.');return;}
      if(i===7){forTeams(function(d,n){e.appendChild(node('h5',n));var ps=d?.season_players;if(ps?.players?.length){definition(e,null,[['Season player statistics saved',when(ps.observed_at)]]);para(e,'Saved season players by recorded minutes. Not a predicted starting lineup.');playerRows(e,ps.players,[['Position: ','position'],['Minutes: ','minutes'],['Goals: ','goals'],['Assists: ','assists']]);}else para(e,'No season player statistics are displayed.');forArchived(d,function(label,m){if(!m.player_statistics?.length)return;para(e,label+' - individual player statistics');previous(e,m);playerRows(e,m.player_statistics,[['Minutes: ','minutes'],['Goals: ','goals'],['Rating: ','rating']]);});});para(e,'The use of these player statistics by the model has not been verified for this fixture.');return;}
      if(i===8){if(f.status==='SAVED_PREMATCH'){definition(e,null,[['Saved outlook',f.prediction?savedOutlook():null],['Recorded',f.committed_at?fmt(f.committed_at):null],['Prediction record',f.prediction_record_id]]);}para(e,'The saved outcome is not a calculation trace. The exact inputs, calculations and weights have not been audited here.');return;}
      if(i===9){para(e,'Match Hub displays saved evidence and the recorded outcome. Which displayed fields the model actually used still needs to be verified for this fixture.');return;}
      if(i===10){para(e,'Not audited yet. This section will identify Scout archive data that Edge did not use and explain why.');return;}
      para(e,'No audit findings or repairs have been approved for this fixture here. Findings will be recorded separately from any proposed changes.');
    }
    headingLabels.forEach(function(label,i){
      var heading=headingNodes[i], item=heading.parentElement;
      var e=node('section',undefined,'fixture-evidence sk-audit-destination');
      e.id='fixture-audit-section-'+(i+1);
      e.hidden=true;
      e.tabIndex=-1;
      e.setAttribute('aria-labelledby',e.id+'-title');
      var title=node('h4',shortLabels[i]);title.id=e.id+'-title';
      e.appendChild(title);populate(i,e);
      var back=node('button','Back to audit headings','btn btn--ghost');back.type='button';e.appendChild(back);
      targets.appendChild(e);
      var link=node('a',label,'sk-audit-nav-link');
      link.href='#'+e.id;
      link.setAttribute('aria-controls',e.id);
      link.appendChild(node('small',states[i],'sk-audit-item-status'));
      item.replaceChild(link,heading);
      link.addEventListener('click',function(ev){
        ev.preventDefault();
        Array.from(targets.children).forEach(function(s){s.hidden=s!==e;});
        Array.from(list.querySelectorAll('a')).forEach(function(a){a.removeAttribute('aria-current');});
        link.setAttribute('aria-current','location');
        e.focus({preventScroll:true});e.scrollIntoView({block:'start'});
      });
      back.addEventListener('click',function(){e.hidden=true;link.removeAttribute('aria-current');link.focus();});
    });
    panel.querySelector('.sk-audit-panel').appendChild(targets);
    box.appendChild(panel);
  }

  function renderDetail(f){
    var now=Date.now(),info=reviewStage(f,now);
    var progressive=progressiveFor(f,info,now);
    if(info.state==='PRIVATE'){
      var box=node('article',undefined,'fixture-detail');
      var back=node('button','← Back to fixtures','btn btn--ghost');
      back.type='button';
      back.addEventListener('click',function(){var restoreY=listScrollY;detailId='';renderFixtures();if(restoreY!==null)requestAnimationFrame(function(){window.scrollTo({top:restoreY,left:0,behavior:'auto'});listScrollY=null;});});
      box.append(back,node('p','This private fixture is not visible in the browser.'));
      return box;
    }
    var box=node('article',undefined,'fixture-detail');
    var back=node('button','← Back to fixtures','btn btn--ghost');
    back.type='button';
    back.addEventListener('click',function(){var restoreY=listScrollY;detailId='';renderFixtures();if(restoreY!==null)requestAnimationFrame(function(){window.scrollTo({top:restoreY,left:0,behavior:'auto'});listScrollY=null;});});
    var title=node('h2',undefined,'fixture-detail__title');title.appendChild(renderTeamPair(f));
    box.append(back,title,node('p',competitionLabel(f)),node('p','Kickoff (SAST): '+fmt(fixtureKickoff(f))));
    box.appendChild(node('p',isUpcoming(f)?'Upcoming pre-match fixture':'History / Results — started or completed; no new outcome is created after kickoff.'));
    var local=venueLocalKickoff(f,Date.now());if(local)box.appendChild(node('p',local));var assumption=venueAssumptionNote(f);if(assumption)box.appendChild(node('p',assumption,'fixture-evidence'));
    box.appendChild(node('p','Local review status: '+info.stateLabel+'.'));
    renderReview(box,f,info);
    const review=marketReview(info,progressive,data?.progressive_market_groups_v1);
    if(isArchivedSchedule(f)&&!progressive&&!(review?.assigned.length&&info.day>=2&&info.day<=7)){
      box.appendChild(node('p','There is no recorded pre-match outlook for this fixture.','fixture-detail__note'));
      return box;
    }

    var finalVisible=showFinalOutcome(f,info);
    if(!info.publisher){
      var ol=node('ol',undefined,'stage-stepper');
      var stopIndex=STAGES.findIndex(function(s){return s.code===info.code;});
      STAGES.forEach(function(s,i){
        var cls='stage-stepper__item';
        if(f.status==='SAVED_PREMATCH'){
          cls+=i===STAGES.length-1?' stage-stepper__item--active':' stage-stepper__item--done';
        }else if(i<stopIndex){
          cls+=' stage-stepper__item--done';
        }else if(i===stopIndex){
          cls+=' stage-stepper__item--active';
        }
        ol.appendChild(node('li',s.label,cls));
      });
      box.appendChild(ol);
    }
    if(info.publisher&&!finalVisible){
      if(progressive||(review?.assigned.length&&info.day>=2&&info.day<=7)){
        box.appendChild(renderProgressiveMarkets(f,progressive,review));
        return box;
      }
      box.appendChild(node('p',info.state==='PROVISIONAL'?'Provisional review. No final outcome is published.':info.state==='CLOSED'?'No saved graded outcome is available for this fixture.':'No final outcome is published for this stage.','fixture-detail__note'));
      return box;
    }
    box.appendChild(node('p',summaryText(f),'fixture-detail__note'));
    if(f.customer_publication&&!info.publisher)box.appendChild(node('p',publicationText(f),'fixture-fallback'));

    if(finalVisible){
      var probs=publishedOutcomes(f);
      box.appendChild(renderFixtureMarketTabs(f,probs,'detail'));
      if(finalVisible){
        var p=node('p');
        var confidence=publishedConfidence(f);
        p.textContent='Match Outlook: '+pickText(f)+' · Match Result Confidence: '+(confidence===null?'—':confidence.toFixed(2)+'%')+' · Outcome recorded before kickoff at '+fmt(f.persisted_at)+'.';
        box.appendChild(p);
        /* Venue status already explained above. */
        box.appendChild(node('p','The confidence label is capped at 95%. The probability tables show the saved estimates without that cap.','fixture-evidence'));
      }
      box.appendChild(node('p',f.result?summaryText(f):'Result pending.'));
    }else{
      box.appendChild(node('p','No supported outcome: the required pre-match evidence was not available before kickoff.'));
    }
    box.appendChild(node('p',(data.continuously_updated?'The original pre-match outcome record stays unchanged while completed results are added. ':'This immutable canary snapshot records the final governed outcome. ')+'It does not contain per-stage timestamps, so the page does not invent them.','fixture-detail__note'));
    return box;
  }

  function renderFixtures(){
    var root=$('fixture-panel');
    root.replaceChildren();
    if(detailId){
      var f=findDetail();
      if(f){root.appendChild(renderDetail(f));return;}
      detailId='';
    }
    var rows=selectedRows();
    $('result-count').textContent=rows.length+' fixture'+(rows.length===1?'':'s')+(query?(selectedDay===-1?' in History':selectedDay===0?' across upcoming dates':' on '+tabDate(selectedDay)):' on '+tabDate(selectedDay));
    if(!rows.length){
      root.appendChild(node('div',undefined,'ui-state-block'));
      root.firstChild.append(node('h2',query?'No fixtures match this team and league':'No fixtures for '+tabDate(selectedDay),'ui-state-block__heading'),node('p',query?'Try a shorter team name or choose All leagues and countries.':'No saved fixtures match this date and filter combination.'));
      return;
    }
    root.appendChild(renderTable(rows));
  }

  function render(){
    if(!data)return;
    clearTimeout(lifecycleTimer);
    var now=Date.now(),next=windowBase().getTime()+43200000,zones=new Set();
    data.fixtures.forEach(function(f){var at=Date.parse(fixtureKickoff(f));if(at>now&&isUpcoming(f)){next=Math.min(next,at);var c=fixtureClock(f,now);if(c)c.zones.forEach(z=>zones.add(z));}});
    zones.forEach(function(z){try{var day=localDateSerial(now,z),lo=now,hi=now+27*3600000;while(hi-lo>500){var mid=Math.floor((lo+hi)/2);if(localDateSerial(mid,z)===day)lo=mid;else hi=mid;}next=Math.min(next,hi);}catch(_){}});
    lifecycleTimer=setTimeout(function(){render();},Math.max(1,next-Date.now()));
    renderDayTabs();
    renderFunnel();
    renderMovement();
    renderLegend();
    renderChips();
    renderEdgeMind();
    renderAccumulators();
    renderFixtures();
  }

  function accaShortfallReason(reason){
    reason=String(reason||'');
    if(reason==='LIVE_COLLECTION_STALE')return 'fixture updates are overdue; saved tickets remain in history';
    if(reason.indexOf('incomplete_card')>=0||reason==='ELIGIBLE_POOL_EXHAUSTED')return 'not enough unused eligible fixtures remain';
    if(reason.indexOf('insufficient_diversity')>=0)return 'the remaining fixtures do not provide three supported market families';
    if(reason.indexOf('weekly_team_lock_violation')>=0)return 'the weekly team-use lock prevents another independent ticket';
    return 'no additional ticket currently passes every evidence and diversity rule';
  }

  function renderAccaCard(c,byId,settlement){
    var box=node('details',undefined,'acca-card'),title=node('summary',undefined,'acca-card__header');
    var status=settlement&&settlement.status;
    title.append(node('span',status?(status+' · '+c.leg_count+'-LEG ACCA'):(c.leg_count===12?'MEGA ACCA':'FOOTBALL ACCA'),'acca-card__eyebrow'),node('strong',c.leg_count+' matches · '+Object.keys(c.diversity||{}).length+' market families','acca-card__title'),node('span',publishedPct(c.compound_probability_pct).toFixed(2)+'% model ticket probability','acca-card__probability'),node('span','View selections ▾','acca-card__toggle'));box.appendChild(title);
    var list=node('ol',undefined,'acca-card__legs');c.legs.forEach(function(l,index){
      var f=byId.get(l.fixture_id)||{fixture_id:l.fixture_id,home_team:l.home_team,away_team:l.away_team,competition:l.competition,kickoff_at:l.kickoff_at};
      var legResult=settlement&&settlement.legs&&settlement.legs[index];
      var li=node('li',undefined,'acca-leg'),body=node('div',undefined,'acca-leg__body');li.appendChild(node('span',String(index+1).padStart(2,'0'),'acca-leg__number'));body.appendChild(renderTeamPair(f));
      var score=f.result&&f.result.result?' · Final score '+f.result.result.home+'–'+f.result.result.away:'';
      body.appendChild(node('p',competitionLabel(f)+' · '+fmt(l.kickoff_at)+score,'acca-leg__meta'));
      var pick=node('div',undefined,'acca-leg__selection');pick.append(node('span',accaLegLabel(l)),node('strong',legResult?legResult.status:publishedPct(l.probability_pct).toFixed(2)+'%'));body.appendChild(pick);li.appendChild(body);list.appendChild(li);
    });box.appendChild(list);
    box.appendChild(node('p',status?'Whole ticket result: '+status+'. Original selections remain unchanged.':'Selections recorded before kickoff · Ticket probability assumes independence. No guaranteed return.','acca-card__note'));return box;
  }

  function activeAccaTickets(byId){
    var acc=data.accumulators;
    if(!acc||Date.parse(acc.checked_until)<=Date.now()||!Number.isFinite(Date.parse(acc.checked_until)))return [];
    return acc.cards.filter(function(c){return c.legs.every(function(l){var f=byId.get(l.fixture_id);return !!f&&Date.parse(f.kickoff_at)-Date.now()>60000&&f.prediction_record_sha256===l.prediction_record_sha256&&showFinalOutcome(f,stageFor(f));});});
  }
  function renderAccumulators(){
    var panel=$('acca-panel'),root=$('acca-content');if(!panel||!root)return;
    panel.hidden=!data||!data.accumulators;if(panel.hidden)return;root.replaceChildren();
    var byId=new Map(data.fixtures.map(function(f){return [f.fixture_id,f];})),acc=data.accumulators,cards=activeAccaTickets(byId);
    var counts=[6,12].map(function(n){return cards.filter(function(c){return c.leg_count===n;}).length;});
    root.appendChild(node('h3','Active ACCA tickets: '+counts[0]+'/6 six-leg · '+counts[1]+'/4 twelve-leg'));
    var n=acc.eligible_fixtures;
    if(!(Date.parse(acc.checked_until)>Date.now()))root.appendChild(node('p','Awaiting the next verified ticket check. Older tickets are not shown as active.'));
    else {
      if(!n)root.appendChild(node('p',acc.market_counts?.match_result?'No verified match-day forecasts qualify for the current ACCA pool.':'No upcoming match has a verified match-day forecast yet. There are no selections to combine.'));
      else root.appendChild(node('p',String(n)+' verified '+(n===1?'match is':'matches are')+' in the ACCA pool. A ticket needs at least 6 or 12 eligible matches, plus the published confidence and diversity checks.'));
      var m=acc.market_counts||{};root.appendChild(node('p','Verified match forecasts: 1X2 '+(m.match_result||0)+' · Secondary '+(m.secondary||0)+' · Same Match '+(m.same_match||0)+' · Double Chance '+(m.double_chance||0)+'.'));
      root.appendChild(node('p','Same Match combines outcomes within one game and is separate from the six- and twelve-match tickets.'));
    }
    [6,12].forEach(function(size){var group=cards.filter(function(c){return c.leg_count===size;});if(!group.length)return;root.appendChild(node('h3',size+'-leg ACCA tickets ('+group.length+')'));group.forEach(function(c){root.appendChild(renderAccaCard(c,byId,null));});});
  }

  function accaPerformance(size){
    var rows=data&&data.accumulators&&Array.isArray(data.accumulators.accuracy_products)?data.accumulators.accuracy_products.filter(function(row){return Number(row.leg_count)===size;}):[];
    var wins=rows.filter(function(row){return row.status==='WIN';}).length,losses=rows.filter(function(row){return row.status==='LOSS';}).length,pending=rows.filter(function(row){return row.status==='PENDING';}).length;
    return {wins:wins,losses:losses,graded:wins+losses,pending:pending};
  }

  function renderLiveSummary(root){
    root.replaceChildren();
    root.appendChild(node('h2','Performance and fixture coverage','hub-summary__title'));
    root.appendChild(node('p','Fixtures across all dates. Performance counts start with the new review cycle. Earlier predictions and tickets are excluded.','hub-summary__note'));
    var grid=node('div',undefined,'hub-summary__grid'),c=data.counts;
    function card(title,headers,rows){
      var section=node('section',undefined,'hub-summary__card');section.appendChild(node('h3',title));
      var table=node('table'),head=node('thead'),headRow=node('tr'),body=node('tbody');
      headers.forEach(function(label){var th=node('th',label);th.setAttribute('scope','col');headRow.appendChild(th);});
      head.appendChild(headRow);table.appendChild(head);
      rows.forEach(function(values){var row=node('tr');values.forEach(function(value,index){var cell=node(index===0?'th':'td',String(value));if(index===0)cell.setAttribute('scope','row');row.appendChild(cell);});body.appendChild(row);});
      table.appendChild(body);section.appendChild(table);grid.appendChild(section);
    }
    var scopeHeld=data.fixtures.filter(isCatalogueFixture).length,queued=data.fixtures.filter(function(f){return stageFor(f).state==='QUEUED';}).length;
    card('Fixture coverage',['Status','Fixtures'],[['Visible',c.fixtures],['Outlooks recorded',c.predictions],['Evidence on hold',Math.max(0,Number(c.held)-scopeHeld-queued-Number(data.review_cycle?.cancelled||0))],['Queued',queued],['Catalogue only',scopeHeld],['Previous outcomes cancelled',data.review_cycle?.cancelled||0]]);
    card('Individual match results',['Result','Count'],[['Correct',c.correct],['Incorrect',Number(c.results)-Number(c.correct)],['Awaiting results',c.pending],['Accuracy',c.accuracy_pct===null?'Awaiting results':c.accuracy_pct+'%']]);
    card('Same Match Bets',['Legs','Won','Graded','Awaiting'],[4,6,8].map(function(size){var s=c.smb&&c.smb[size]||{};return [size,s.offers_won||0,s.offers_graded||0,s.unsettled||0];}));
    if(data.accumulators){
      var targets=data.accumulators.targets||{6:6,12:4},active=activeAccaTickets(new Map(data.fixtures.map(function(f){return [f.fixture_id,f];})));
      card('ACCAs',['Legs','Active / target','Won','Lost','Awaiting'],[6,12].map(function(size){var p=accaPerformance(size);return [size,active.filter(function(ticket){return ticket.leg_count===size;}).length+' / '+Number(targets[size]||(size===6?6:4)),p.wins,p.losses,p.pending];}));
    }
    root.appendChild(grid);
    root.appendChild(node('p','Graded means a confirmed win or loss. Awaiting means the result or settlement evidence is still pending. Last successful refresh: '+fmt(data.last_success_at)+'.','hub-summary__note'));
  }

  function populateCompetitionFilter(){
    var select=$('filter-competition');if(!select||!data)return;
    var current=competition;var entries=new Map();data.fixtures.forEach(function(f){if(teamMatches(f,query)&&(!query||inTeamSearchScope(f))&&stageFor(f).state!=='PRIVATE')entries.set(competitionKey(f),competitionLabel(f));});
    var names=Array.from(entries.keys()).sort(function(a,b){return entries.get(a).localeCompare(entries.get(b))||a.localeCompare(b);});
    select.replaceChildren();select.disabled=!!query&&!names.length;var all=node('option',query?(names.length?'All matching leagues and countries':'No matching leagues'):'All leagues and countries');all.value='';select.appendChild(all);
    names.forEach(function(name){var label=entries.get(name);if(names.some(function(other){return other!==name&&entries.get(other)===label;}))label+=' (competition '+name.split('|').pop()+')';var o=node('option',label);o.value=name;o.title=label;select.appendChild(o);});
    if(current&&names.indexOf(current)>=0)select.value=current;else{competition='';select.value='';}
  }
  function display(snapshot,registry){
    var live=snapshot.schema_version==='soccer-live-run-v1'&&snapshot.continuously_updated===true;
    if((!live&&snapshot.schema_version!=='soccer-website-evidence-v1')||snapshot.test_only!==true||!Array.isArray(snapshot.fixtures)||(!live&&snapshot.fixtures.length!==52)){
      throw Error('Unexpected evidence response');
    }
    data=snapshot;
    marketRegistry=registry;
    populateCompetitionFilter();
    showStatus(live?(Date.now()-Date.parse(snapshot.last_success_at)>Math.max(600000,Number(snapshot.refresh_interval_seconds||300)*2000)?'Update overdue':'Updated every '+Math.round(Number(snapshot.refresh_interval_seconds||300)/60)+' minutes'):'Saved test evidence');
    $('hub-account-link').textContent='Account';
    $('hub-account-link').href='subscription.html';
    $('hub-controls').hidden=false;
    $('secondary-controls').hidden=false;
    $('funnel-panel').hidden=true;
    $('edgemind-panel').hidden=true;
    $('legend-panel').hidden=false;
    $('freshness-indicator').textContent='Calendar refreshed '+fmt(data.last_success_at||data.source_observed_at)+' · Latest saved outcome (all dates): '+(data.predictions_saved_at?fmt(data.predictions_saved_at):'none in this cycle');
    $('evidence-notice').textContent=live?'Calendar dates and main kickoff times are SAST. Local review days follow the venue clock (Day 1 = local match day); they can differ between fixtures on the same SAST date. Venue assumptions are identified. Saved outcomes remain unchanged; results are added afterward.':'Saved historical test evidence · Source date '+ymd(data.source_observed_at)+'. Today follows the current SAST date; use History for past fixtures.';
    $('hub-subtitle').textContent=live?'Worldwide football fixtures · Outcomes shown only where supported':'UEFA Nations League · Real saved test evidence';
    var accuracy=$('live-accuracy');accuracy.hidden=!live;
    if(live)renderLiveSummary(accuracy);
    if(live&&data.collection_status&&data.collection_status.mode==='STORED_RECORDS_ONLY'){
      $('evidence-notice').textContent='Displaying saved Scout schedules and recorded outcomes. Live predictions and grading are paused.';
      $('freshness-indicator').textContent='Schedule published '+fmt(data.collection_status.published_at)+' · Last outlook recorded '+(data.predictions_saved_at?fmt(data.predictions_saved_at):'none in this cycle');
    }
    $('evidence-fingerprints').textContent='Source SHA-256: '+data.source_sha256+' · Outcome record SHA-256: '+(data.prediction_batch_sha256||'No current batch');
    render();
  }

  async function evidenceJson(url,headers,timeout,scope){
    var response=await fetch(url,{method:'GET',headers:headers,cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(timeout)});
    if(response.status===401||response.status===403)return {denied:true};
    if(!response.ok){var http=Error(scope+' returned '+response.status);http.httpStatus=response.status;throw http;}
    return {value:await response.json()};
  }
  async function loadFixtureEvidence(token){
    try{return await evidenceJson('/api/evidence/nations-league',{Authorization:'Bearer '+token},45000,'Saved evidence');}
    catch(e){
      if(![502,503,504].includes(e.httpStatus)&&!['AbortError','TimeoutError','TypeError'].includes(e.name))throw e;
      showStatus('Retrying evidence');
      return evidenceJson('/api/evidence/nations-league',{Authorization:'Bearer '+token},30000,'Saved evidence');
    }
  }
  async function load(){
    showStatus('Checking access');
    data=null;
    detailId='';
    $('hub-account-link').textContent='Login';
    $('hub-account-link').href='login.html?next=sports-match-hub.html';
    $('hub-controls').hidden=true;
    $('secondary-controls').hidden=true;
    $('funnel-panel').hidden=true;
    $('edgemind-panel').hidden=true;
    $('legend-panel').hidden=true;
    if($('acca-panel'))$('acca-panel').hidden=true;
    $('result-count').textContent='';
    $('freshness-indicator').textContent='';
    $('evidence-fingerprints').textContent='';

    var token;
    try{token=sessionStorage.getItem('c13_microsoft_access_token');}catch(e){}
    if(!token){
      showStatus('Sign-in required');
      message('Private test evidence','Use your existing linked Microsoft sign-in to see the real fixtures, recorded outcomes and HOLD reasons.',true);
      return;
    }

    message('Loading saved evidence','Retrieving the verified test snapshot.');
    try{
      var replies=await Promise.all([
        loadFixtureEvidence(token),
        evidenceJson('/api/markets/football',{},12000,'Market list').then(function(r){
          return r.value&&r.value.schema_version==='soccer-markets-001-registry-v1'?r.value:null;
        }).catch(function(){return null;})
      ]);
      if(replies[0].denied){
        showStatus('Sign-in required');
        message('Sign-in required','The current session cannot access these private records. Sign in with the existing linked Microsoft account.',true);
        return;
      }
      display(replies[0].value,replies[1]);
      if(!replies[1])showStatus('Fixtures loaded; market list unavailable');
    }catch(e){
      showStatus('Evidence unavailable');
      var why=['AbortError','TimeoutError','TypeError'].includes(e.name)?'The connection did not finish loading the saved evidence.':Number.isInteger(e.httpStatus)?'The evidence service returned HTTP '+e.httpStatus+'.':'The saved evidence could not be opened by this page.';
      message('Saved evidence unavailable',why+' No substitute fixtures or outcomes are shown. Use Refresh evidence to try again.');
    }
  }

  $('filter-lifecycle').addEventListener('change',function(e){lifecycle=e.target.value;detailId='';render();});
  $('filter-competition').addEventListener('change',function(e){competition=e.target.value;detailId='';if(data)render();});
  $('filter-team').addEventListener('input',function(e){query=teamSearchTerm(e.target.value);detailId='';if(data){populateCompetitionFilter();render();}});
  $('clear-filters').addEventListener('click',function(){lifecycle='';query='';competition='';$('filter-lifecycle').value='';$('filter-team').value='';$('filter-competition').value='';detailId='';populateCompetitionFilter();render();});
  $('refresh-evidence').addEventListener('click',load);
  $('nav-toggle').addEventListener('click',function(){
    var nav=$('site-nav');
    var opening=!nav.classList.contains('site-nav--open');
    nav.classList.toggle('site-nav--open',opening);
    $('nav-toggle').setAttribute('aria-expanded',opening?'true':'false');
  });

  loadTeamLogos();
  load();
  setInterval(function(){if(!document.hidden)load();},300000);
})();

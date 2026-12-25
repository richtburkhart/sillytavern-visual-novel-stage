import {validateAcademicTemplate,stageSettingsDraft,importAcademicTemplateDraft,toggleAcademicScopeDraft} from './academic-timetable-041.mjs';
import {currentArtworkScene,scenePassages,timelineKey,placeKey,fingerprint} from './artwork-scene-038.mjs';
import {mountArtwork} from './artwork-controls-038.mjs';
import {resolveVisualScope,sceneOutfit,validateOutfits} from './wycliffe-visual-scope.mjs';
import {makeSubscriptionAnalysis} from './thread-analysis-provider.mjs';
import { validateCalendar } from './scene-calendar.js';
import {selectedCues} from './scene-cues-024.mjs';
import {bindSpriteCues} from './cue-controller-024.mjs';
import { validateAcademyConfig } from './academy-events-023.mjs';
import { makeEvents as makeServerEvents } from './event-adapter-041.mjs';
import { makeEvents as makeBrowserEvents } from './event-adapter-023.mjs';
import { compileSceneBackgrounds, latestVisualHeader, sceneBackgroundCandidates, sceneBackdrop } from './scene-backgrounds-0310.mjs';
const nameKey=x=>x.trim().normalize('NFKC').toLocaleLowerCase('en-US');
const dialogue=/^\s*(?:=>\s*)?(?:\*\*([^*:\n]+)\*\*\s*:|\*\*([^*:\n]+):\*\*|([^*:\n]{1,80}):)\s*["“‘']/u;
const metadata=/^\s*(?:\*\*)?(Stage present|Stage enter|Stage exit)\s*:\s*([^\n]+?)\s*(?:\*\*)?\s*$/iu;
function selectedText(row) {
  if(Array.isArray(row?.swipes)&&row.swipes.length) {
    return Number.isInteger(row.swipe_id)&&typeof row.swipes[row.swipe_id]==='string' ? row.swipes[row.swipe_id] : '';
  }
  return typeof row?.mes==='string' ? row.mes : '';
}
function visualState(chat,cast,max=1) {
  const allowed=new Map(cast.map(x=>[nameKey(x.name),x.name]));
  const lookup=x=>allowed.get(nameKey(x));
  let scene='', confirmed=null, heard=[], newest=null;
  for(const row of chat) {
    if(row?.is_user||row?.is_system)continue;
    newest=row;
    let turn=[], exits=new Set(), fenced=false;
    for(const line of selectedText(row).split(/\r?\n/)) {
      if(/^\s*(?:```|~~~)/.test(line)){fenced=!fenced;continue;}
      if(fenced)continue;
      // The configured Narrator's dated header: only its location, not its date, resets staging.
      const heading=line.match(/^\s*(?:\*\*)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s.+\s\|\s(.+?)\s*(?:\*\*)?\s*$/i);
      if(heading) {
        const location=nameKey(heading[1]);
        if(location!==scene){scene=location;confirmed=null;turn=[];exits=new Set();}
        continue;
      }
      const cue=line.match(metadata);
      if(cue) {
        const values=cue[2].split(/[,;]/).map(x=>lookup(x)).filter(Boolean);
        const tag=cue[1].toLowerCase();
        if(tag==='stage present'){
          // Unknown-only lists clear the stage rather than leaking guesswork.
          confirmed=new Set(values);exits=new Set();turn=[];
        } else if(tag==='stage enter'){
          confirmed ??=new Set(turn);
          for(const x of values){confirmed.add(x);exits.delete(x);}
        } else {
          for(const x of values){confirmed?.delete(x);exits.add(x);}
          turn=turn.filter(x=>!exits.has(x));
        }
        continue;
      }
      const speech=line.match(dialogue);
      if(speech) {
        const who=lookup(speech[1]||speech[2]||speech[3]);
        if(who&&!exits.has(who)&&(!confirmed||confirmed.has(who))){
          turn=turn.filter(x=>x!==who).concat(who);
        }
      }
    }
    heard=turn;
  }
  if(!newest||chat.at(-1)?.is_user)return {active:null,cast:[]};
  const last=heard.at(-1);
  const people=confirmed?[...confirmed]:heard;
  if(!people.length)return {active:null,cast:[]};
  // Unconfirmed scenes: the latest explicitly speaking NPC only, never stale across turns.
  if(!confirmed)return {active:last,cast:last?[last]:[]};
  const order=last?[last,...people.filter(x=>x!==last)]:people;
  return {active:last??people[0],cast:order.slice(0,max)};
}

const norm = s => s.trim().normalize('NFKC').toLocaleLowerCase('en-US');
function explicitActor(text, cast) {
  // A name in narration or a line addressed to someone is not a performance cue.
  const m=text.match(/^\s*(?:=>\s*)?(?:Acting\s*:\s*([^:\n]+?)(?:\s*:\s*|$)|([^:\n]+?)\s*:\s*["“‘'])/iu);
  const key=m && norm(m[1]||m[2]);
  return key && cast.find(x=>norm(x.name)===key)?.name || null;
}
// Consider at most one adjacent labelled beat; never infer from narrative mentions.
const remoteBeat=/\b(?:over|through|via|from)\s+(?:the\s+|a\s+)?(?:phone|radio|mirror|speaker|intercom|communicator|another room|outside|afar)\b|\b(?:voice[- ]?over|off[- ]?screen|remotely|telepathically|disembodied|unseen voice|across the courtyard)\b/iu;
const sceneBeat=/^\s*(?:(?:scene|location|cut to|meanwhile|elsewhere)\s*:|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?.*\s\|\s)/iu;
function beatCast(beats, idx, cast, max) {
  const active=explicitActor(beats[idx]??'',cast);
  if(max!==2)return {active,cast:active?[active]:[]};
  const known=new Map(cast.map(x=>[norm(x.name),x.name]));
  let present=null, outgoing=new Set();
  for(let j=0;j<=idx;j++){
    const line=beats[j]??'';
    if(sceneBeat.test(line)){present=null;outgoing.clear();continue;}
    const note=line.match(/^\s*Stage (present|enter|exit)\s*:\s*([^\n]+)\s*$/iu);
    if(!note)continue;
    const names=note[2].split(/[,;]/).map(x=>known.get(norm(x))).filter(Boolean);
    if(note[1].toLowerCase()==='present'){present=new Set(names);outgoing=new Set();}
    else if(note[1].toLowerCase()==='enter'){present??=new Set();for(const n of names){present.add(n);outgoing.delete(n);}}
    else for(const n of names){present?.delete(n);outgoing.add(n);}
  }
  if(!active||outgoing.has(active)||remoteBeat.test(beats[idx]??'')|| (present&&!present.has(active)))return {active:null,cast:[]};
  function localAt(index) {
    const line=beats[index]??'';
    const name=explicitActor(line,cast);
    return name&&name!==active&&!outgoing.has(name)&&!remoteBeat.test(line)&&!sceneBeat.test(line)?name:null;
  }
  // Confirmed presence wins. Otherwise a same-block boundary or narrative
  // passage prevents looking farther, and a known previous partner is stable.
  const second=present?[...present].find(x=>x!==active):localAt(idx-1)??localAt(idx+1);
  return {active,cast:second?[active,second]:[active]};
}
// Display-only, bounded, deterministic parsing. No inferred internal emotions.
const visiblePoseRules=[
 ['suppressed-amusement', /^(?:(?:bites|biting) back (?:a|her|his) (?:smile|laugh|grin|chuckle)|(?:stifles|suppresses|swallows|hides) (?:a|her|his) (?:smile|laugh|grin|chuckle)|(?:tries|struggles) not to (?:smile|laugh|grin)|(?:presses|purses) (?:her|his|their) lips together (?:to keep from|to stop herself from|to stop himself from) (?:smiling|laughing)|(?:smothers|muffles) (?:a|her|his) (?:laugh|chuckle)|(?:her |his |their )?(?:mouth|lips) twitch(?:es)? (?:with|in) amusement|(?:is )?press(?:es|ing) (?:her|his) lips together against (?:a|her|his) laugh)\b/iu],
 ['embarrassment', /^(?:blush(?:es|ing)?|flushes (?:pink|red|with embarrassment)|turns (?:pink|red)(?: at the ears| with embarrassment)|(?:her |his |their )?cheeks (?:flush(?:es)?|redden(?:s)?)|looks away,? (?:blushing|flushed)|(?:her |his |their )?(?:ears|face) (?:go|goes|turn|turns) (?:pink|red))\b/iu],
 ['teasing', /^(?:grins (?:teasingly|mischievously|wickedly)|smiles (?:teasingly|mischievously)|arches (?:a|an|one|her|his) eyebrow (?:teasingly|mischievously)|winks|smirks)\b/iu],
 ['disapproval', /^(?:(?:crosses|folds) (?:her|his|their) arms|gives (?:you |him |her )?(?:an? |a look of )?(?:pointed |flat )?disapprov(?:al|ing look))\b/iu],
 ['annoyance', /^(?:rolls (?:her|his|their) eyes|scowls|glares|narrows (?:her|his|their) eyes)\b/iu],
 ['nervousness',/^(?:fidgets|wrings (?:her|his|their) hands|twists (?:her|his|their) hands|takes (?:a|an) unsteady breath)\b/iu],
 ['surprise',/^(?:startles|jolts|gasp(?:s)?|(?:her |his |their )?eyes widen(?:s)?|jerks back in surprise)\b/iu],
 ['confusion',/^(?:cocks (?:her|his|their) head|knits (?:her|his|their) brows|furrows (?:her|his|their) (?:brow|brows)|blinks in confusion)\b/iu],
 ['amusement',/^(?:chuckles|snorts (?:in|with) amusement|laughs|grins|smiles (?:in|with) amusement|grin (?:returns|widens)|gives (?:you|him|her|them) (?:a|an) (?:crooked|sideways|wry|quick) grin|(?:gives|lets out) (?:a|an) (?:soft|quiet|knowing|unsteady|short|small|startled)(?:,? (?:soft|quiet|knowing|unsteady|short|small|startled)){0,2} laugh)\b/iu],
 ['joy',/^(?:beams|brightens|breaks into (?:a|an) (?:bright|wide|radiant) smile|smiles warmly)\b/iu],
 ['sadness',/^(?:sobs|weeps|wipes (?:away )?(?:a|her|his|their) tears?|(?:her |his |their )?eyes fill with tears)\b/iu],
 ['neutral',/^(?:relaxes (?:her|his|their) face|returns to (?:a|an) neutral expression|lets (?:her|his|their) expression settle)\b/iu],
];
// Manual selection may use any approved expression-pack label whose private asset is actually mapped.
const manualPoseLabels=new Set([...visiblePoseRules.map(r=>r[0]),...'admiration amusement anger annoyance approval caring confusion curiosity desire disappointment disapproval disgust embarrassment excitement fear gratitude grief joy love nervousness neutral optimism pride realization relief remorse sadness surprise'.split(' ')]);
const visiblyThere=/^(?:sits|settles|stands|leans|looks|turns|sets|places|takes|taps|steps (?:inside|into|closer|forward)|enters|arrives|joins|approaches|walks (?:in|into|over)|returns|comes (?:in|into|over)|moves (?:beside|closer)|faces|holds|shakes|nods|glances|raises|lowers|lifts|gestures|reaches|pulls|pushes|opens|closes|rests)\b/iu;
const clearlyLeaves=/^(?:exits|leaves)(?:\s*[.!?]?(?:$)|\s+(?:the (?:room|hall|hallway|grand hall|archives|covered walk|cloisters|courtyard|chamber|library|scene|table|classroom|corridor)|through the (?:door|archway))\b)|^(?:walks|steps|heads|slips|hurries|storms|stalks) out(?:\s*[.!?]?(?:$)|\s+(?:of the (?:room|hall|grand hall|archives|library|courtyard|chamber|classroom|corridor)|through the (?:door|archway))\b)|^disappears (?:through (?:the |a )?(?:door|archway)|around the corner)\b/iu;
const gloss=/\b(?:says|said|asks|asked|mentions|mentioned|imagin(?:es|ed)|recalls|recalled|remembers|remembered|heard that|hopes|wishes|thinks|thinks of|how|if|would|might|as though|as if|looks like|could see)(?:\s+that)?\s*$/iu;
// Keep a single recent reference, and drop it when another person could be meant.
// This is deliberately not a coreference engine: no guesses from a name's gender,
// inferred emotions, or offstage dialogue.
const notCurrent=/\b(?:did not|didn't|does not|doesn't|do not|don't|never|neither|not|no longer|almost|nearly|would|might|could|should|may|used to|formerly|yesterday|last night|earlier that day|for a moment you|seem(?:s|ed)? to|appear(?:s|ed)? to|pretend(?:s|ed)? to|imagines?|imagined|remembers?|remembered|recalls?|recalled|if|whether|according to|as though|as if|looks like)\b/iu;
const figurative=/\b(?:grins? and bears? it|(?:eyes|face|cheeks) (?:widen|flush|redden) (?:in|on|within) (?:your|his|her|their) (?:memory|mind)|laughs? (?:it off in theory|in [\w' ]{0,30}face))\b/iu;
const linkedGesture=/^(?:grinning|laughing|chuckling|blushing|scowling)(?=\b)/iu;
const directPoseTail= /^(?:(?:still|visibly|quietly|briefly|slightly|slowly|then|immediately|finally|openly|involuntarily)\s+)*/iu;
const tagVerb='(?:says|said|asks|asked|replies|replied|answers|answered|murmurs|whispers|adds|said softly|mutters|offers|retorts|calls)';
const authoredQuote=/"[^"\n]*"|‘[^\n]*?’(?![\p{L}])|(?<=^|[:\s])'[^'\n]+'(?![\p{L}])/gu;
function posePlain(s){
 return String(s??'').normalize('NFKC').replace(/^[\t ]*[>#]+[\t ]*/gm,'')
  .replace(/\*\*|__|(?<!\w)[*_]|[*_](?!\w)/gu,'').replace(/[“”]/g,'"').trim();
}
function poseKey(s){
 return posePlain(s).replace(/[‘’]/g,"'").replace(/\s+/g,' ').replace(/\s+([:;.,!?])/g,'$1').trim();
}
function selectedBlocks(row){
  const chunks=selectedText(row).replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/);
  let fenced=false;const result=[];
  for(const block of chunks){
    if(!block.trim())continue;
    const lines=block.split('\n'),keep=[];
    for(const line of lines){
      if(/^\s*(?:```|~~~)/.test(line)){fenced=!fenced;continue;}
      if(!fenced)keep.push(line);
    }
    // Preserve ordinal correspondence, but never parse fenced prose as an action.
    result.push({raw:block, text:keep.join('\n')});
  }
  return result;
}
function stageSlice(raw, display, n){
 const shown=poseKey(display[n]??''), matched=raw.filter(b=>poseKey(b.raw)===shown);
 if(!shown||!matched.length)return null;
 let occurrence=display.slice(0,n+1).filter(x=>poseKey(x)===shown).length;
 const match=matched[occurrence-1];
 if(!match)return null;
 return raw.slice(0,raw.indexOf(match)+1).map(b=>b.text);
}
function createStageReader(cast, max=2, roster=null){
 const known = new Map();
 for(const actor of cast){
   known.set(norm(actor.name),actor.name);
   for(const a of actor.aliases??[]) known.set(norm(a),actor.name);
 }
 const byName = new Map(cast.map(x=>[x.name,x]));
 const alias = [...known.keys()].sort((a,b)=>b.length-a.length).map(n=>n.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')).join('|');
 const pronoun='he|she|his|her';
 const anyName=alias&&new RegExp('(?<![\\p{L}\\p{N}])('+alias+')(?![\\p{L}\\p{N}])','giu');
 const subject=alias&&new RegExp("^(?:(?:and|but|while|then|before|after|as|yet)\\s+)*(?:(?:$ALIAS)|(?:$PRONOUN))(?=['’\\s]|$)".replace('$ALIAS','('+alias+')').replace('$PRONOUN','('+pronoun+')'),'iu');
 const inverseTag=alias&&new RegExp('^'+tagVerb+'\\s+('+alias+'|he|she)\\b','iu');
 const forwardTag=new RegExp('^'+tagVerb+'\\b','iu');
 const bodyPart=/^(?:(?:pink|pale|tanned)\s+)?(?:mouth|lips|cheeks|ears|face|eyes|grin|brows|eyebrows)\b/iu;
 let where=null, present=new Map(), spots=Array(max).fill(null), speaker=null;
 let last=null, nonPresentScene=false;
 const fixed=Array.isArray(roster)?roster.filter(n=>byName.has(n)).slice(0,max):null;
 function clear(){present.clear();spots=Array(max).fill(null);speaker=null;last=null;if(fixed){fixed.forEach((n,i)=>{present.set(n,'neutral');spots[i]=n;});if(fixed.length===1)last={name:fixed[0],gender:null};}}
 clear();
 function enter(name){if(!name||present.has(name)||(fixed&&!fixed.includes(name)))return;present.set(name,'neutral');fill();}
 function fill(){for(const n of present.keys()){if(spots.includes(n))continue;const slot=spots.indexOf(null);if(slot===-1)break;spots[slot]=n;}}
 function leave(name){if(fixed)return;present.delete(name);spots=spots.map(n=>n===name?null:n);if(speaker===name)speaker=null;if(last?.name===name)last=null;}
 function speak(name){if(fixed&&!fixed.includes(name))return;enter(name);speaker=name;if(!spots.includes(name))spots[max-1]=name;}
 function resolve(word, ref){
   const named=known.get(norm(word));
   if(named)return !fixed||fixed.includes(named)?named:null;
   const male=/^h(?:e|is)$/i.test(word), female=/^(?:she|her)$/i.test(word);
   if(!ref||!(male||female))return null;
   // Learned only from explicit, locally attached prose such as “Eli folds his arms.”
   return ref.gender && ref.gender!==(male?'he':'she') ? null : ref.name;
 }
 const possessiveGender=tail=>tail.match(/^(?:[\p{L}]+\s+){0,2}(his|her)\s+(?:own\s+)?(?:arms|eyes|face|cheeks|hands|head|brows?|mouth|lips|ears|expression)\b/iu)?.[1]?.toLowerCase();
 const genders=new Map();
 function reference(name,word,tail=''){
   const gender=/^(he|his)$/i.test(word)?'he':/^(she|her)$/i.test(word)?'she':({his:'he',her:'she'})[possessiveGender(tail)];
   if(gender)genders.set(name,gender);
   return {name,gender:genders.get(name)??null};
 }
 let cueActors;
 function cue(actions){if(nonPresentScene)return;for(const a of actions){const name=known.get(norm(a.id.replaceAll('_',' ')));if(!name)continue;
  if(a.op==='-'){leave(name);continue;}if(a.op==='+')enter(name);
  if(present.has(name)&&a.pose)present.set(name,a.pose); }fill();}
 function read(passage, prose=true){
  speaker=null;
  if(/^\s*>/.test(passage))return; // Blockquotes are not staged as current action.
  for(let line of posePlain(passage).split('\n')){
   if(!line.trim())continue;
   const h=line.match(/^\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s.*?\s\|\s(.+)$/iu);
   if(h){const place=placeKey(h[1]);nonPresentScene=false;if(where!==place){clear();where=place;}continue;}
   if(/^\s*(?:flashback|flash-forward|hypothetical|recollection)\s*:\s*$/iu.test(line)){nonPresentScene=true;last=null;continue;}
   if(/^\s*(?:back to the present|present day|current scene)\s*:?\s*$/iu.test(line)){nonPresentScene=false;last=null;continue;}
   if(nonPresentScene||/^\s*(?:flashback|flash-forward|hypothetical|recollection)\s*:/iu.test(line)){last=null;continue;}
   const cut=line.match(/^\s*(?:scene|location|cut to|meanwhile|elsewhere)\s*:\s*(.*?)$/iu);
   if(cut){clear();where=cut[1]?norm(cut[1]):null;continue;}
   const cue=line.match(metadata);
   if(cue){
     last=null;
     const names=cue[2].split(/[,;]/).map(x=>known.get(norm(x))).filter(Boolean);
     const kind=cue[1].toLowerCase();
     if(kind==='stage present'){for(const n of present.keys())if(!names.includes(n))leave(n);}
     if(kind==='stage exit')for(const n of names)leave(n);
     else for(const n of names)enter(n);
     fill();continue;
   }
   if(!subject)continue;
   // Wyvern exports may prefix action prose with a contribution label;
   // do not count the label alone as visible speech unless a quote follows.
   if(/^\[[^:\]\n]+:[^\]\n]+\]$/.test(line))continue;
   const contribution=line.match(/^=>\s*([^:\n]+)\s*:\s*/u);
   if(contribution&&!dialogue.test(line))line=line.slice(contribution[0].length).replace(/^\[[^:\]\n]+:[^\]\n]+\]\s*/u,'');
   const label=line.match(dialogue);
   const lead=label&&known.get(norm(label[1]||label[2]||label[3]));
   const quotes=[...line.matchAll(authoredQuote)];
   const masked=line.replace(authoredQuote,x=>' '.repeat(x.length));
   if(label)last=null; // An unknown label is not permission to carry a prior speaker forward.
   if(lead&&(!fixed||fixed.includes(lead))&&!remoteBeat.test(masked)){speak(lead);last=reference(lead,lead);}
   if(!prose)continue;
   // Remove the label but remember the quote boundary for “...,” Eli says.
   const clean=label?masked.slice(masked.indexOf(':')+1):masked;
   const quoted=quotes.length>0;
   if(!clean.trim()){if(!lead&&(!quoted||remoteBeat.test(masked)))last=null;continue;}
   for(const sentence of clean.split(/(?<=[.!?])\s+|;/u)){
    const trimmed=sentence.trim().replace(/^[,—–]+\s*/u,'').replace(/\bgrins? and bears? it\b/giu,'endures it');
    if(!trimmed)continue;
    const nonCurrent=/^(?:if|suppose|imagine|remember(?:ing)?|in (?:the past|your memory|a flashback)|yesterday|last night|earlier)\b/iu.test(trimmed);
    let embedded=false;
    const clauses=trimmed.split(/,\s*|\s+[—–]\s+|\s+(?=(?:and|but|while|then|yet)\s+)/iu);
    let current=last, latest=null;
    const mentions=new Set([...trimmed.matchAll(anyName)].map(m=>known.get(norm(m[1]))));
    // Names from multiple people in a sentence are not a safe antecedent for the next sentence.
    for(let j=0;j<clauses.length;j++){
     const clause=clauses[j].trim();
     if(!clause)continue;
     let m=clause.match(subject), actor=null, tail=clause, implicit=false;
     const inv=quoted&&clause.match(inverseTag);
     if(inv&&!nonCurrent&&!embedded&&!notCurrent.test(clause)&&!remoteBeat.test(trimmed)){
       actor=resolve(inv[1],current);
       if(actor){speak(actor);current=latest=reference(actor,inv[1]);}
       continue;
     }
     const presentClause=!nonCurrent&&!embedded&&!notCurrent.test(clause)&&!remoteBeat.test(trimmed);
     if(/\b(?:imagines?|imagined|remembers?|remembered|recalls?|recalled|as if|as though|pretends?)\b/iu.test(clause))embedded=true;
     if(m){
       tail=clause.slice(m[0].length).trimStart().replace(/^['’]s\s+/iu,'');
       const word=m[1]||m[2], named=Boolean(m[1]);
       // An object of another character's action is never treated as a new actor.
       const guardedRef=j===0||mentions.size<=1 ? current : null;
       actor=resolve(word,named?null:guardedRef);
       if(!actor || (/^(his|her)$/iu.test(word)&&!bodyPart.test(tail))){current=null;continue;}
       if(presentClause){current=latest=reference(actor,word,tail);}else current=latest=null;
     } else if(current && j>0 && (/^(?:(?:and|but|then|yet)\s+)/iu.test(clause)||linkedGesture.test(clause))&&mentions.size<=1){
       actor=current.name;implicit=true;tail=clause.replace(/^(?:and|but|then|yet)\s+/iu,'');
     } else if(j===0){current=latest=null;}
     if(!actor||!presentClause||figurative.test(tail))continue;
     tail=tail.replace(directPoseTail,'');
     if(implicit)tail=tail.replace(linkedGesture,word=>({grinning:'grins',laughing:'laughs',chuckling:'chuckles',blushing:'blushes',scowling:'scowls'})[word.toLowerCase()]);
     if(quoted&&forwardTag.test(tail)){speak(actor);continue;}
     if(clearlyLeaves.test(tail.replace(/\s+and\s*$/iu,'').trim())){leave(actor);current=latest=null;continue;}
     const pose=visiblePoseRules.find(([,rule])=>rule.test(tail))?.[0];
     if(pose||(!implicit&&visiblyThere.test(tail))){enter(actor);if(pose)present.set(actor,pose);}
    }
    // An untagged quotation is not evidence of a new speaker, and clears no stage pose.
    const otherPerson=/\b(?:him|them|someone|another (?:student|person)|(?:the|a) (?:boy|girl|woman|man|student|professor))\b|\bher\s*[.!?]?$/iu.test(trimmed);
    last=latest&&present.has(latest.name)&&mentions.size<2&&!otherPerson&&!nonCurrent ? latest : null;
   }
   fill();
  }
 }
 return {read,cue,get cueActors(){return cueActors??=new Map(cast.map(a=>[a.name.replaceAll(' ','_'),new Set(Object.keys(a.poses??{}))]));},frame(){
   return spots.flatMap((name,slot)=>{
    if(!name)return [];
    const a=byName.get(name),pose=present.get(name);
    const fallback={'suppressed-amusement':'amusement',teasing:'amusement',disapproval:'annoyance'}[pose];
    return [{name,slot,pose,focus:speaker===name,muted:Boolean(speaker&&speaker!==name),src:a.poses?.[pose]??a.poses?.[fallback]??a.src}];
   });
 }};
}

const tags=new Set(['P','BR','EM','STRONG','B','I','S','DEL','U','CODE','BLOCKQUOTE','UL','OL','LI','PRE','H1','H2','H3','H4','H5','H6','HR','Q']);
function copySafe(src){
  if(src.nodeType===Node.TEXT_NODE)return document.createTextNode(src.data);
  const target=tags.has(src.tagName)?document.createElement(src.tagName):document.createDocumentFragment();
  for(const child of src.childNodes)target.append(copySafe(child));
  return target;
}
function stepsOf(message) {
  const blocks=[];
  for (const child of message.childNodes) {
    if (child.nodeType===Node.ELEMENT_NODE && ['DIV','SECTION','BLOCKQUOTE'].includes(child.tagName) && child.querySelector('p')) blocks.push(...stepsOf(child));
    else if (child.textContent?.trim()) blocks.push(child);
  }
  // Metadata is hidden only when it occupies a whole rendered block. Never drop prose.
  return blocks;
}
function paragraphStage() {
  let key=null, cursor=0, done=false, blocks=[], lastRow, rendered=null, revision=0;
  const pane=document.createElement('section');
  pane.id='st-lab-vn-beat'; pane.setAttribute('aria-label','Visual Novel paragraph'); pane.hidden=true;
  const body=document.createElement('div');body.className='vn-beat-copy';body.setAttribute('aria-live','polite');
  const controls=document.createElement('nav');controls.setAttribute('aria-label','Paragraph navigation');
  const counter=document.createElement('span');
  function button(label, action){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;}
  const back=button('Back',()=>{cursor=Math.max(0,cursor-1);paint();});
  const next=button('Next',()=>{cursor++;done=cursor>=blocks.length;paint(true);});
  const exit=button('Full chat',()=>{done=true;paint(true);});
  controls.append(back,counter,next,exit);pane.append(body,controls);
  document.documentElement.append(pane);
  body.addEventListener('click',e=>{if(e.detail>1||window.getSelection()?.toString()||e.defaultPrevented)return;next.click();});
  let rerender=()=>{};
  function paint(focus=false) {
    const step=!done && key && blocks[cursor];
    pane.hidden=!step;
    document.documentElement.classList.toggle('st-lab-vn-stepping',Boolean(step));
    if(step){
      if(rendered!==step){rendered=step;body.replaceChildren(copySafe(step));body.scrollTop=0;}
      const label=cursor+1+' / '+blocks.length;
      if(counter.textContent!==label)counter.textContent=label;
      if(back.disabled!==(cursor===0))back.disabled=cursor===0;
      const caption=cursor===blocks.length-1?'Reply':'Next';
      if(next.textContent!==caption)next.textContent=caption;
    }
    else if(focus && pane.contains(document.activeElement))document.querySelector('#send_textarea')?.focus({preventScroll:true});
    rerender();
  }
  return (c,scope,valid,generating,cast,max,poses,cueMode,onStep)=>{
    rerender=()=>{
      if(pane.hidden)return onStep(null);
      const shown=blocks.map(x=>x.textContent??'');
      const row=c.chat.at(-1), prior=c.chat.slice(0,-1).filter(x=>!x.is_user&&!x.is_system);
      const prefix=stageSlice(selectedBlocks(row),shown,cursor);
      if(!cueMode)return onStep({revision,invalidPrefix:!prefix},prefix??[]);
      if(!poses)return onStep(beatCast(shown,cursor,cast,max),prefix??[]);
      // A swipe can reach context before the DOM rerenders. Hide rather than reading the old DOM.
      if(!prefix)return onStep({frames:[],key:revision,max},[]);
      const reader=createStageReader(cast,max);
      if(!cueMode){
        for(const r of prior)for(const b of selectedBlocks(r))reader.read(b.text);
        for(const b of prefix)reader.read(b);
      }else{
        function replay(blocks,r){
          const cues=selectedCues(r,reader.cueActors), lookup=cues.length?new Map(cues.map(a=>[a.passage,a.actions])):null;
          for(const [i,b] of blocks.entries()){reader.read(b,!lookup);if(lookup?.has(i))reader.cue(lookup.get(i));}
        }
        for(const r of prior)replay(selectedBlocks(r).map(b=>b.text),r);
        replay(prefix,row);
      }
      onStep({frames:reader.frame(),key:revision,max},prefix);
    };
    if(!valid||generating){blocks=[];paint();return;}
    const row=c.chat?.at(-1);
    if(!row||row.is_user||row.is_system){key=null;blocks=[];paint();return;}
    const id=c.chat.length-1;
    const actual=document.querySelector('#chat > .mes.last_mes .mes_text');
    if(!actual||actual.closest('.mes')?.getAttribute('mesid')!==String(id)){blocks=[];paint();return;}
    const text=selectedText(row);
    const stamp=JSON.stringify([scope,id,row.swipe_id??null,text,poses?timelineKey(c.chat,selectedText):null]);
    if(stamp!==key||row!==lastRow){key=stamp;lastRow=row;cursor=0;done=false;revision++;}
    blocks=stepsOf(actual);paint();
  };
}

// Replay selected narration; the accepted scene header remains the only clock.
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const months='January February March April May June July August September October November December'.split(' ');
const monthWeights={
  winter:[.15,.37,.65,.90],spring:[.25,.47,.73,.92],
  summer:[.41,.62,.78,.91],autumn:[.23,.44,.68,.9],
};
const hour=3600000;
const header=/^\s*(?:\*\*)?(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), (\w+) (\d{1,2}), (\d{4}), (\d\d):(\d\d)\s*\|\s*(.+?)\s*(?:\*\*)?\s*$/;
function getHeader(line){
 const m=line.match(header); if(!m)return null;
 const [day,month,d,y,h,min]=m.slice(1,7), mo=months.indexOf(month), year=+y;
 if(mo<0||+h>23||+min>59||year<1000||+d<1||+d>31)return null;
 const t=Date.UTC(year,mo,+d,+h,+min), dt=new Date(t);
 if(dt.getUTCMonth()!==mo||dt.getUTCDate()!==+d||days[dt.getUTCDay()]!==day)return null;
 return {t,place:m[7],region:m[7].split('>')[0].trim(),month:mo,hour:+h};
}
function pickText(row){
 if(Array.isArray(row.swipes)&&row.swipes.length){
  return Number.isInteger(row.swipe_id)&&typeof row.swipes[row.swipe_id]==='string'?row.swipes[row.swipe_id]:'';
 }
 return typeof row.mes==='string'?row.mes:'';
}
function noise(seed,index){
 let h=2166136261;
 for(const c of String(seed)+'/'+index)h=Math.imul(h^c.charCodeAt(0),16777619);
 h=Math.imul(h^(h>>>16),0x7feb352d);
 h=Math.imul(h^(h>>>15),0x846ca68b);
 return ((h^(h>>>16))>>>0)/4294967296;
}
function seasonal(m){return m===11||m<2?'winter':m<5?'spring':m<8?'summer':'autumn'}
function generated(time,seed){
 // One smooth weather front sampled at fixed story-time intervals. No timer or event queue.
 const index=Math.floor(time.t/(10*hour)), x=time.t/(10*hour)-index;
 const s=x*x*(3-2*x), k=seed+'/'+time.region, v=(1-s)*noise(k,index)+s*noise(k,index+1);
 const b=monthWeights[seasonal(time.month)], cat=b.findIndex(c=>v<c);
 return ['Clear','Partly cloudy','Overcast','Light rain','Steady rain'][cat<0?4:cat];
}
// Standalone labels in narrator prose, never commands the player must type.
// Either before or immediately after the date header (ignoring blank lines).
function chronologyCue(line){
 let s=line.trim();
 if(!s||/^(?:>|["“'‘`]|[-+]\s)/.test(s))return '';
 s=s.replace(/^#{1,6}\s+/,'').replace(/^([*_]{1,3})(.*?)\1$/,'$2').trim();
 if(/^(?:flashback|flash[ -]forward|hypothetical(?: scene)?|imagined scene|possible future|dream sequence|memory sequence)(?:[.!]?|:\s*[^.!?]{0,70})$/i.test(s))return 'aside';
 if(/^(?:back (?:in|to) the present(?: timeline)?|return to (?:the present(?: timeline)?|richard)|back with richard|present timeline)(?:[.!]?|:\s*[^.!?]{0,70})$/i.test(s))return 'present';
 if(/^present timeline correction[.:!]?$/i.test(s))return 'correction';
 return '';
}

const weatherFacts=[
 [/^(?:the )?(?:rain(?:storm)?|downpour|storm|drizzle|clouds)\b.{0,135}\b(?:gives? way to (?:a )?clear (?:sky|skies)|leav(?:es|ing) (?:a )?clear (?:sky|skies)|sky (?:clears|(?:is|turns) clear)|clear (?:sky|skies) (?:opens?|return|returns|appears?))\b/i,'Clear'],
 [/^(?:(?:the )?sky (?:is|remains|turns) (?:still )?overcast|clouds (?:blanket|cover|close over) the sky)\b/i,'Overcast'],
 [/^(?:(?:the )?sky (?:clears|(?:is|remains|turns) (?:now )?clear)|(?:a )?clear (?:sky|skies) (?:stretches?|opens?|return|returns|greets?|overhead)|(?:the )?clouds break and (?:the )?rain stops|(?:the )?rain(?:storm)? (?:stops|eases to a stop|has stopped))\b/i,'Clear'],
 [/^(?:(?:a |the )?thunderstorm (?:rolls? in|breaks?(?: overhead)?|erupts?|starts?|begins?|rages?|(?:has )?arrived|lashes|batters)|thunder cracks.{0,60}\b(?:rain|downpour)\b)\b/i,'Thunderstorm'],
 [/^(?:(?:a |the )?rainstorm (?:rolls? in|breaks?(?: overhead)?|erupts?|starts?|begins?|rages?|(?:has )?arrived|lashes|batters))\b/i,'Rainstorm'],
 [/^(?:(?:the )?rain (?:pours|hammers|lashes|comes down in a sheet)|(?:a |the )?downpour (?:starts?|batters?|falls?|sweeps|begins?))\b/i,'Heavy rain'],
 [/^(?:light rain (?:falls|begins)|(?:a light )?drizzle (?:falls|starts|begins|drifts))\b/i,'Light rain'],
 [/^(?:steady rain (?:falls|sweeps)|(?:the )?rain (?:falls|starts|begins|spatters|taps)|it(?: is|['’]s) raining)\b/i,'Rain'],
 [/^(?:snow (?:falls|starts|begins)|snowflakes (?:fall|drift))\b/i,'Snow'],
 [/^(?:fog (?:rolls|lies|hangs|thickens)|a thick fog (?:rolls|blankets))\b/i,'Fog'],
];
function weatherFact(line){
 let s=line.trim().replace(/^([*_]{1,3})(.*?)\1$/,'$2').trim();
 if(!s||/^(?:>|["“'‘`]|[-+]\s)/.test(s))return '';
 // A line must assert local conditions, not describe a forecast, memory or possibility.
 if(/\b(?:later today|tomorrow|afar|in the distance|as if|might|could|would|apparently|forecast|yesterday|remember\w*|imagin\w*|suppos\w*|if|wish\w*|plan(?:s|ned|ning)? to)\b/i.test(s))return '';
 s=s.replace(/^(?:Outside|Overhead|Now|At (?:dawn|sunrise|midday|noon|dusk|sunset)|By (?:dawn|sunrise|midday|noon|dusk|sunset)),?\s+/i,'');
 return weatherFacts.find(([pattern])=>pattern.test(s))?.[1]??'';
}
function inferWeather(rows,{seed='Wycliffe-weather-v1',limit=rows.length}={}){
 let current, sourceRowIndex=-1, acceptedHeaderLineIndex=-1, active=false, mode='present';
 const anchors=new Map();
 for(let rowIndex=0;rowIndex<Math.min(rows.length,limit);rowIndex++){
  const row=rows[rowIndex];
  if(!row||row.is_user||row.is_system)continue;
  const lines=pickText(row).split(/\r?\n/);
  let fence='', pending='';
  for(let i=0;i<lines.length;i++){
   const l=lines[i], delimiter=/^\s*(`{3,}|~{3,})/.exec(l)?.[1];
   if(delimiter){
    if(!fence)fence=delimiter;
    else if(fence[0]===delimiter[0]&&delimiter.length>=fence.length)fence='';
    continue;
   }
   if(fence||!l.trim())continue;
   const cue=chronologyCue(l);
   if(cue){
    pending=cue;
    if(cue==='aside'){mode='aside';active=false;}
    continue;
   }
   const h=getHeader(l);
   // An invalid header cannot attach weather to the last valid header.
   if(!h&&header.test(l)){pending='';active=false;continue;}
   if(h){
    const lineIndex=i;
    let next=i+1;
    while(next<lines.length&&!lines[next].trim())next++;
    const after=chronologyCue(lines[next]??'');
    // A labeled before-header scene takes priority. A following cue is then
    // handled in its own turn rather than silently swallowed as a second label.
    const scene=pending||after;
    if(!pending&&after)i=next;
    pending='';
    if(scene==='aside'){mode='aside';active=false;continue;}
    if(scene==='present'||scene==='correction')mode='present';
    if(mode==='aside'||(current&&h.t<current.t&&scene!=='correction')){active=false;continue;}
    if(current&&h.t<current.t)anchors.clear();
    current=h;sourceRowIndex=rowIndex;acceptedHeaderLineIndex=lineIndex;active=true;continue;
   }
   // Ordinary prose cannot cause a chronology correction or end a flashback.
   if(pending){pending='';active=false;}
   if(!current||!active||mode!=='present')continue;
   const fact=weatherFact(l);
   if(fact)anchors.set(current.region,{t:current.t,value:fact});
  }
 }
 if(!current)return null;
 const anchored=anchors.get(current.region);
 const override=anchored&&current.t>=anchored.t&&current.t-anchored.t<4*hour;
 return {clock:current,weather:override?anchored.value:generated(current,seed),source:override?'observed':'seasonal',sourceRowIndex,acceptedHeaderLineIndex};
}
function contextEntry(w){
 return w?`Outdoor weather: ${w.weather.toLowerCase()}. Use only when it matters.`:'';
}


const ID='st-lab-vn-stage';
const KEY='stLabVnStage.config.v1';
const ACCOUNT_KEY='stLabVnStage';
let config={scopes:[]}, manual=null, lastScope='', signature='', installed=false;
const root=document.createElement('div');root.id=ID;root.hidden=true;
root.setAttribute('aria-hidden','true');
const ctx=()=>window.SillyTavern?.getContext?.();
const pathOk=s=>typeof s==='string'&&/^\/user\/images\/(?:[\p{L}\p{N}_ %.-]+\/)*[\p{L}\p{N}_ %.-]+\.(?:webp|png)$/iu.test(s)&&!s.split('/').some(x=>x==='..'||/%2e|%2f|%5c/i.test(x));
function validateScope(x){
  if(!x||!Array.isArray(x.cast)||typeof x.chat!=='string'||!x.chat.trim()||typeof x.narratorAvatar!=='string'||!x.narratorAvatar.trim())throw Error('Set exact chat ID, narrator avatar and private cast paths.');
  const seen=new Set();
  const cast=x.cast.map(c=>{
    if(typeof c?.name!=='string'||!c.name.trim()||!pathOk(c.src))throw Error('Each sprite needs a name and a PNG/WebP under /user/images/.');
    const name=c.name.trim(), key=name.toLowerCase();
    if(seen.has(key))throw Error('Duplicate cast name.');
    seen.add(key);
    const out={name,src:c.src};
    if(c.aliases!=null){
      if(!Array.isArray(c.aliases)||c.aliases.length>8||c.aliases.some(a=>typeof a!=='string'||!a.trim()||a.length>100))throw Error('Use up to eight short aliases per character.');
      out.aliases=[...new Set(c.aliases.map(a=>a.trim()))];
    }
    if(c.poses!=null){
      if(typeof c.poses!=='object'||Array.isArray(c.poses))throw Error('Poses must map labels to private image paths.');
      const supported=manualPoseLabels;
      out.poses=Object.fromEntries(Object.entries(c.poses).map(([label,src])=>{
        if(!supported.has(label)||!pathOk(src))throw Error('Unsupported pose label or off-site picture.');
        return [label,src];
      }));
    }
    return out;
  });
  const names=new Set(cast.map(c=>norm(c.name)));
  for(const c of cast)for(const a of c.aliases??[]){
    const k=norm(a);if(k===norm(c.name))continue;
    if(names.has(k))throw Error('Ambiguous cast alias: '+a);
    names.add(k);
  }
  const out={chat:x.chat,narratorAvatar:x.narratorAvatar,auto:x.auto===true,max:x.max===2?2:1,cast};
  if(x.expressions===true)out.expressions=true;
  // Explicit opt-in in the exact existing scoped chat + card configuration.
  if(x.cueMode===true)out.cueMode=true;
  if(x.serverStoryState===true)out.serverStoryState=true;
  if(x.academicTimetableEnabled===true)out.academicTimetableEnabled=true;
  if(typeof x.threadAnalysisProfile==='string'&&x.threadAnalysisProfile.length<100){
   out.threadAnalysisProfile=x.threadAnalysisProfile;
  }
  if(x.weather===true)out.weather=true;
  if(x.calendar!=null)out.calendar=validateCalendar(x.calendar);
  if(x.academyCalendar!=null)out.academyCalendar=validateAcademyConfig(x.academyCalendar);
  if(x.backgrounds!=null){compileSceneBackgrounds(x.backgrounds);out.backgrounds=x.backgrounds;}
  if(x.sceneOutfits!=null)out.sceneOutfits=validateOutfits(x.sceneOutfits,pathOk,manualPoseLabels,new Set(cast.map(a=>a.name)));
  return out;
}
function sameScope(x,chat,avatar){return x.chat===chat&&x.narratorAvatar===avatar;}
function validate(x){
  if(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===0)return {scopes:[]};
  const list=Array.isArray(x)?x:Array.isArray(x?.scopes)?x.scopes:[x];
  const scopes=list.map(validateScope);
  if(scopes.some((x,i)=>scopes.slice(0,i).some(y=>sameScope(y,x.chat,x.narratorAvatar))))throw Error('Duplicate exact chat and narrator scope.');
  const academicTimetable=x?.academicTimetable!=null?validateAcademicTemplate(x.academicTimetable):null;
  return academicTimetable?{scopes,academicTimetable}:{scopes};
}
function scopeFor(c, saved=config){
  return resolveVisualScope(c,saved);
}
function upsert(saved,e){
  const scopes=saved.scopes.slice(), i=scopes.findIndex(x=>sameScope(x,e.chat,e.narratorAvatar));
  if(i<0)scopes.push(e);else scopes[i]=e;
  return {...saved,scopes};
}
function loadConfig(){
  const settings=ctx()?.extensionSettings;
  if(!settings)return {scopes:[]};
  try {
    if(Object.hasOwn(settings,ACCOUNT_KEY))return validate(settings[ACCOUNT_KEY]);
    return validate(JSON.parse(localStorage.getItem(KEY)??'null'));
  }catch{return {scopes:[]};}
}
function accountSave(next){
  const c=ctx();
  if(!c?.extensionSettings||typeof c.saveSettingsDebounced!=='function')throw Error('SillyTavern account settings are not ready.');
  c.extensionSettings[ACCOUNT_KEY]=next;
  c.saveSettingsDebounced();
  // Explicit account save wins over any browser-local v0.1.0 preference.
  try{localStorage.removeItem(KEY);}catch{}
}
let frameKey=null, frameSlots=new Map();
function resetFrames(){
  frameSlots.clear();frameKey=null;root.replaceChildren();
  root.classList.remove('vn-pose-stage');
}
function drawFrames({frames,key,max}){
  if(frameKey!==key){resetFrames();frameKey=key;}
  root.classList.add('vn-pose-stage');
  root.style.setProperty('--st-vn-positions',String(max));
  const seen=new Set(frames.map(f=>f.slot));
  for(const [idx,record] of frameSlots)if(!seen.has(idx)){record.host.remove();frameSlots.delete(idx);}
  for(const f of frames){
    let record=frameSlots.get(f.slot);
    if(!record||record.name!==f.name){
      record?.host.remove();
      const host=document.createElement('div');host.className='vn-cast-slot';
      host.style.gridColumn=String(f.slot+1);root.append(host);
      record={name:f.name,host,desired:null,current:null,pending:null};
      frameSlots.set(f.slot,record);
    }
    record.host.classList.toggle('vn-cast-focused',f.focus);
    record.host.classList.toggle('vn-cast-muted',f.muted);
    if(record.desired===f.src)continue;
    record.desired=f.src;
    record.pending?.remove();
    const target=document.createElement('img');target.alt='';target.decoding='async';
    record.pending=target;
    target.className='vn-pose-image';
    target.addEventListener('load',()=>{
      if(frameSlots.get(f.slot)!==record||record.pending!==target||record.desired!==f.src)return;
      record.pending=null;
      const old=record.current;
      for(const image of record.host.querySelectorAll('img'))if(image!==old)image.remove();
      record.host.append(target);
      record.current=target;
      if(!old){target.classList.add('vn-pose-visible');return;}
      void target.offsetWidth;
      requestAnimationFrame(()=>{
        if(record.current!==target||!record.host.isConnected)return;
        target.classList.add('vn-pose-visible');
        old.classList.remove('vn-pose-visible');
        window.setTimeout(()=>old.remove(),210);
      });
    },{once:true});
    target.addEventListener('error',()=>{
      if(frameSlots.get(f.slot)!==record||record.pending!==target)return;
      record.pending=null;
      // A missing variant must not replace an already loaded pose.
      if(!record.current){
        const fallback=record.host.ownerDocument.createElement('img');
        const base=scopeFor(ctx())?.cast.find(a=>a.name===record.name)?.src;
        if(base&&base!==f.src){fallback.alt='';fallback.className='vn-pose-image vn-pose-visible';fallback.src=base;
          record.host.append(fallback);record.current=fallback;}
      }
    },{once:true});
    target.src=f.src;
  }
}
// Scoped current-scene details only; never turn calendar entries into event execution.
const weatherPromptKey='st-lab-weather-current';
const calendarPromptKey='st-lab-calendar-current';
const weatherAttr='data-st-lab-weather', calendarAttr='data-st-lab-calendar';
let sceneTargets=new Set(), sceneCache=null;
function displayScene(rows){
  const selected=rows.map(row=>row&&!row.is_user&&!row.is_system?pickText(row):null);
  if(sceneCache?.selected.length===selected.length&&selected.every((x,i)=>x===sceneCache.selected[i]))return sceneCache.result;
  const result=inferWeather(rows);
  sceneCache={selected,result};
  return result;
}
function sceneRows(c,type){
  const rows=c.chat??[];
  return ['swipe','regenerate'].includes(type)&&rows.at(-1)&&!rows.at(-1).is_user&&!rows.at(-1).is_system
    ? rows.slice(0,-1) : rows;
}
function setSceneContext(c,type){
  if(typeof c?.setExtensionPrompt!=='function')return;
  const scope=scopeFor(c);
  const allowed=(scope?.weather===true||scope?.calendar?.length)&&[undefined,'normal','swipe','regenerate','continue'].includes(type)&&!c.groupId;
  const current=allowed?inferWeather(sceneRows(c,type)):null;
  const weather=scope?.weather===true?contextEntry(current):'';

  // In-chat, depth 1, system. Do not trigger World Info matches.
  c.setExtensionPrompt(weatherPromptKey,weather,1,1,false,0);
  c.setExtensionPrompt(calendarPromptKey,'',1,1,false,0);
}
function updateSceneAttribute(el,key,value){
  if(value){if(el.getAttribute(key)!==value)el.setAttribute(key,value);}
  else if(el.hasAttribute(key))el.removeAttribute(key);
}
function renderSceneDetails(c,setting){
  const fresh=new Set();
  if(setting?.weather===true||setting?.calendar?.length){
    const rows=c?.chat??[], result=displayScene(rows);
    if(result){
      const anchorIndex=result.sourceRowIndex??rows.findLastIndex(x=>x&&!x.is_user&&!x.is_system);
      const message=document.querySelector(`#chat > .mes[mesid="${anchorIndex}"]`);
      const onStage=anchorIndex===rows.length-1; // VN steps always render the selected last reply.
      const shown=onStage?document.querySelectorAll('#st-lab-vn-beat .vn-beat-copy :is(p,h1,h2,h3,h4)'):[];
      const candidates=[...new Set([...shown,...(message?.querySelectorAll('.mes_text :is(p,h1,h2,h3,h4)')??[])])];
      const calendar=events.banner();
      const weather=setting.weather===true?result.weather:'';
      for(const el of candidates){
        const h=getHeader(el.textContent?.trim()??'');
        if(h?.t!==result.clock.t||h?.place!==result.clock.place)continue;
        fresh.add(el);updateSceneAttribute(el,weatherAttr,weather);updateSceneAttribute(el,calendarAttr,calendar);
      }
    }
  }
  for(const el of sceneTargets)if(!fresh.has(el)){el.removeAttribute(weatherAttr);el.removeAttribute(calendarAttr);}
  sceneTargets=fresh;
}

let stage, events, backdrop, generating=false, scheduled=false;
const compiledBackgrounds=new WeakMap();
let artwork;const stageMemo=new Map();let stageMemoCast=null;
function acceptedStage(c,setting,scene,prefix,correction){
 const roster=correction?.roster??null,max=roster?Math.max(1,roster.length):setting.max??2;
 const rows=c?.chat??[];
 const cacheKey=JSON.stringify([c?.chatId,scene?.id??null,timelineKey(rows,selectedText,scene?.rowIndex??0),Array.isArray(prefix)?[prefix.length,fingerprint(prefix.join('\n'))]:null,roster,max,setting.expressions]);
 if(stageMemoCast!==setting.cast){stageMemo.clear();stageMemoCast=setting.cast;}
 if(stageMemo.has(cacheKey))return stageMemo.get(cacheKey);
 const reader=createStageReader(setting.cast,max,roster);
 for(const p of scenePassages(rows,scene,prefix,getHeader,selectedBlocks))reader.read(p,setting.expressions===true);
 const frames=reader.frame();
 stageMemo.set(cacheKey,frames);if(stageMemo.size>4)stageMemo.delete(stageMemo.keys().next().value);
 return frames;
}
function sync() {
  const c=ctx(), avatar=c?.characters?.[c?.characterId]?.avatar??'';
  const scope=String(c?.chatId??'')+'\0'+avatar;
  if(scope!==lastScope){manual=null;signature='';generating=false;lastScope=scope; refreshChoices();}
  const setting=scopeFor(c);
  const valid=Boolean(setting)&&document.body.classList.contains('waifuMode');
  events.refresh();artwork.refresh();
  const draw=(beat,prefix=null)=>{
  events.place(true);
  const scene=generating||beat?.invalidPrefix?null:currentArtworkScene(c?.chat??[],getHeader,pickText,prefix);
  artwork.setScene(scene);artwork.place();
  const h=latestVisualHeader(c?.chat??[],getHeader,pickText,prefix);
  if(!setting?.backgrounds){backdrop([]);}
  else if(!generating&&!beat?.invalidPrefix){
    if(!compiledBackgrounds.has(setting.backgrounds))compiledBackgrounds.set(setting.backgrounds,compileSceneBackgrounds(setting.backgrounds));
    backdrop(artwork.background(sceneBackgroundCandidates(h?.place,compiledBackgrounds.get(setting.backgrounds))));
  }
  if(!generating)renderSceneDetails(c,setting);
  if(!setting||generating||beat?.invalidPrefix){root.hidden=true;return;}
  // Only the legacy opt-in cue mode keeps its prior branch. Wycliffe scopes disable it.
  if(setting.cueMode===true&&valid&&beat?.frames&&!manual){signature='';drawFrames(beat);root.hidden=!beat.frames.length;return;}
  const correction=artwork.stage();
  let frames=setting.auto||correction?acceptedStage(c,setting,scene,prefix,correction):[];
  if(manual&&!correction){const a=setting.cast.find(x=>x.name===manual);frames=a?[{name:a.name,slot:0,pose:'neutral',focus:true,muted:false,src:a.src}]:[];}
  const autoOutfits={},autoSetting=setting.sceneOutfits;
  // Outfit choice remains independent of stage presence. Select only labels with actual assets.
  for(const a of setting.cast){const src=sceneOutfit(autoSetting,h,a.name);if(src)autoOutfits[a.name]=src;}
  artwork.setFrames(frames,autoOutfits,Array.isArray(correction?.roster)?acceptedStage(c,setting,scene,prefix,null):frames);
  if(!valid){root.hidden=true;return;}
  const max=Array.isArray(correction?.roster)?Math.max(1,correction.roster.length):(manual?1:setting.max??2);
  const renderedFrames=frames.map(f=>{
    const a=setting.cast.find(x=>x.name===f.name),pose=correction?.expressions?.[f.name]??f.pose;
    const fallback={'suppressed-amusement':'amusement',teasing:'amusement',disapproval:'annoyance'}[pose];
    const normal=a?.poses?.[pose]??a?.poses?.[fallback]??a?.src??f.src;
    return {...f,pose,src:artwork.outfit(f.name,pose,sceneOutfit(autoSetting,h,f.name,pose)??normal)};
  });
  signature='';
  drawFrames({frames:renderedFrames,key:scope+'|'+(scene?.id??'undated'),max});
  root.hidden=!renderedFrames.length;
  };
  stage(c,scope,document.body.classList.contains('waifuMode'),generating,valid?setting?.cast??[]:[],setting?.max,setting?.expressions===true,setting?.cueMode===true,draw);
}
let refreshChoices=()=>{};
function panel(){
  const host=document.querySelector('#extensions_settings2');
  if(!host||document.getElementById(ID+'-settings'))return;
  const el=document.createElement('details');el.id=ID+'-settings';
  const summary=document.createElement('summary');summary.textContent='ST Lab: Visual Novel Stage';
  const status=document.createElement('div');status.setAttribute('aria-live','polite');
  const cfg=document.createElement('textarea');cfg.rows=8;cfg.style.width='100%';cfg.setAttribute('aria-label','Visual Novel Stage configuration');
  const rawAccount=()=>ctx()?.extensionSettings?.[ACCOUNT_KEY];
  const accountStamp=()=>JSON.stringify(rawAccount()??null);
  let baseStamp=accountStamp();
  // Display the saved raw stage configuration, not a reconstructed normalized
  // copy, so operator imports never erase unknown fields or untouched scopes.
  const savedDraft=()=>{try{return stageSettingsDraft(rawAccount()??config);}catch{return stageSettingsDraft(config);}};
  cfg.value=JSON.stringify(savedDraft(),null,2);
  const draftFromRaw=raw=>{
    const parsed=validate(raw);
    if(!Array.isArray(raw)&&!Array.isArray(raw?.scopes)&&parsed.scopes.length===1)return upsert(savedDraft(),raw);
    return stageSettingsDraft(raw);
  };
  cfg.title='Paste a list of exact scopes, or paste one scope to add or replace only that chat and narrator.';
  const chooser=document.createElement('select');chooser.setAttribute('aria-label','Preview sprite for current chat');
  const choices=refreshChoices=()=>chooser.replaceChildren(new Option('Follow stage setting',''),...(scopeFor(ctx())?.cast??[]).map(x=>new Option(x.name,x.name)));
  choices();chooser.onchange=()=>{manual=chooser.value||null;signature='';sync();};
  const save=document.createElement('button');save.type='button';save.textContent='Save stage to account';
  save.onclick=()=>{try{
    if(accountStamp()!==baseStamp)throw Error('Stage account settings changed after this draft opened. Reload before saving.');
    const raw=JSON.parse(cfg.value),next=draftFromRaw(raw),parsed=validate(next);
    accountSave(next);baseStamp=accountStamp();cfg.value=JSON.stringify(next,null,2);
    config=parsed;manual=null;signature='';choices();sync();status.textContent='Account save requested. Refresh other devices to load it. Chat, narrator, lore and Events ledger were not changed.';
  }catch(e){status.textContent=e.message;}};
  const reset=document.createElement('button');reset.type='button';reset.textContent='Clear stage settings';
  reset.onclick=()=>{try{accountSave({scopes:[]});baseStamp=accountStamp();config={scopes:[]};manual=null;cfg.value=JSON.stringify(config,null,2);choices();sync();status.textContent='Account clear requested.';}catch(e){status.textContent=e.message;}};
  const current=document.createElement('button');current.type='button';current.textContent='Add current chat scope';
  current.onclick=()=>{try{
    const c=ctx(),avatar=c?.characters?.[c?.characterId]?.avatar;
    if(typeof c?.chatId!=='string'||!c.chatId||!avatar)throw Error('Open a solo narrator chat first.');
    const raw=JSON.parse(cfg.value);
    const drafted=draftFromRaw(raw);
    const existing=drafted.scopes.find(s=>sameScope(s,c.chatId,avatar));
    cfg.value=JSON.stringify(existing?drafted:upsert(drafted,{chat:c.chatId,narratorAvatar:avatar,auto:true,max:1,cast:[]}),null,2);
    status.textContent=existing?'Current scope already exists. Edit its cast and save.':'Current scope appended. Add its cast and save; existing scopes are unchanged.';
  }catch(e){status.textContent=e.message;}};

  const exportConfig=document.createElement('button');exportConfig.type='button';exportConfig.textContent='Export saved stage config';
  exportConfig.title='Downloads only this private stage extension configuration (not whole-account settings or credentials).';
  exportConfig.onclick=()=>{try{
    const raw=rawAccount();
    if(raw===undefined||raw===null)throw Error('No saved server account stage configuration is currently loaded.');
    // Export the raw loaded snapshot exactly rather than the normalized draft.
    const blob=new Blob([JSON.stringify(raw,null,2)+'\n'],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='ST Lab - Private Stage Config.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    status.textContent='Private stage configuration exported. Draft and account unchanged.';
  }catch(e){status.textContent=e.message;}};
  const academicFile=document.createElement('input');academicFile.type='file';academicFile.accept='.json,application/json';academicFile.hidden=true;academicFile.setAttribute('aria-label','Academic template JSON file');
  const importTemplate=document.createElement('button');importTemplate.type='button';importTemplate.textContent='Import Academic Template';
  importTemplate.title='Load a verified private template into the current unsaved stage draft. It will not save or enable any scope automatically.';
  importTemplate.onclick=()=>academicFile.click();
  academicFile.onchange=async()=>{const file=academicFile.files?.[0];try{
    if(!file)return;if(file.size>524288)throw Error('Academic template file must be at most 512 KB.');
    const incoming=JSON.parse(await file.text());
    if(accountStamp()!==baseStamp)throw Error('Stage account settings changed after this draft opened. Reload before importing.');
    const draft=importAcademicTemplateDraft(JSON.parse(cfg.value),incoming);validate(draft);
    cfg.value=JSON.stringify(draft,null,2);
    status.textContent='Verified academic template loaded into unsaved draft. Toggle the intended exact scope(s), then Save stage to account. Nothing saved yet.';
  }catch(e){status.textContent=e.message;}finally{academicFile.value='';}};
  const toggleAcademic=document.createElement('button');toggleAcademic.type='button';toggleAcademic.textContent='Toggle timetable for current scope (draft)';
  toggleAcademic.title='Enable or disable Timetable only for the currently open exact chat + narrator. Save stage to account to apply.';
  toggleAcademic.onclick=()=>{try{
    const c=ctx(),avatar=c?.characters?.[c?.characterId]?.avatar;
    if(c?.groupId)throw Error('Open the intended solo playthrough.');
    if(accountStamp()!==baseStamp)throw Error('Stage account settings changed after this draft opened. Reload before toggling.');
    const {draft,enabled}=toggleAcademicScopeDraft(JSON.parse(cfg.value),{chat:c?.chatId,avatar});validate(draft);
    cfg.value=JSON.stringify(draft,null,2);
    status.textContent='Timetable '+(enabled?'enabled':'disabled')+' for this exact scope in the unsaved draft. All other scopes preserved. Save stage to account to apply.';
  }catch(e){status.textContent=e.message;}};
  el.append(summary,cfg,current,exportConfig,importTemplate,academicFile,toggleAcademic,save,reset,chooser,status);el.style.padding='0.5em';host.append(el);
}
// The stage is outside body to coexist with the host theme. Fit it to the
// actual visible foreground panel rather than letting its z-index cover text.
function stageHeight(stageTop, viewportBottom, foregroundTops){
  return Math.max(0, Math.floor(Math.min(viewportBottom, ...foregroundTops)-stageTop-8));
}
function watchStageLayout(){
  const beat=document.getElementById('st-lab-vn-beat');
  const nodes=['#chat','#sheld','#form_sheld','#send_form','#send_textarea','#top-bar','#top-settings-holder']
    .map(sel=>document.querySelector(sel)).filter(Boolean);
  const [chat,form]=['#chat','#send_form'].map(sel=>document.querySelector(sel));
  let queued=false, last;
  function fit(){
    if(queued)return;
    queued=true;
    requestAnimationFrame(()=>{
      queued=false;
      if(root.hidden||!root.getClientRects().length)return;
      const top=root.getBoundingClientRect().top;
      const vv=window.visualViewport;
      const bottom=vv?vv.offsetTop+vv.height:window.innerHeight;
      const stepping=document.documentElement.classList.contains('st-lab-vn-stepping');
      const panels=(stepping?[beat]:[chat,form]).flatMap(el=>{
        if(!el||getComputedStyle(el).visibility==='hidden'||!el.getClientRects().length)return [];
        const bounds=el.getBoundingClientRect();
        return bounds.height>0&&bounds.bottom>0&&bounds.top<bottom?[bounds.top]:[];
      });
      const px=stageHeight(top,bottom,panels);
      if(px!==last){root.style.setProperty('--st-lab-stage-room',px+'px');last=px;}
    });
  }
  const ro=new ResizeObserver(fit);
  for(const el of [...nodes,beat].filter(Boolean))ro.observe(el);
  const mo=new MutationObserver(fit);
  mo.observe(root,{attributes:true,attributeFilter:['hidden']});
  mo.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  mo.observe(document.body,{attributes:true,attributeFilter:['class']});
  window.addEventListener('resize',fit,{passive:true});
  window.visualViewport?.addEventListener('resize',fit,{passive:true});
  window.visualViewport?.addEventListener('scroll',fit,{passive:true});
  fit();
}
function boot(){
  if(installed)return;
  const c=ctx();
  if(!c?.eventSource||!c?.eventTypes)return;
  installed=true;config=loadConfig();document.documentElement.append(root);
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./event-ui.css',import.meta.url).href;document.head.append(css);
  stage=paragraphStage();watchStageLayout();
  backdrop=sceneBackdrop();
  const l=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;sync();});}};
  artwork=mountArtwork({ctx,getScope:scopeFor,onChange:l});
  const artworkCss=document.createElement('link');artworkCss.rel='stylesheet';artworkCss.href=new URL('./artwork-controls.css',import.meta.url).href;document.head.append(artworkCss);
  const directorCss=document.createElement('link');directorCss.rel='stylesheet';directorCss.href=new URL('./artwork-controls-038.css',import.meta.url).href;document.head.append(directorCss);
  const calendarOpts={ctx,displayScene,inferWeather,sceneRows,isBusy:()=>generating,onCalendarChange:l};
  const getServerScope=c=>{const s=scopeFor(c);return s?.serverStoryState?{...s,academicTimetable:s.academicTimetableEnabled===true?config.academicTimetable:null}:null;};
  const getBrowserScope=c=>{const s=scopeFor(c);return s&&!s.serverStoryState?s:null;};
  const serverEvents=makeServerEvents({...calendarOpts,getScope:getServerScope,threadAnalysis:makeSubscriptionAnalysis(ctx,()=>getServerScope(ctx())?.threadAnalysisProfile)});
  const browserEvents=makeBrowserEvents({...calendarOpts,getScope:getBrowserScope});
  const calendar=c=>getServerScope(c??ctx())?serverEvents:browserEvents;
  events={
   refresh(){serverEvents.refresh();browserEvents.refresh();},
   place(force){serverEvents.place(force);browserEvents.place(force);},
   banner(){return calendar().banner();},
   prompt(c,type){return calendar(c).prompt(c,type);},
   clear(c){serverEvents.clear(c);browserEvents.clear(c);},
   filterLore(sources){return calendar().filterLore(sources);},
  };
  void import('/scripts/extensions/regex/engine.js').then(nativeRegex=>bindSpriteCues({
    getContext:ctx,getScope:scopeFor,nativeRegex,getActorPoses:s=>createStageReader(s.cast,s.max).cueActors,
  })).catch(()=>{ /* Native guard unavailable: leave the existing stage unchanged. */ });
  if(c.eventTypes.GENERATION_STARTED)c.eventSource.on(c.eventTypes.GENERATION_STARTED,async (type,_options,dryRun)=>{
    setSceneContext(ctx(),type);if(!dryRun){generating=true;l();}await events.prompt(ctx(),type);
  });
  if(c.eventTypes.CHAT_CHANGED)c.eventSource.on(c.eventTypes.CHAT_CHANGED,()=>{const now=ctx();events.clear(now);now?.setExtensionPrompt?.(weatherPromptKey,'',1,1,false,0);now?.setExtensionPrompt?.(calendarPromptKey,'',1,1,false,0);});
  if(c.eventTypes.WORLDINFO_ENTRIES_LOADED)c.eventSource.on(c.eventTypes.WORLDINFO_ENTRIES_LOADED,events.filterLore);
  if(c.eventTypes.GENERATION_ENDED)c.eventSource.on(c.eventTypes.GENERATION_ENDED,()=>{generating=false;l();});
  if(c.eventTypes.GENERATION_STOPPED)c.eventSource.on(c.eventTypes.GENERATION_STOPPED,()=>{generating=false;l();});
  const toolbar=document.querySelector('#send_form');if(toolbar)new MutationObserver(l).observe(toolbar,{childList:true,subtree:true});
  const chat=document.querySelector('#chat');
  if(chat)new MutationObserver(l).observe(chat,{childList:true,subtree:true,characterData:true});
  for(const key of ['CHAT_CHANGED','MESSAGE_RECEIVED','MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','USER_MESSAGE_RENDERED','CHARACTER_MESSAGE_RENDERED','GENERATION_ENDED']){
    if(c.eventTypes[key])c.eventSource.on(c.eventTypes[key],l);
  }
  new MutationObserver(l).observe(document.body,{attributes:true,attributeFilter:['class']});
  panel();sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

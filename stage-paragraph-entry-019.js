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
 ['suppressed-amusement', /^(?:(?:bites|biting) back (?:a|her|his) (?:smile|laugh|grin|chuckle)|(?:stifles|suppresses|swallows|hides) (?:a|her|his) (?:smile|laugh|grin|chuckle)|(?:tries|struggles) not to (?:smile|laugh|grin)|(?:presses|purses) (?:her|his|their) lips together (?:to keep from|to stop herself from|to stop himself from) (?:smiling|laughing)|(?:smothers|muffles) (?:a|her|his) (?:laugh|chuckle)|(?:her |his |their )?(?:mouth|lips) twitch(?:es)? (?:with|in) amusement)\b/iu],
 ['embarrassment', /^(?:blush(?:es|ing)?|flushes (?:pink|red|with embarrassment)|turns (?:pink|red)(?: at the ears| with embarrassment)|(?:her |his |their )?cheeks (?:flush| redden)|looks away,? (?:blushing|flushed)|(?:her |his |their )?(?:ears|face) (?:go|goes|turn|turns) (?:pink|red))\b/iu],
 ['teasing', /^(?:grins (?:teasingly|mischievously|wickedly)|smiles (?:teasingly|mischievously)|arches (?:a|an|one|her|his) eyebrow (?:teasingly|mischievously)|winks|smirks)\b/iu],
 ['disapproval', /^(?:(?:crosses|folds) (?:her|his|their) arms|gives (?:you |him |her )?(?:an? |a look of )?(?:pointed |flat )?disapprov(?:al|ing look))\b/iu],
 ['annoyance', /^(?:rolls (?:her|his|their) eyes|scowls|glares|narrows (?:her|his|their) eyes)\b/iu],
 ['nervousness',/^(?:fidgets|wrings (?:her|his|their) hands|twists (?:her|his|their) hands|takes (?:a|an) unsteady breath)\b/iu],
 ['surprise',/^(?:startles|jolts|gasp(?:s)?|(?:her |his |their )?eyes widen|jerks back in surprise)\b/iu],
 ['confusion',/^(?:cocks (?:her|his|their) head|knits (?:her|his|their) brows|furrows (?:her|his|their) (?:brow|brows)|blinks in confusion)\b/iu],
 ['amusement',/^(?:chuckles|snorts (?:in|with) amusement|laughs|grins|smiles (?:in|with) amusement)\b/iu],
 ['joy',/^(?:beams|brightens|breaks into (?:a|an) (?:bright|wide|radiant) smile|smiles warmly)\b/iu],
 ['sadness',/^(?:sobs|weeps|wipes (?:away )?(?:a|her|his|their) tears?|(?:her |his |their )?eyes fill with tears)\b/iu],
 ['neutral',/^(?:relaxes (?:her|his|their) face|returns to (?:a|an) neutral expression|lets (?:her|his|their) expression settle)\b/iu],
];
const visiblyThere=/^(?:sits|settles|stands|leans|looks|turns|sets|places|takes|taps|steps (?:inside|into|closer|forward)|enters|arrives|joins|approaches|walks (?:in|into|over)|returns|comes (?:in|into|over)|moves (?:beside|closer)|faces|holds|shakes|nods|glances|raises|lowers|lifts|gestures|reaches|pulls|pushes|opens|closes|rests)\b/iu;
const clearlyLeaves=/^(?:exits|leaves)(?:\s*[.!?]?(?:$)|\s+(?:the (?:room|hall|hallway|grand hall|archives|covered walk|cloisters|courtyard|chamber|library|scene|table|classroom|corridor)|through the (?:door|archway))\b)|^(?:walks|steps|heads|slips|hurries|storms|stalks) out(?:\s*[.!?]?(?:$)|\s+(?:of the (?:room|hall|grand hall|archives|library|courtyard|chamber|classroom|corridor)|through the (?:door|archway))\b)|^disappears (?:through (?:the |a )?(?:door|archway)|around the corner)\b/iu;
const gloss=/\b(?:says|said|asks|asked|mentions|mentioned|imagin(?:es|ed)|recalls|recalled|remembers|remembered|heard that|hopes|wishes|thinks|thinks of|how|if|would|might|as though|as if|looks like|could see)(?:\s+that)?\s*$/iu;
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
function createStageReader(cast, max=2){
 const known = new Map();
 for(const actor of cast){
   known.set(norm(actor.name),actor.name);
   for(const a of actor.aliases??[]) known.set(norm(a),actor.name);
 }
 const byName = new Map(cast.map(x=>[x.name,x]));
 const alias = [...known.keys()].sort((a,b)=>b.length-a.length).map(n=>n.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')).join('|');
 const subject = alias&&new RegExp('(?<![\\p{L}\\p{N}])('+alias+')(?=[\\s’\'«]|$)(?:[’\']s\\s+|\\s+)', 'giu');
 let where=null, present=new Map(), spots=Array(max).fill(null), speaker=null;
 function clear(){present.clear();spots=Array(max).fill(null);speaker=null;}
 function enter(name){if(!name||present.has(name))return;present.set(name,'neutral');fill();}
 function fill(){for(const n of present.keys()){if(spots.includes(n))continue;const slot=spots.indexOf(null);if(slot===-1)break;spots[slot]=n;}}
 function leave(name){present.delete(name);spots=spots.map(n=>n===name?null:n);if(speaker===name)speaker=null;}
 function speak(name){enter(name);speaker=name;if(!spots.includes(name))spots[max-1]=name;}
 function assign(name,pose){if(pose)present.set(name,pose);}
 function read(passage){
  speaker=null;
  for(const line of posePlain(passage).split('\n')){
   if(!line.trim())continue;
   const h=line.match(/^\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s.*?\s\|\s(.+)$/iu);
   if(h){const place=norm(h[1]).replace(/[.\s]+$/u,'').replace(/\s*>\s*/g,' > ');if(where!==place){clear();where=place;}continue;}
   const cut=line.match(/^\s*(?:scene|location|cut to|meanwhile|elsewhere)\s*:\s*(.*?)$/iu);
   if(cut){clear();where=cut[1]?norm(cut[1]):null;continue;}
   const cue=line.match(metadata);
   if(cue){
     const names=cue[2].split(/[,;]/).map(x=>known.get(norm(x))).filter(Boolean);
     const kind=cue[1].toLowerCase();
     if(kind==='stage present'){for(const n of present.keys())if(!names.includes(n))leave(n);}
     if(kind==='stage exit')for(const n of names)leave(n);
     else for(const n of names)enter(n);
     fill();continue;
   }
   const clean=line.replace(/"[^"\n]*"|‘[^\n]*?’(?![\p{L}])|(?<=:\s{0,6})'[^\n]*?'(?![\p{L}])/gu,x=>' '.repeat(x.length));
   const dialogueMatch=line.match(dialogue);
   const lead=dialogueMatch&&known.get(norm(dialogueMatch[1]||dialogueMatch[2]||dialogueMatch[3]));
   if(lead&&!remoteBeat.test(clean))speak(lead);
   if(!subject)continue;
   const matches=[...clean.matchAll(subject)];
   for(let i=0;i<matches.length;i++){
     const m=matches[i], name=known.get(norm(m[1]));
     // Only named subjects in present action, not quoted/conditional/reported action.
     const sentence=clean.slice(0,m.index).split(/[.!?;]/).at(-1)??'';
     if(gloss.test(sentence)||/\b(?:if|whether|imagines?|remember(?:s|ed)?|recalled|said that|asked whether|as if|as though|according to)\b/iu.test(sentence)||remoteBeat.test(sentence))continue;
     const tail=clean.slice(m.index+m[0].length,matches[i+1]?.index??clean.length).trimStart();
     if(/^(?:currently\s+)?(?:does not|doesn't|did not|didn't|never|neither|had|used to|would|might|could|almost|seems to|appears to)\b/iu.test(tail)||remoteBeat.test(tail))continue;
     if(clearlyLeaves.test(tail.replace(/\s+and\s*$/iu,'').trim())){leave(name);continue;}
     const pose=visiblePoseRules.find(([,rule])=>rule.test(tail))?.[0];
     if(pose||visiblyThere.test(tail)){enter(name);assign(name,pose);}
   }
   fill();
  }
 }
 return {read, frame(){
   return spots.flatMap((name,slot)=>{
    if(!name)return [];
    const a=byName.get(name),pose=present.get(name);
    const fallback={'suppressed-amusement':'amusement',teasing:'amusement',disapproval:'annoyance'}[pose];
    return [{name,slot,focus:speaker===name,muted:Boolean(speaker&&speaker!==name),src:a.poses?.[pose]??a.poses?.[fallback]??a.src}];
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
  return (c,scope,valid,generating,cast,max,poses,onStep)=>{
    rerender=()=>{
      if(pane.hidden)return onStep(null);
      const shown=blocks.map(x=>x.textContent??'');
      if(!poses)return onStep(beatCast(shown,cursor,cast,max));
      const row=c.chat.at(-1), prior=c.chat.slice(0,-1).filter(x=>!x.is_user&&!x.is_system);
      const prefix=stageSlice(selectedBlocks(row),shown,cursor);
      // A swipe can reach context before the DOM rerenders. Hide rather than reading the old DOM.
      if(!prefix)return onStep({frames:[],key:revision,max});
      const reader=createStageReader(cast,max);
      for(const r of prior)for(const b of selectedBlocks(r))reader.read(b.text);
      for(const b of prefix)reader.read(b);
      onStep({frames:reader.frame(),key:revision,max});
    };
    if(!valid||generating){blocks=[];paint();return;}
    const row=c.chat?.at(-1);
    if(!row||row.is_user||row.is_system){key=null;blocks=[];paint();return;}
    const id=c.chat.length-1;
    const actual=document.querySelector('#chat > .mes.last_mes .mes_text');
    if(!actual||actual.closest('.mes')?.getAttribute('mesid')!==String(id)){blocks=[];paint();return;}
    const text=selectedText(row);
    const stamp=JSON.stringify([scope,id,row.swipe_id??null,text,poses?c.chat.slice(0,-1).filter(x=>!x.is_user&&!x.is_system).map(x=>[x.swipe_id??null,selectedText(x)]):null]);
    if(stamp!==key||row!==lastRow){key=stamp;lastRow=row;cursor=0;done=false;revision++;}
    blocks=stepsOf(actual);paint();
  };
}

// Read-only feasibility fixture. No host extension or settings writes.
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
const facts=[
 [/^\s*(?:Outside,?\s+)?(?:the rain (?:stops|eases to a stop|has stopped)|the sky clears|the clouds break and the rain stops)\b/i,'Clear'],
 [/^\s*(?:Outside,?\s+)?(?:rain (?:pours|hammers|lashes)|the rain (?:pours|hammers|lashes|comes down in a sheet)|a downpour (?:starts|batter[s]?|falls))\b/i,'Heavy rain'],
 [/^\s*(?:Outside,?\s+)?(?:steady rain (?:falls|sweeps)|rain (?:falls|starts|begins|spatters|taps)|it is raining|it’s raining)\b/i,'Rain'],
 [/^\s*(?:Outside,?\s+)?(?:light rain (?:falls|begins)|(?:a light )?drizzle (?:falls|starts|begins|drifts))\b/i,'Light rain'],
 [/^\s*(?:Outside,?\s+)?(?:snow (?:falls|starts|begins)|snowflakes (?:fall|drift))\b/i,'Snow'],
 [/^\s*(?:Outside,?\s+)?(?:fog (?:rolls|lies|hangs|thickens)|a thick fog (?:rolls|blankets))\b/i,'Fog'],
];
function inferWeather(rows,{seed='Wycliffe-weather-v1',limit=rows.length}={}){
 let current, anchored, conflicted=false;
 for(const row of rows.slice(0,limit)){
  if(!row||row.is_user||row.is_system)continue;
  let fence=false;
  for(const l of pickText(row).split(/\r?\n/)){
   if(/^\s*(?:```|~~~)/.test(l)){fence=!fence;continue;}
   if(fence)continue;
   const h=getHeader(l);
   if(h){
    if(current&&h.t<current.t){conflicted=true;break;}
    conflicted=false;current=h;continue;
   }
   if(!current||conflicted)continue;
   // Only selected, explicit, present local weather. Quoted speech, forecasts, and remote scenes do not qualify.
   if(/\b(?:later today|tomorrow|afar|in the distance|as if|might|could|apparently|forecast|yesterday|remember)\b/i.test(l))continue;
   const fact=facts.find(([pattern])=>pattern.test(l));
   if(fact)anchored={...current,value:fact[1]};
  }
 }
 if(!current||conflicted)return null;
 const override=anchored?.region===current.region&&current.t>=anchored.t&&current.t-anchored.t<4*hour;
 return {clock:current,weather:override?anchored.value:generated(current,seed),source:override?'observed':'seasonal'};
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
      const supported=new Set(visiblePoseRules.map(r=>r[0]));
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
  if(x.weather===true)out.weather=true;
  return out;
}
function sameScope(x,chat,avatar){return x.chat===chat&&x.narratorAvatar===avatar;}
function validate(x){
  if(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===0)return {scopes:[]};
  const list=Array.isArray(x)?x:Array.isArray(x?.scopes)?x.scopes:[x];
  const scopes=list.map(validateScope);
  if(scopes.some((x,i)=>scopes.slice(0,i).some(y=>sameScope(y,x.chat,x.narratorAvatar))))throw Error('Duplicate exact chat and narrator scope.');
  return {scopes};
}
function scopeFor(c, saved=config){
  const avatar=c?.characters?.[c?.characterId]?.avatar??'';
  return saved.scopes.find(s=>sameScope(s,c?.chatId,avatar));
}
function upsert(saved,e){
  const scopes=saved.scopes.slice(), i=scopes.findIndex(x=>sameScope(x,e.chat,e.narratorAvatar));
  if(i<0)scopes.push(e);else scopes[i]=e;
  return {scopes};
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
// Display-only weather badge plus one scoped, transient system note.
const weatherPromptKey='st-lab-weather-current';
const weatherAttr='data-st-lab-weather';
let weatherTargets=new Set();
function weatherRows(c,type){
  const rows=c.chat??[];
  return ['swipe','regenerate'].includes(type)&&rows.at(-1)&&!rows.at(-1).is_user&&!rows.at(-1).is_system
    ? rows.slice(0,-1) : rows;
}
function setCurrentWeather(c,type){
  if(typeof c?.setExtensionPrompt!=='function')return;
  const scope=scopeFor(c);
  const allowed=scope?.weather===true&&[undefined,'normal','swipe','regenerate','continue'].includes(type)&&!c.groupId;
  const note=allowed?contextEntry(inferWeather(weatherRows(c,type))):'';
  // In-chat, depth 1, system. Do not trigger World Info matches.
  c.setExtensionPrompt(weatherPromptKey,note,1,1,false,0);
}
function renderCurrentWeather(c,setting){
  const fresh=new Set();
  if(setting?.weather===true){
    const rows=c?.chat??[], result=inferWeather(rows);
    if(result){
      // Do not inject DOM text into .mes_text: that is also read by the existing passage renderer.
      const shown=document.querySelectorAll('#st-lab-vn-beat .vn-beat-copy :is(p,h1,h2,h3,h4)');
      const latest=[...document.querySelectorAll('#chat > .mes')].findLast(x=>{const i=Number(x.getAttribute('mesid'));return rows[i]&&!rows[i].is_user&&!rows[i].is_system;});
      const candidates=[...new Set([...shown,...(latest?.querySelectorAll('.mes_text :is(p,h1,h2,h3,h4)')??[])])];
      for(const el of candidates){
        const h=getHeader(el.textContent?.trim()??'');
        if(h?.t!==result.clock.t||h?.place!==result.clock.place)continue;
        fresh.add(el);
        if(el.getAttribute(weatherAttr)!==result.weather)el.setAttribute(weatherAttr,result.weather);
      }
    }
  }
  for(const el of weatherTargets)if(!fresh.has(el))el.removeAttribute(weatherAttr);
  weatherTargets=fresh;
}

let stage, generating=false, scheduled=false;
function sync() {
  const c=ctx(), avatar=c?.characters?.[c?.characterId]?.avatar??'';
  const scope=String(c?.chatId??'')+'\0'+avatar;
  if(scope!==lastScope){manual=null;signature='';generating=false;lastScope=scope; refreshChoices();}
  const setting=scopeFor(c);
  const valid=Boolean(setting)&&document.body.classList.contains('waifuMode');
  const draw=beat=>{
  renderCurrentWeather(c,setting);
  const v=valid?(beat && !manual && setting?.auto ? beat : generating ? null : liveStage()):null;
  function liveStage(){return(manual?{active:manual,cast:[manual]}:setting?.auto?visualState(c.chat??[],setting?.cast??[],setting?.max):null);}
  if(v?.frames){
    signature='';drawFrames(v);
    root.hidden=!v.frames.length;
    return;
  }
  const next=JSON.stringify(v);
  if(next!==signature){
    signature=next;resetFrames();
    for(const name of v?.cast??[]){
      const sprite=setting?.cast.find(x=>x.name===name);
      if(!sprite)continue;
      const im=document.createElement('img');im.alt='';im.src=sprite.src;
      im.className=name===v.active?'active':'secondary';
      im.addEventListener('error',()=>{im.remove();if(!root.childElementCount)root.hidden=true;},{once:true});
      root.append(im);
    }
  }
  root.hidden=!valid||!root.childElementCount;
  };
  stage(c,scope,document.body.classList.contains('waifuMode'),generating,valid?setting?.cast??[]:[],setting?.max,setting?.expressions===true,draw);
}
let refreshChoices=()=>{};
function panel(){
  const host=document.querySelector('#extensions_settings2');
  if(!host||document.getElementById(ID+'-settings'))return;
  const el=document.createElement('details');el.id=ID+'-settings';
  const summary=document.createElement('summary');summary.textContent='ST Lab: Visual Novel Stage';
  const status=document.createElement('div');status.setAttribute('aria-live','polite');
  const cfg=document.createElement('textarea');cfg.rows=8;cfg.style.width='100%';cfg.setAttribute('aria-label','Visual Novel Stage configuration');
  cfg.value=JSON.stringify(config,null,2);
  cfg.title='Paste a list of exact scopes, or paste one scope to add or replace only that chat and narrator.';
  const chooser=document.createElement('select');chooser.setAttribute('aria-label','Preview sprite for current chat');
  const choices=refreshChoices=()=>chooser.replaceChildren(new Option('Follow stage setting',''),...(scopeFor(ctx())?.cast??[]).map(x=>new Option(x.name,x.name)));
  choices();chooser.onchange=()=>{manual=chooser.value||null;signature='';sync();};
  const save=document.createElement('button');save.type='button';save.textContent='Save stage to account';
  save.onclick=()=>{try{
    const raw=JSON.parse(cfg.value);
    const parsed=validate(raw);
    const next=!Array.isArray(raw)&&!Array.isArray(raw?.scopes)&&parsed.scopes.length===1?upsert(config,parsed.scopes[0]):parsed;
    accountSave(next);cfg.value=JSON.stringify(next,null,2);
    config=next;manual=null;signature='';choices();sync();status.textContent='Account save requested. Refresh other devices to load it. Chat and narrator were not changed.';
  }catch(e){status.textContent=e.message;}};
  const reset=document.createElement('button');reset.type='button';reset.textContent='Clear stage settings';
  reset.onclick=()=>{try{accountSave({scopes:[]});config={scopes:[]};manual=null;cfg.value=JSON.stringify(config,null,2);choices();sync();status.textContent='Account clear requested.';}catch(e){status.textContent=e.message;}};
  const current=document.createElement('button');current.type='button';current.textContent='Add current chat scope';
  current.onclick=()=>{try{
    const c=ctx(),avatar=c?.characters?.[c?.characterId]?.avatar;
    if(typeof c?.chatId!=='string'||!c.chatId||!avatar)throw Error('Open a solo narrator chat first.');
    const raw=JSON.parse(cfg.value);
    const parsed=validate(raw);
    const drafted=!Array.isArray(raw)&&!Array.isArray(raw?.scopes)&&parsed.scopes.length===1?upsert(config,parsed.scopes[0]):parsed;
    const existing=drafted.scopes.find(s=>sameScope(s,c.chatId,avatar));
    cfg.value=JSON.stringify(existing?drafted:upsert(drafted,{chat:c.chatId,narratorAvatar:avatar,auto:true,max:1,cast:[]}),null,2);
    status.textContent=existing?'Current scope already exists. Edit its cast and save.':'Current scope appended. Add its cast and save; existing scopes are unchanged.';
  }catch(e){status.textContent=e.message;}};

  el.append(summary,cfg,current,save,reset,chooser,status);el.style.padding='0.5em';host.append(el);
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
  stage=paragraphStage();watchStageLayout();
  const l=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;sync();});}};
  if(c.eventTypes.GENERATION_STARTED)c.eventSource.on(c.eventTypes.GENERATION_STARTED,(type,_options,dryRun)=>{setCurrentWeather(ctx(),type);if(!dryRun){generating=true;l();}});
  if(c.eventTypes.CHAT_CHANGED)c.eventSource.on(c.eventTypes.CHAT_CHANGED,()=>{const now=ctx();now?.setExtensionPrompt?.(weatherPromptKey,'',1,1,false,0);});
  if(c.eventTypes.GENERATION_ENDED)c.eventSource.on(c.eventTypes.GENERATION_ENDED,()=>{generating=false;l();});
  if(c.eventTypes.GENERATION_STOPPED)c.eventSource.on(c.eventTypes.GENERATION_STOPPED,()=>{generating=false;l();});
  const chat=document.querySelector('#chat');
  if(chat)new MutationObserver(l).observe(chat,{childList:true,subtree:true,characterData:true});
  for(const key of ['CHAT_CHANGED','MESSAGE_RECEIVED','MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','USER_MESSAGE_RENDERED','CHARACTER_MESSAGE_RENDERED','GENERATION_ENDED']){
    if(c.eventTypes[key])c.eventSource.on(c.eventTypes[key],l);
  }
  new MutationObserver(l).observe(document.body,{attributes:true,attributeFilter:['class']});
  panel();sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

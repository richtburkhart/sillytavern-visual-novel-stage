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
  let key=null, cursor=0, done=false, blocks=[], lastRow, rendered=null;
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
  return (c,scope,valid,generating,cast,max,onStep)=>{
    rerender=()=>onStep(pane.hidden?null:beatCast(blocks.slice(0,cursor+2).map(x=>x.textContent??''),cursor,cast,max));
    if(!valid||generating){blocks=[];paint();return;}
    const row=c.chat?.at(-1);
    if(!row||row.is_user||row.is_system){key=null;blocks=[];paint();return;}
    const id=c.chat.length-1;
    const actual=document.querySelector('#chat > .mes.last_mes .mes_text');
    if(!actual||actual.closest('.mes')?.getAttribute('mesid')!==String(id)){blocks=[];paint();return;}
    const text=selectedText(row);
    const stamp=JSON.stringify([scope,id,row.swipe_id??null,text]);
    if(stamp!==key||row!==lastRow){key=stamp;lastRow=row;cursor=0;done=false;}
    blocks=stepsOf(actual);paint();
  };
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
    seen.add(key);return {name,src:c.src};
  });
  return {chat:x.chat,narratorAvatar:x.narratorAvatar,auto:x.auto===true,max:x.max===2?2:1,cast};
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
let stage, generating=false, scheduled=false;
function sync() {
  const c=ctx(), avatar=c?.characters?.[c?.characterId]?.avatar??'';
  const scope=String(c?.chatId??'')+'\0'+avatar;
  if(scope!==lastScope){manual=null;signature='';generating=false;lastScope=scope; refreshChoices();}
  const setting=scopeFor(c);
  const valid=Boolean(setting)&&document.body.classList.contains('waifuMode');
  const draw=beat=>{
  const v=valid?(beat && !manual && setting?.auto ? beat : generating ? null : liveStage()):null;
  function liveStage(){return(manual?{active:manual,cast:[manual]}:setting?.auto?visualState(c.chat??[],setting?.cast??[],setting?.max):null);}
  const next=JSON.stringify(v);
  if(next!==signature){
    signature=next;root.replaceChildren();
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
  stage(c,scope,document.body.classList.contains('waifuMode'),generating,valid?setting?.cast??[]:[],setting?.max,draw);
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
  if(c.eventTypes.GENERATION_STARTED)c.eventSource.on(c.eventTypes.GENERATION_STARTED,(_type,_options,dryRun)=>{if(!dryRun){generating=true;l();}});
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

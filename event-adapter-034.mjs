import {activeProposals,makeManualDiscovery,validateProposals,applyReview} from './discovery.mjs';
import {getRequestHeaders} from '/script.js';
import {makeLorebookState,nativeWorldInfoRequest} from './lorebook-state-034.mjs';
import {mountThreads,validateThread,appendThread,threadPrompt,openThreadRows} from './threads-panel-034.mjs';
import {getCurrentUserHandle,accountsEnabled,currentUser} from '/scripts/user.js';
import {stampTimeline,makeAnchor,deriveEvents,eventsForClock,addEventVersion,sanitizeVersion} from './event-core-023.mjs';
import {academyEvents,academyState,removeObsoleteLoreTiming} from './academy-events-023.mjs';
import {mountEventsUI} from './event-ui-025.mjs';
import {eventsTransaction as localEvents,mergeExport} from './event-storage.mjs';
const promptKey='st-lab-playthrough-event-cues';
const sizeLimit=1500000;
const legacy=s=>!s.setting.academyCalendar?.profiles?.length;
const allowedRevisions=(s,list)=>legacy(s)?list.filter(r=>!r.id.startsWith('academy-')):list;
const note='Saved on SillyHost. Finish saving before editing on another device.';
const store=makeLorebookState({
 request:nativeWorldInfoRequest(getRequestHeaders),
 digest:async scope=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope))),x=>x.toString(16).padStart(2,'0')).join(''),
 uuid:()=>crypto.randomUUID(),
 validate:value=>{if(value.events.length>2500||value.threads.length>2500)throw Error('Too many revisions.'); value.events.forEach(sanitizeVersion);value.threads.forEach(validateThread);validateProposals(value);},
});
const clockFields=t=>Number.isFinite(t)?{date:new Date(t).toISOString().slice(0,10),time:new Date(t).toISOString().slice(11,16)}:{date:null,time:null};
export function makeEvents({ctx,getScope,displayScene,inferWeather,sceneRows,isBusy=()=>false,onCalendarChange=()=>{},threadAnalysis=null}){
 let key=null,state=Object.freeze({enabled:false,events:[]}),ticket=0,ledger=[],loaded=false,storageIssue=false,lastChat=null,lastClock=null;
 let version=null, proposalCache=null, pending=false, known=true,promptSnapshot=null,promptTicket=0;
 const mobileDock=window.matchMedia('(max-width: 700px), (pointer: coarse) and (max-width: 1000px)');
 let broadcast;try{if(typeof BroadcastChannel!=='undefined')broadcast=new BroadcastChannel('st-lab-events-updates-v1');}catch{}
 function scope(c=ctx()){
  const setting=getScope(c);
  if(!setting?.calendar?.length||c?.groupId||!c?.chatId||(accountsEnabled&&!currentUser))return null;
  const ch=c.characters?.[c.characterId];
  if(!ch?.avatar)return null;
  return {key:JSON.stringify([getCurrentUserHandle(),c.chatId,ch.avatar]),c,setting,ch};
 }
 function timeline(s, rows=s.c.chat??[]){return stampTimeline(rows,{narratorName:s.ch.name});}
 function view(s){
  if(!s)return {enabled:false,events:[]};
  const clock=displayScene(s.c.chat??[])?.clock, t=timeline(s), pin=makeAnchor(t);
  const academy=academyState(s.setting.calendar,allowedRevisions(s,deriveEvents(ledger,t)),clock,s.setting.academyCalendar);
  const result=eventsForClock(academy.eventRows,clock), du=new Set(result.due.map(r=>r.id));
  const row=(r,pastDue)=>({id:r.id,...r.event,academy:r.id.startsWith('academy-'),defaultAcademy:r.defaultAcademy,readOnly:legacy(s)&&r.id.startsWith('academy-'),
   reminderHours:r.event.leadHours,revisionToken:r.revision,
   needsReview:r.needsReview,pastDue,dueSoon:du.has(r.id),
   reviewReason:r.needsReview?'The source reply is no longer on this timeline. Nothing from this edit is sent to the Narrator.':r.rewound?'A later edit belongs to a different version of the story. This is the last surviving version.':''});
  return {enabled:true,scopeKey:s.key,revisionKey:JSON.stringify(pin),editorVersion:version,...clockFields(clock?.t),canSave:loaded&&!storageIssue&&!!pin&&!pending&&!isBusy(),
   notice:storageIssue?'Events storage could not be read. No playthrough edits are sent to the Narrator.':!loaded?'Loading saved events…':note,
   banner:loaded&&!storageIssue?academy.banner:'',
   events:[...result.upcoming.map(r=>row(r,false)),...result.past.map(r=>row(r,true)),...result.review.map(r=>row(r,false))],
   dueCount:result.badge};
 }
 async function load(s){
  if(!s)return;
  const n=++ticket;
  try{const value=await store.read(s.key);if(n!==ticket||scope()?.key!==s.key)return;ledger=value.events;version=value.version;storageIssue=false;proposalCache=value;}
  catch{if(n!==ticket||scope()?.key!==s.key)return;ledger=[];version=null;proposalCache=null;storageIssue=true;}
  loaded=true;refresh(true);
 }
 function refresh(force=false){
  const s=scope(), newKey=s?.key??null, newChat=s?.c.chat, scene=s?displayScene(newChat??[]):null;
  if(newKey!==key){key=newKey;ledger=[];version=null;proposalCache=null;loaded=false;storageIssue=false;ticket++;if(s)void load(s);force=true;}
  // A new selected revision may retain both timestamp and location. The display
  // replay cache gives a new object when the selected narrator rows change.
  if(force||lastChat!==newChat||lastClock!==scene||!known){const old=state.banner;state=view(s);lastChat=newChat;lastClock=scene;known=true;if(state.banner!==old)onCalendarChange();}
  place(false);ui.render();threads.setCount(s&&proposalCache?activeProposals(proposalCache,timeline(s)).length:0);
 }
 function place(check){
  if(!scope()){ui.button.remove();threads.button.remove();return;}
  const pane=document.querySelector('#st-lab-vn-beat');
  const vn=pane&&!pane.hidden&&document.documentElement.classList.contains('st-lab-vn-stepping');
  const anchor=document.querySelector('#st-lab-lore')??document.querySelector('#st-lab-director-note');
  const dock=anchor?.parentElement;
  const useMobileDock=mobileDock.matches && dock?.matches('#qr--bar > .qr--buttons') && dock.querySelector(':scope > #st-lab-director-note') && dock.querySelector(':scope > #st-lab-lore');
  if(vn&&!useMobileDock){const nav=pane.querySelector('nav');if(nav&&ui.button.parentElement!==nav)nav.append(ui.button);}
  else {
   const qaDock=!dock&&scope()?.setting.threadAnalysisProfile?document.querySelector('#leftSendForm'):null;
   if(dock&&ui.button.previousElementSibling!==anchor)anchor.after(ui.button);
   else if(qaDock&&ui.button.parentElement!==qaDock)qaDock.append(ui.button);
   else if(check&&!dock&&!qaDock)ui.button.remove();
  }
  if(ui.button.isConnected&&threads.button.previousElementSibling!==ui.button)ui.button.after(threads.button);
 }
 function checkScope(id){const s=scope();if(s?.key!==id)throw Error('The playthrough changed. Open Events again.');return s;}
 async function mutate(record,{review=false,editorVersion}={}){
  const s=scope();if(!s||!state.canSave||isBusy())throw Error('Accept a dated story scene first.');
  const expected=state.revisionKey;
  pending=true;refresh(true);
  try{
   await store.save(s.key,editorVersion,before=>{
    const current=before.events;
    const check=checkScope(s.key), t=timeline(check), anchor=makeAnchor(t);
    if(record.id?.startsWith('academy-')&&legacy(check))throw Error('Academy schedule editing is not enabled for this playthrough.');
    if(!anchor||JSON.stringify(anchor)!==expected)throw Error('The selected timeline changed. Reopen the event to continue.');
    const priors=deriveEvents(current,t), defaults=academyEvents(check.setting.calendar,check.setting.academyCalendar);
    const saved=record.id?priors.find(r=>r.id===record.id):null;
    const defaultRow=record.id?defaults.find(r=>r.id===record.id):null;
    const prior=record.revisionToken===-1&&defaultRow&&(!saved||saved.needsReview)
      ?{revision:-1,needsReview:false}:saved;
    if(record.id&&(!prior||prior.revision!==record.revisionToken))throw Error('This event was edited in another tab. Reopen it first.');
    if(prior&&(review!==prior.needsReview))throw Error('This event’s timeline status changed. Reopen it first.');
    const next={...record,leadHours:record.reminderHours};
    // Academy edits are explicit scheduling decisions, not facts extracted
    // from the last assistant response. Keep them through late reply swipes
    // and rewinds; still require review if the actual opening changes.
    const opening=t.anchors.entries().next().value;
    const source=defaultRow&&opening?{n:opening[0],key:opening[1]}:anchor;
    return {...before,events:addEventVersion(current,{id:record.id??crypto.randomUUID(),event:next,anchor:source},t)};
   }).then(v=>{if(scope()?.key===s.key){ledger=v.events;version=v.version;}});
   broadcast?.postMessage(s.key);
  }finally{pending=false;refresh(true);}
 }
 async function onExport(){
  const s=scope();if(!s)throw Error('Open the playthrough before exporting.');
  const {events:revisions}=await store.read(s.key);checkScope(s.key);
  const blob=new Blob([JSON.stringify({type:'wycliffe-events',v:1,scope:s.key,revisions})],{type:'application/json'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url;a.download='Wycliffe - Events.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
 async function onImport(file){
  const s=scope();if(!s||!state.canSave||isBusy())throw Error('Open an accepted story scene first.');
  if(!file||file.size>sizeLimit)throw Error('Use an Events JSON backup under 1.5 MB.');
  let value;try{value=JSON.parse(await file.text());}catch{throw Error('That is not an Events backup.');}
  if(value?.type!=='wycliffe-events'||value.v!==1||value.scope!==s.key)throw Error('That backup belongs to a different playthrough or account.');
  const expected=state.revisionKey;
  const merged=await store.save(s.key,version,before=>{
   const checked=checkScope(s.key);if(JSON.stringify(makeAnchor(timeline(checked)))!==expected)throw Error('The story changed during import.');
   return {...before,events:mergeExport(before.events,value.revisions,{normalize:sanitizeVersion})};
  });
  if(scope()?.key===s.key){ledger=merged.events;version=merged.version;}
  broadcast?.postMessage(s.key);refresh(true);
 }
 const prepare=async()=>{const s=scope();if(!s)return;loaded=false;refresh(true);await load(s);};
 async function migrate(){
  const s=scope();if(!s||isBusy()||pending)throw Error('Finish the current action first.');
  const migratedFrom=await localEvents(s.key);
  const before=await store.read(s.key);checkScope(s.key);
  const saved=await store.save(s.key,before.version,current=>{checkScope(s.key);return {...current,events:mergeExport(current.events,migratedFrom,{normalize:sanitizeVersion})};});
  checkScope(s.key);ledger=saved.events;version=saved.version;refresh(true);
 }
 const ui=mountEventsUI({getState:()=>state,saveEvent:(v,editorVersion)=>mutate(v,{editorVersion}),confirmReview:(v,editorVersion)=>mutate(v,{review:true,editorVersion}),onExport,onImport,onOpen:prepare,onMigrate:migrate});
 const discover=threadAnalysis&&makeManualDiscovery({
   getScope(){const s=scope();return s&&s.setting.threadAnalysisProfile&&!isBusy()?{key:s.key,chat:s.c.chat}:null;},
   store,timeline:rows=>{const s=scope();return s?timeline(s,rows):{anchors:new Map()};},
   analyze:threadAnalysis,uuid:()=>crypto.randomUUID(),openThreads:openThreadRows,
   refresh:()=>{const s=scope();if(s){broadcast?.postMessage(s.key);void load(s);}},
 });
 const threads=mountThreads({
   async load(){const s=scope();if(!s)throw Error('Open your playthrough first.'); const v=await store.read(s.key);checkScope(s.key);return {...v,canAnalyze:!!discover&&!!s.setting.threadAnalysisProfile,date:clockFields(displayScene(s.c.chat??[])?.clock?.t).date, timeline:timeline(s)};},
   async save(base,record){const s=checkScope(base.scope);if(isBusy())throw Error('Finish generation first.');
     await store.save(s.key,base.version,current=>{const live=timeline(checkScope(s.key));if(JSON.stringify(live.latest)!==JSON.stringify(base.timeline.latest))throw Error('The story changed. Reopen Threads.');return {...current,threads:appendThread(current.threads,record,live)};});await load(s);},
   async analyzeRecent(scopeKey){const s=checkScope(scopeKey);if(!discover||isBusy())throw Error('Finish generation first.');try{return await discover(s.key);}finally{if(scope()?.key===s.key)await load(s);}},
   async reviewProposal(base,id,approve,note){const s=checkScope(base.scope);if(isBusy())throw Error('Finish generation first.');await store.save(s.key,base.version,current=>applyReview(current,timeline(checkScope(s.key)),id,approve,note,base.date,validateThread));await load(s);},
   async backup(scopeKey){checkScope(scopeKey);return store.backup(scopeKey);},
   async restore(base,backup){const s=checkScope(base.scope);if(isBusy())throw Error('Finish generation first.');await store.restore(s.key,base.version,backup);await load(s);},
 });
 mobileDock.addEventListener('change',()=>place(true));
 if(broadcast)broadcast.onmessage=e=>{const s=scope();if(s?.key===e.data)void load(s);};
 window.addEventListener('focus',()=>{const s=scope();if(s)void load(s);});
 function clear(c){
  promptTicket++;promptSnapshot=null;c?.setExtensionPrompt?.(promptKey,'',1,1,false,0);
  lastChat=null;known=false;
 }
 async function prompt(c,type){
  const seq=++promptTicket;
  c?.setExtensionPrompt?.(promptKey,'',1,1,false,0);
  const s=scope(c);
  promptSnapshot=null;
  if(!s||![undefined,'normal','swipe','regenerate','continue'].includes(type))return;
  // If the ledger cannot be loaded at all, do not inject defaults or
  // independently reintroduce old schedules through the audited lore clauses.
  promptSnapshot={key:s.key,ids:new Set(academyEvents(s.setting.calendar,s.setting.academyCalendar).map(r=>r.id))};
  try{
   const {events:revisions,threads:currentThreads}=await store.read(s.key);
   const actual=scope();if(seq!==promptTicket||actual?.key!==s.key)return;
   const rows=sceneRows(actual.c,type), clock=inferWeather(rows)?.clock, t=timeline(actual,rows);
   const academy=academyState(actual.setting.calendar,allowedRevisions(actual,deriveEvents(revisions,t)),clock,actual.setting.academyCalendar);
   const result=eventsForClock(academy.eventRows.filter(r=>!r.defaultAcademy),clock);
   const recent=rows.slice(-2).map(r=>Array.isArray(r?.swipes)&&r.swipes.length?r.swipes[r.swipe_id]:r?.mes).join(' ');
   const draft=type==='normal'||type==null?document.querySelector('#send_textarea')?.value??'':'';
   const additional=academy.context(recent+' '+draft,result.due.map(r=>r.id));
   const originalBanner=academy.banner&&!/^Scheduled:|^Proposed:/u.test(academy.banner)?academy.banner:'';
   const overridesMentioned=additional.length>0||result.due.some(r=>academy.overrideIds.has(r.id))||academy.overrideIds.has(result.protectedNext?.id);
   const authority=overridesMentioned?'For the edited events below, this playthrough’s schedule supersedes earlier notices.':'';
   const context=[originalBanner,authority,result.context,...additional,threadPrompt(currentThreads,t,recent+' '+draft)].filter(Boolean).join('\n');
   promptSnapshot={key:s.key,ids:academy.overrideIds};
   actual.c.setExtensionPrompt(promptKey,context,1,1,false,0);
  }catch{/* Fail closed: never insert stale calendar text. */}
 }
 function filterLore(sources){
  if(promptSnapshot&&scope()?.key===promptSnapshot.key)removeObsoleteLoreTiming(sources,promptSnapshot.ids,scope()?.setting.academyCalendar);
 }
 return {refresh,place,prompt,clear,filterLore,banner(){return state.banner??'';}};
}

import {getCurrentUserHandle,accountsEnabled,currentUser} from '/scripts/user.js';
import {stampTimeline,makeAnchor,deriveEvents,eventsForClock,addEventVersion,sanitizeVersion} from './event-core.mjs';
import {mountEventsUI} from './event-ui.mjs';
import {eventsTransaction,mergeExport} from './event-storage.mjs';
const promptKey='st-lab-playthrough-event-cues';
const sizeLimit=1500000;
const note='Events are saved in this browser, not synced to other devices. Export a backup to move them between browsers.';
const clockFields=t=>Number.isFinite(t)?{date:new Date(t).toISOString().slice(0,10),time:new Date(t).toISOString().slice(11,16)}:{date:null,time:null};
function builtIn(entries,clock){
 return entries.map((e,i)=>{const due=!!clock.date&&e.date<=clock.date&&clock.date<=(e.through??e.date)&&(!e.after||e.after<=clock.time)&&(!e.until||clock.time<e.until);
  const pastDue=!!clock.date&&((e.through??e.date)<clock.date||((e.through??e.date)===clock.date&&e.until&&clock.time>=e.until));
  return {id:'canon-'+i,title:e.text,date:e.date,time:e.after??'',description:e.through?'Through '+e.through:'',status:'confirmed',leadHours:0,readOnly:true,dueSoon:due,pastDue};
 });
}
export function makeEvents({ctx,getScope,displayScene,inferWeather,sceneRows}){
 let key=null,state=Object.freeze({enabled:false,events:[]}),ticket=0,ledger=[],loaded=false,storageIssue=false,lastChat=null,lastClock=null;
 let pending=false, known=true;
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
  const result=eventsForClock(deriveEvents(ledger,t),clock), du=new Set(result.due.map(r=>r.id));
  const canon=builtIn(s.setting.calendar,clockFields(clock?.t));
  // Countdown entries that refer to another canonical event remain read-only notices.
  // Only the first active schedule sentence is shown by the existing header renderer.
  const row=(r,pastDue)=>({id:r.id,...r.event,reminderHours:r.event.leadHours,revisionToken:r.revision,
   needsReview:r.needsReview,pastDue,dueSoon:du.has(r.id),
   reviewReason:r.needsReview?'The source reply is no longer on this timeline. Nothing from this event is sent to the Narrator.':r.rewound?'A later edit belongs to a different version of the story. This is the last surviving version.':''});
  return {enabled:true,scopeKey:s.key,revisionKey:JSON.stringify(pin),...clockFields(clock?.t),canSave:loaded&&!storageIssue&&!!pin&&!pending,
   notice:storageIssue?'Events storage could not be read. No private events are sent to the Narrator.':!loaded?'Loading saved events…':note,
   events:[...canon,...result.upcoming.map(r=>row(r,false)),...result.past.map(r=>row(r,true)),...result.review.map(r=>row(r,false))],
   dueCount:canon.some(r=>r.dueSoon)?result.badge+1:result.badge};
 }
 async function load(s){
  if(!s)return;
  const n=++ticket;
  try{const value=await eventsTransaction(s.key);if(n!==ticket||scope()?.key!==s.key)return;ledger=value;storageIssue=false;}
  catch{if(n!==ticket||scope()?.key!==s.key)return;ledger=[];storageIssue=true;}
  loaded=true;refresh(true);
 }
 function refresh(force=false){
  const s=scope(), newKey=s?.key??null, newChat=s?.c.chat, scene=s?displayScene(newChat??[]):null;
  if(newKey!==key){key=newKey;ledger=[];loaded=false;storageIssue=false;ticket++;if(s)void load(s);force=true;}
  // A new selected revision may retain both timestamp and location. The display
  // replay cache gives a new object when the selected narrator rows change.
  if(force||lastChat!==newChat||lastClock!==scene||!known){state=view(s);lastChat=newChat;lastClock=scene;known=true;}
  place(false);ui.render();
 }
 function place(check){
  if(!scope()){ui.button.remove();return;}
  const pane=document.querySelector('#st-lab-vn-beat');
  const vn=pane&&!pane.hidden&&document.documentElement.classList.contains('st-lab-vn-stepping');
  if(vn){const nav=pane.querySelector('nav');if(nav&&ui.button.parentElement!==nav)nav.append(ui.button);}
  else {
   const anchor=document.querySelector('#st-lab-lore')??document.querySelector('#st-lab-director-note');
   if(anchor?.parentElement&&ui.button.previousElementSibling!==anchor)anchor.after(ui.button);
   else if(check&&!anchor?.parentElement)ui.button.remove();
  }
 }
 function checkScope(id){const s=scope();if(s?.key!==id)throw Error('The playthrough changed. Open Events again.');return s;}
 async function mutate(record,{review=false}={}){
  const s=scope();if(!s||!state.canSave)throw Error('Accept a dated story scene first.');
  const expected=state.revisionKey;
  pending=true;refresh(true);
  try{
   await eventsTransaction(s.key,current=>{
    const check=checkScope(s.key), t=timeline(check), anchor=makeAnchor(t);
    if(!anchor||JSON.stringify(anchor)!==expected)throw Error('The selected timeline changed. Reopen the event to continue.');
    const prior=record.id?deriveEvents(current,t).find(r=>r.id===record.id):null;
    if(record.id&&(!prior||prior.revision!==record.revisionToken))throw Error('This event was edited in another tab. Reopen it first.');
    if(prior&&(review!==prior.needsReview))throw Error('This event’s timeline status changed. Reopen it first.');
    const next={...record,leadHours:record.reminderHours};
    return addEventVersion(current,{id:record.id??crypto.randomUUID(),event:next,anchor},t);
   }).then(v=>{if(scope()?.key===s.key)ledger=v;});
   broadcast?.postMessage(s.key);
  }finally{pending=false;refresh(true);}
 }
 async function onExport(){
  const s=scope();if(!s)throw Error('Open the playthrough before exporting.');
  const revisions=await eventsTransaction(s.key);checkScope(s.key);
  const blob=new Blob([JSON.stringify({type:'wycliffe-events',v:1,scope:s.key,revisions})],{type:'application/json'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url;a.download='Wycliffe - Events.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
 }
 async function onImport(file){
  const s=scope();if(!s||!state.canSave)throw Error('Open an accepted story scene first.');
  if(!file||file.size>sizeLimit)throw Error('Use an Events JSON backup under 1.5 MB.');
  let value;try{value=JSON.parse(await file.text());}catch{throw Error('That is not an Events backup.');}
  if(value?.type!=='wycliffe-events'||value.v!==1||value.scope!==s.key)throw Error('That backup belongs to a different playthrough or account.');
  const expected=state.revisionKey;
  const merged=await eventsTransaction(s.key,latest=>{
   const checked=checkScope(s.key);if(JSON.stringify(makeAnchor(timeline(checked)))!==expected)throw Error('The story changed during import.');
   return mergeExport(latest,value.revisions,{normalize:sanitizeVersion});
  });
  if(scope()?.key===s.key)ledger=merged;
  broadcast?.postMessage(s.key);refresh(true);
 }
 const ui=mountEventsUI({getState:()=>state,saveEvent:v=>mutate(v),confirmReview:v=>mutate(v,{review:true}),onExport,onImport});
 if(broadcast)broadcast.onmessage=e=>{const s=scope();if(s?.key===e.data)void load(s);};
 window.addEventListener('focus',()=>{const s=scope();if(s)void load(s);});
 async function prompt(c,type){
  c?.setExtensionPrompt?.(promptKey,'',1,1,false,0);
  const s=scope(c);
  if(!s||![undefined,'normal','swipe','regenerate','continue'].includes(type))return;
  try{
   const revisions=await eventsTransaction(s.key);
   const actual=scope();if(actual?.key!==s.key)return;
   const rows=sceneRows(actual.c,type), clock=inferWeather(rows)?.clock, t=timeline(actual,rows);
   const result=eventsForClock(deriveEvents(revisions,t),clock);
   actual.c.setExtensionPrompt(promptKey,result.context,1,1,false,0);
  }catch{/* Fail closed: never insert stale calendar text. */}
 }
 return {refresh,place,prompt,clear(c){c?.setExtensionPrompt?.(promptKey,'',1,1,false,0);lastChat=null;known=false;}};
}

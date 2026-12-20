// Derive editable milestones from the configured academy calendar. Keep exact
// legacy schedule notices for untouched dates; never emit them for an override.
import { calendarSentence } from './scene-calendar.js';

const HOUR=3600_000, DAY=24*HOUR;
const plain=s=>String(s??'').replaceAll('’',"'").normalize('NFKC').toLowerCase();
const profileId=/^[a-z][a-z0-9-]{0,42}$/;
const timeOfDay=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const text=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/u.test(x);
const list=(x,limit)=>Array.isArray(x)&&x.length<=limit;
const must=(b)=>{if(!b)throw Error('Invalid private academy calendar settings.');};
export function validateAcademyConfig(value){
 const x=value??{};
 must(x&&typeof x==='object'&&!Array.isArray(x));
 const {profiles=[],linkedNotes=[],noticePhrases=[],loreRules=[]}=x;
 must(list(profiles,250)&&list(linkedNotes,64)&&list(noticePhrases,64)&&list(loreRules,128));
 const ids=new Set();
 const clean=profiles.map(p=>{
  must(p&&typeof p.id==='string'&&profileId.test(p.id)&&!p.id.startsWith('other-')&&!ids.has(p.id)&&text(p.match,120)&&text(p.title,100));
  ids.add(p.id);const row={id:p.id,match:plain(p.match),title:p.title};
  for(const [k,lo,hi] of [['leadHours',0,720],['durationHours',1,744]])if(p[k]!=null){
   must(Number.isInteger(p[k])&&p[k]>=lo&&p[k]<=hi);row[k]=p[k];
  }
  if(p.time!=null){must(typeof p.time==='string'&&timeOfDay.test(p.time));row.time=p.time;}
  for(const [k,limit] of [['description',600],['location',120]])if(p[k]!=null){must(text(p[k],limit));row[k]=p[k];}
  return row;
 });
 return {profiles:clean,noticePhrases:noticePhrases.map(s=>{must(text(s,100));return plain(s);}),
  linkedNotes:linkedNotes.map(r=>{must(r&&ids.has(r.id)&&text(r.match,120)&&text(r.text,200));return {id:r.id,match:plain(r.match),text:r.text};}),
  loreRules:loreRules.map(r=>{must(r&&ids.has(r.id)&&Number.isSafeInteger(r.uid)&&r.uid>=0&&text(r.comment,200)&&text(r.from,650)&&text(r.to,650));
   return {id:r.id,uid:r.uid,comment:r.comment,from:r.from,to:r.to};})};
}
const dateTime=(day,time='00:00')=>Date.parse(day+'T'+(time||'00:00')+':00Z');
function fallbackKey(e){
 let h=0x811c9dc5;for(const x of JSON.stringify(e))h=Math.imul(h^x.charCodeAt(0),0x01000193);
 return 'other-'+(h>>>0).toString(36);
}
export function academyEvents(entries=[],config={}){
 const groups=new Map();
 for(const e of entries){
  if(!e?.date||!e?.text)continue;
  const tag=plain(e.text), p=config.profiles?.find(row=>tag.includes(row.match));
  const id='academy-'+(p?.id??fallbackKey(e));
  const row=groups.get(id)??{id,entries:[],title:p?.title??e.text.slice(0,100),options:p??{}};
  row.entries.push(e);groups.set(id,row);
 }
 return [...groups.values()].map(({id,entries,title,options})=>{
  const s=entries.filter(e=>!config.noticePhrases?.some(s=>plain(e.text).includes(s))).sort((a,b)=>a.date.localeCompare(b.date)||String(a.after??'').localeCompare(b.after??''));
  const first=s[0]??entries[0], last=s.at(-1)??first;
  const time=options.time??first.after??'';
  const start=dateTime(first.date,time), end=options.durationHours?start+options.durationHours*HOUR
   : last.until?dateTime(last.through??last.date,last.until):dateTime(last.through??last.date)+DAY;
  const multipleDays=first.date!==(last.through??last.date);
  const description=options.description??(multipleDays?'Through '+(last.through??last.date)+'.':'');
  return {id,entries,start,end,duration:Math.max(time?60000:DAY,end-start),event:{title,date:first.date,time,description,
    location:options.location??'',status:'confirmed',leadHours:options.leadHours??0,protected:false}};
 });
}
const relevantStatuses=new Set(['confirmed','proposed']);
const compact=(s,max=72)=>JSON.stringify(s.length>max?s.slice(0,max-1)+'…':s);
export function academyState(entries,revisions,clock,config={}){
 const now=clock?.t;
 const rows=academyEvents(entries,config);
 const map=new Map(rows.map(r=>[r.id,r]));
 const overrides=revisions.filter(r=>map.has(r.id)&&!r.needsReview);
 const patched=new Map(overrides.map(r=>[r.id,r]));
 const builtin=rows.map(base=>{
  const patch=patched.get(base.id);
  if(!patch)return {...base,event:{...base.event},revision:-1,defaultAcademy:true,displayStart:base.start,displayEnd:base.end};
  const displayStart=dateTime(patch.event.date,patch.event.time), duration=base.event.time&&patch.event.time?base.duration:!base.event.time&&!patch.event.time?base.duration:patch.event.time?60000:DAY;
  return {...patch,defaultAcademy:false,displayStart,displayEnd:displayStart+duration};
 });
 const suppressed=new Set(rows.filter(r=>patched.has(r.id)).flatMap(r=>r.entries));
 const defaultNotes=entries.filter(e=>!suppressed.has(e));
 // Some banners link two distinct default milestones.
 const notes=defaultNotes.map(e=>{
  const link=config.linkedNotes?.find(r=>patched.has('academy-'+r.id)&&plain(e.text).includes(r.match));
  return link?{...e,text:link.text}:e;
 });
 const defaultBanner=calendarSentence(clock,notes);
 const activeOverride=builtin.find(r=>patched.has(r.id)&&relevantStatuses.has(r.event.status)&&now>=r.displayStart&&now<r.displayEnd);
 const overrideBanner=activeOverride?.event;
 const banner=overrideBanner?
  (overrideBanner.status==='proposed'?'Proposed: ':'Scheduled: ')+overrideBanner.title+
  (overrideBanner.time?' at '+overrideBanner.time:'')+(overrideBanner.location?' · '+overrideBanner.location:'')+'.':
  defaultBanner;
 const custom=revisions.filter(r=>!map.has(r.id));
 const review=revisions.filter(r=>r.needsReview&&map.has(r.id));
 const eventRows=[...builtin,...custom,...review];
 const originalDue=r=>calendarSentence(clock,r.entries);
 function context(selectedText='',alreadyDue=[]){
  const selected=plain(selectedText);
  // A changed/cancelled event is relevant during its original notice/window or
  // if the current story actually mentions its title. Otherwise stay quiet.
  return overrides.filter(r=>{
    const base=map.get(r.id), hits=[base.event.title,r.event.title].some(x=>x.length>4&&selected.includes(plain(x)));
    const amendment=builtin.find(x=>x.id===r.id);
    const near=(x,start,end)=>now>=start-x.leadHours*HOUR&&now<end;
    return (hits||!!originalDue(base)||near(base.event,base.start,base.end)||near(r.event,amendment.displayStart,amendment.displayEnd))&&!alreadyDue.includes(r.id);
  }).slice(0,3).map(r=>{
    const e=r.event,base=map.get(r.id), label=e.title===base.event.title?'':compact(base.event.title)+' is now ';
    if(!relevantStatuses.has(e.status))return 'Current calendar: '+label+compact(e.title)+' is '+e.status+'; it is not upcoming.';
    return 'Current calendar: '+label+compact(e.title)+(e.status==='proposed'?' is proposed for ':' is scheduled for ')+e.date+(e.time?' at '+e.time:' (time unspecified)')+
      (e.location?' at '+compact(e.location):'')+'. Earlier schedule notices for this event do not apply.';
  });
 }
 return {builtin,overrides,original:rows,custom,review,eventRows,banner,context,overrideIds:new Set(patched.keys())};
}

// Exact configured canonical entries and clauses only. Do not edit source
// files, change activation keys, or alter independent character constraints.
export function removeObsoleteLoreTiming(sources,ids,config={}){
 if(!ids?.size)return;
 for(const list of Object.values(sources??{})){
  if(!Array.isArray(list))continue;
  for(let i=0;i<list.length;i++){
   const e=list[i], rule=config.loreRules?.find(r=>r.uid===Number(e?.uid)&&r.comment===e?.comment&&ids.has('academy-'+r.id));
   if(!rule)continue;
   if(typeof e.content==='string'&&e.content.includes(rule.from)){
    list[i]={...e,content:e.content.replace(rule.from,rule.to)};
   }else if(typeof e.content!=='string'||!e.content.includes(rule.to)){
    // The audited entry changed upstream. Withhold it for this prompt rather
    // than let an unseen rewrite silently reinstate the old schedule.
    list.splice(i--,1);
   }
  }
 }
}

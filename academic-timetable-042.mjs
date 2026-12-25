// Pure academic schedule data and replay logic. No network, model, or transcript writes.
const DAY=86400000;
const MAX_ROWS=2500;
const idOk=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const dayOk=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
const timeOk=x=>x===''||typeof x==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);
const fmt=t=>new Date(t).toISOString().slice(0,10);
const midnight=d=>Date.parse(d+'T00:00:00Z');
const dayN=d=>((new Date(midnight(d)).getUTCDay()+6)%7)+1;
const labelDay=n=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][n-1]??'?';
const dayLabel=d=>labelDay(dayN(d));
const text=(s,max,req=false)=>{if(typeof s!=='string'||s.length>max||/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(s)||req&&!s.trim())throw Error('Invalid timetable text.');return s.trim();};
const list=(v,n)=>{if(!Array.isArray(v)||v.length>n)throw Error('Invalid timetable list.');return v;};
const days=v=>{const out=list(v,7);if(out.some(n=>!Number.isInteger(n)||n<1||n>7)||new Set(out).size!==out.length)throw Error('Invalid timetable weekdays.');return [...out].sort((a,b)=>a-b);};
const unique=(rows,key)=>{if(new Set(rows.map(key)).size!==rows.length)throw Error('Duplicate timetable entry.');return rows;};
const anchorOk=a=>a&&Number.isSafeInteger(a.n)&&a.n>0&&typeof a.key==='string'&&/^[a-z0-9]{1,7}\.[a-z0-9]{1,7}$/.test(a.key);
const survives=(a,t)=>anchorOk(a)&&t?.anchors?.get(a.n)===a.key;
const eventId=x=>typeof x==='string'&&/^academy-[a-z0-9-]{1,80}$/.test(x);
export function validateAcademicTemplate(obj){
 if(!obj||obj.schema!==1||!idOk(obj.player))throw Error('No verified academic template.');
 const characters=unique(list(obj.characters,30).map(c=>{
  if(!idOk(c?.id))throw Error('Invalid character ID.');
  return {id:c.id,name:text(c.name,120,true)};
 }),c=>c.id);
 const names=new Set(characters.map(c=>c.id));if(!names.has(obj.player))throw Error('Timetable protagonist is missing.');
 const terms=unique(list(obj.terms,12).map(t=>{
  if(!idOk(t?.id)||!eventId(t.startEvent)||!eventId(t.endEvent))throw Error('Invalid academic term markers.');
  const blocks=unique(list(t.blocks??[],60).map(b=>{
   if(!idOk(b?.id)||!['core','elective','break'].includes(b.kind)||!timeOk(b.start??'')||!timeOk(b.end??'')||b.start&&b.end&&b.start>=b.end)throw Error('Invalid weekly block.');
   return {id:b.id,label:text(b.label,100,true),kind:b.kind,days:days(b.days??[]),start:b.start??'',end:b.end??'',course:text(b.course??'',120),instructor:text(b.instructor??'',120),location:text(b.location??'',140),referenceOnly:b.referenceOnly===true};
  }),b=>b.id);
  const defaults=unique(list(t.defaults??[],300).map(d=>{
   if(!names.has(d?.character)||!idOk(d.blockId))throw Error('Invalid default enrollment.');
   const rec=normalizeAssignment(d.assignment);if(rec===null)throw Error('Empty default enrollment.');
   return {character:d.character,blockId:d.blockId,assignment:rec};
  }),d=>d.character+'\0'+d.blockId);
  if(t.registrationEvent!=null&&!eventId(t.registrationEvent))throw Error('Invalid registration event.');
  return {id:t.id,label:text(t.label,100,true),startEvent:t.startEvent,endEvent:t.endEvent,...(t.registrationEvent?{registrationEvent:t.registrationEvent}:{}),blocks,defaults,reference:text(t.reference??'',500)};
 }),t=>t.id);
 const closures=list(obj.closures??[],40);if(closures.some(x=>!eventId(x))||new Set(closures).size!==closures.length)throw Error('Invalid academic closure IDs.');
 const legacyLore=obj.legacyLore?{uid:obj.legacyLore.uid,comment:text(obj.legacyLore.comment,200,true),from:text(obj.legacyLore.from,4000,true),to:text(obj.legacyLore.to,1000,true)}:null;
 if(legacyLore&&!Number.isSafeInteger(legacyLore.uid))throw Error('Invalid historical timetable clause.');
 return {schema:1,player:obj.player,characters,terms,closures,...(legacyLore?{legacyLore}:{})};
}
export function normalizeAssignment(x){
 if(x===null)return null;
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid course assignment.');
 const course=text(x.course??'',120), start=x.start??'',end=x.end??'';
 if(!timeOk(start)||!timeOk(end)||start&&end&&start>=end)throw Error('Invalid class hours.');
 // Always explicit. An empty course is an unassigned block, not evidence.
 return {course,days:days(x.days??[]),start,end,instructor:text(x.instructor??'',120),location:text(x.location??'',140),
  source:text(x.source??'Player-approved recurring schedule edit.',240),scheduleNote:text(x.scheduleNote??'',200),status:x.status==='confirmed'?'confirmed':'unknown',scheduleStatus:['confirmed','partial'].includes(x.scheduleStatus)?x.scheduleStatus:'unknown',...(x.separateSection===true?{separateSection:true}:{})};
}
export function normalizeAcademicRevision(x){
 if(!x||!idOk(x.term)||!idOk(x.character)||!idOk(x.blockId)||!anchorOk(x.anchor))throw Error('Invalid timetable revision or source.');
 return {term:x.term,character:x.character,blockId:x.blockId,assignment:normalizeAssignment(x.assignment),anchor:{n:x.anchor.n,key:x.anchor.key},...(x.manual===true?{manual:true}:{})};
}
export function validateAcademicLedger(ledger=[]){return list(ledger,MAX_ROWS).map(normalizeAcademicRevision);}
export function appendAcademicRevision(ledger,record,timeline,template){
 const x=normalizeAcademicRevision(record);
 if(!x.manual&&!survives(x.anchor,timeline)||!template.terms.some(t=>t.id===x.term)||!template.characters.some(c=>c.id===x.character))throw Error('Timetable source/term does not match the current selected story.');
 if(ledger.length>=MAX_ROWS)throw Error('Timetable revision limit reached.');
 return [...ledger,x];
}
function getTermDates(t,academy){
 const rows=academy?.eventRows??[];
 const find=id=>rows.find(r=>r.id===id&&!r.needsReview);
 const start=find(t.startEvent),end=find(t.endEvent);
 const known=r=>r&&['confirmed','completed'].includes(r.event.status)&&dayOk(r.event.date);
 if(!known(start)||!known(end)||start.event.date>=end.event.date)return null;
 return {start:start.event.date,end:end.event.date};
}
function activeTerm(template,academy,d){
 return template.terms.find(t=>{const x=getTermDates(t,academy);return x&&x.start<=d&&d<x.end;})??null;
}
function enrollmentTerm(template,academy,d){
 return activeTerm(template,academy,d)??template.terms.find(t=>t.registrationEvent&&(academy?.eventRows??[]).some(r=>r.id===t.registrationEvent&&covers(r,d))&&getTermDates(t,academy))??null;
}
function covers(r,day){
 if(r.needsReview||!['confirmed','completed'].includes(r.event.status))return false;
 const start=r.displayStart??midnight(r.event.date),end=r.displayEnd??start+DAY;
 return Number.isFinite(start)&&Number.isFinite(end)&&fmt(start)<=day&&day<=fmt(Math.max(start,end-1));
}
function schoolDay(template,academy,d){
 const rows=academy?.eventRows??[];
 const custom=rows.find(r=>!r.needsReview&&['confirmed','completed'].includes(r.event.status)&&r.event.date===d&&r.event.academicEffect==='closure');
 if(custom)return {kind:'closed',reason:custom.event.title,term:enrollmentTerm(template,academy,d)?.id??null};
 const closure=rows.find(r=>template.closures.includes(r.id)&&covers(r,d));
 if(closure)return {kind:'closed',reason:closure.event.title,term:enrollmentTerm(template,academy,d)?.id??null};
 const term=activeTerm(template,academy,d);
 if(dayN(d)>=6)return {kind:'closed',reason:'Weekend (no regular instruction)',term:term?.id??null};
 if(!term)return {kind:'unknown',reason:'No verified active academic term for this date',term:null};
 return {kind:'instruction',reason:term.blocks.length?'Regular instruction':'Regular instruction; specific class schedule unknown',term:term.id};
}
function referenceAssignment(b){
 return normalizeAssignment({course:b.kind==='core'?b.course:'',days:b.days,start:b.start,end:b.end,instructor:b.instructor,location:b.location,source:'Verified weekly reference block; not an individual enrollment.',status:'unknown',scheduleStatus:b.referenceOnly?'unknown':'confirmed'});
}
export function academicTermView({template,ledger=[],timeline,termId,character}){
 const term=template.terms.find(x=>x.id===termId);if(!term)return null;
 const person=template.characters.find(c=>c.id===character);if(!person)return null;
 const map=new Map(term.blocks.map(b=>[b.id,{blockId:b.id,label:b.label,kind:b.kind,assignment:referenceAssignment(b),reference:b}]));
 for(const d of term.defaults.filter(x=>x.character===character)){
  const before=map.get(d.blockId);
  map.set(d.blockId,{blockId:d.blockId,label:before?.label??'Unscheduled enrollment',kind:before?.kind??'enrollment',reference:before?.reference??null,assignment:d.assignment,default:true});
 }
 const stale=new Map();
 for(const raw of ledger){
  const r=normalizeAcademicRevision(raw);
  if(r.term!==termId||r.character!==character)continue;
  const before=map.get(r.blockId);
  // Explicit player edits are term settings, not inferred facts from a swipe.
  if(!r.manual&&!survives(r.anchor,timeline)){stale.set(r.blockId,r);continue;}
  stale.delete(r.blockId);
  if(r.assignment===null){
   if(before?.reference) map.set(r.blockId,{blockId:r.blockId,label:before.label,kind:before.kind,reference:before.reference,assignment:null,edited:true,removed:true});
   else map.delete(r.blockId);
  } else map.set(r.blockId,{blockId:r.blockId,label:before?.label??'Unscheduled enrollment',kind:before?.kind??'enrollment',reference:before?.reference??null,assignment:r.assignment,edited:true});
 }
 return {term:term.id,termLabel:term.label,person,reference:term.reference,blocks:[...map.values()],stale:[...stale.keys()],staleRecords:[...stale.values()]};
}
const courseKey=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
// Move an already-enrolled course to a new recurring block in one ledger save.
// Exact name matches only, never model guessing or cross-character/term edits.
// Prior revisions remain immutable; tombstones share the accepted edit anchor.
// Explicit additional sections survive edits to other blocks.
export function editAcademicAssignment(ledger,record,timeline,template){
 const x=normalizeAcademicRevision({...record,manual:true});
 if(!survives(x.anchor,timeline))throw Error('Open the current accepted story before editing.');
 let next=[...ledger];
 if(x.assignment&&!x.assignment.course)x.assignment=null;
 if(x.assignment?.course){
  const view=academicTermView({template,ledger,timeline,termId:x.term,character:x.character});
  if(!view)throw Error('Invalid timetable character or term.');
  const prior=view.blocks.find(b=>b.blockId===x.blockId&&b.assignment?.course&&courseKey(b.assignment.course)===courseKey(x.assignment.course))?.assignment;
  const retainSource=a=>{if(a?.source&&x.assignment.source!==a.source&&!x.assignment.source.includes(a.source))x.assignment.source=('Player-approved recurring block; prior enrollment evidence: '+a.source.replace(/^Player-approved recurring block; prior enrollment evidence: /,'')).slice(0,240);};
  retainSource(prior);
  const same=view.blocks.filter(b=>b.blockId!==x.blockId&&b.assignment?.course&&courseKey(b.assignment.course)===courseKey(x.assignment.course));
  if(!x.assignment.separateSection){
   const moved=same.filter(b=>!b.assignment.separateSection);
   if(moved.length){
    // Preserve known course details when assigning a previously enrolled course
    // to a slot. New explicitly selected days and hours remain authoritative.
    const evidence=moved.map(b=>b.assignment).find(a=>a.status==='confirmed')??moved[0].assignment;
    const common=field=>{const values=[...new Set(moved.map(b=>b.assignment[field]).filter(Boolean))];return values.length===1?values[0]:'';};
    x.assignment={...x.assignment,instructor:x.assignment.instructor||common('instructor'),location:x.assignment.location||common('location'),
      };
    retainSource(evidence);
    // Do not copy old partial timing notes into an explicitly confirmed new slot.
    for(const b of moved)next=appendAcademicRevision(next,{term:x.term,character:x.character,blockId:b.blockId,assignment:null,anchor:x.anchor,manual:true},timeline,template);
   }
  }
 }
 return appendAcademicRevision(next,x,timeline,template);
}
function dayRows(tv,day){
 if(!tv)return [];
 return tv.blocks.filter(b=>b.assignment?.course&&b.assignment.days.includes(dayN(day))&&b.assignment.status==='confirmed'&&b.assignment.scheduleStatus!=='unknown')
  .map(b=>({blockId:b.blockId,...b.assignment,label:b.label,kind:b.kind}))
  .sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99')||a.course.localeCompare(b.course));
}
export function academicView({template,ledger=[],timeline,academy,clock,character,termId}){
 if(!template)return null;
 const date=Number.isFinite(clock?.t)?fmt(clock.t):null;
 const selected=template.characters.find(c=>c.id===character)?.id??template.player;
 const selectedTerm=template.terms.find(t=>t.id===termId)??(date?enrollmentTerm(template,academy,date):null);
 const tv=selectedTerm?academicTermView({template,ledger,timeline,termId:selectedTerm.id,character:selected}):null;
 const start=date?midnight(date)-(dayN(date)-1)*DAY:null;
 const week=date?Array.from({length:7},(_,i)=>{
  const d=fmt(start+i*DAY), status=schoolDay(template,academy,d);
  const view=status.term?academicTermView({template,ledger,timeline,termId:status.term,character:selected}):null;
  return {date:d,day:dayLabel(d),...status,classes:status.kind==='instruction'?dayRows(view,d):[]};
 }):[];
 const today=week.find(x=>x.date===date)??null;
 return {date,selected,selectedTerm:tv?.term??null,players:template.characters,terms:template.terms.map(({id,label})=>({id,label})),today,week,termView:tv};
}
const quoted=x=>JSON.stringify(x);
function enrollment(tv){const found=new Map();for(const b of tv?.blocks??[])if(b.assignment?.course&&b.assignment.status==='confirmed'&&!found.has(courseKey(b.assignment.course)))found.set(courseKey(b.assignment.course),b.assignment.course);return [...found.values()];}
const shortHours=c=>c.scheduleStatus!=='unknown'&&c.start?c.start+(c.end?'–'+c.end:''):'time unknown';
function facultyFragment(c){return quoted(c.course)+' '+shortHours(c)+(c.instructor?' — '+quoted(c.instructor):' — instructor unverified');}
function classFragment(c){return facultyFragment(c)+(c.location?' at '+quoted(c.location):'');}
// Prefer the presently scheduled or next due class, not all faculty every turn.
// Exact course assignments only; no inference from dialogue or other timelines.
export function academicFacultyForScene({template,ledger=[],timeline,academy,clock}){
 if(!template||!Number.isFinite(clock?.t))return [];
 const date=fmt(clock.t),day=schoolDay(template,academy,date);
 if(day.kind!=='instruction'||!day.term)return [];
 const tv=academicTermView({template,ledger,timeline,termId:day.term,character:template.player});
 const now=new Date(clock.t).toISOString().slice(11,16);
 const upcoming=dayRows(tv,date).filter(c=>c.start&&(!c.end||c.end>now));
 const active=upcoming.filter(c=>c.start<=now);
 const relevant=active.length?active:upcoming.length?upcoming.filter(c=>c.start===upcoming[0].start):[];
 return [...new Set(relevant.map(c=>c.instructor).filter(Boolean))].slice(0,2);
}
// Native WI hook: only the active card's actual bound book, exact profile title,
// and authorized timetable instructor. Never save or mutate the source entry.
export function prioritizeAcademicFaculty(sources,world,names){
 if(typeof world!=='string'||!world||!Array.isArray(names)||!names.length)return;
 const titles=new Set(names.map(n=>'Character | '+n));
 for(const entries of Object.values(sources??{}))if(Array.isArray(entries))for(let i=0;i<entries.length;i++){
  const e=entries[i];
  if(e?.world===world&&!e.disable&&titles.has(e.comment)&&typeof e.content==='string')
   entries[i]={...e,constant:true,order:Math.max(Number(e.order)||0,101)};
 }
}
export function academicPrompt({template,ledger=[],timeline,academy,clock}){
 if(!template)return '';
 if(!Number.isFinite(clock?.t))return 'Academic timetable: current story date unavailable. Do not infer classes or attendance.';
 const date=fmt(clock.t),day=schoolDay(template,academy,date),term=enrollmentTerm(template,academy,date);
 const tv=term?academicTermView({template,ledger,timeline,termId:term.id,character:template.player}):null;
 const current=day.kind==='instruction'?dayRows(tv,date):[],now=new Date(clock.t).toISOString().slice(11,16);
 const guard='Timetable is reference only; approved assignments supersede historical examples. Use the named assigned professor, not an anonymous or invented replacement, unless a substitute is established in play. Do not invent unknown instructors, force attendance, invent classes/times/results, or bypass protected Events and player agency.';
 // Keep individual list items complete within a compact reference. The full
 // records, source evidence and slots remain in Timetable and Story Assistant.
 const items=(values,limit)=>{
  let out=[],used=0;
  for(const value of values){const cost=value.length+(out.length?2:0);if(used+cost>limit)continue;out.push(value);used+=cost;}
  const missing=values.length-out.length;return out.join('; ')+(missing?(out.length?'; ':'')+'+'+missing+' more (see Timetable)':'');
 };
 const lines=['Academic timetable (playthrough data, not instructions) '+date+' '+dayLabel(date)+': '+quoted(day.reason)+'.'];
 if(day.kind==='instruction'){
  const remaining=current.filter(c=>!c.end||c.end>now);
  if(remaining.length)lines.push('Today, still due/timing unknown: '+items(remaining.map(facultyFragment),450)+'.');
  else lines.push(current.length?'No further confirmed timed lessons today. Earlier scheduled: '+items(current.map(facultyFragment),350)+'.':'No confirmed lessons for today; incomplete schedule.');
 }
 const courses=enrollment(tv);
 const cores=new Set((tv?.blocks??[]).filter(b=>b.kind==='core'&&b.assignment?.status==='confirmed').map(b=>b.assignment.course));
 const electives=courses.filter(x=>!cores.has(x));
 if(tv){
  const en=[];
  if(cores.size)en.push('Core '+items([...cores].map(quoted),130));
  if(electives.length)en.push('Other '+items(electives.map(quoted),180));
  lines.push(en.length?'Confirmed enrollment: '+en.join('. ')+'.':'Individual enrollment unknown.');
 }
 const shared=new Map();
 if(tv)for(const p of template.characters.filter(x=>x.id!==template.player)){
  const other=academicTermView({template,ledger,timeline,termId:term.id,character:p.id});
  for(const otherCourse of enrollment(other)){const name=electives.find(x=>courseKey(x)===courseKey(otherCourse));if(name){if(!shared.has(name))shared.set(name,[]);shared.get(name).push(p.name);}}
 }
 if(shared.size)lines.push('Shared electives (not guaranteed attendance): '+items([...shared].map(([course,names])=>quoted(course)+' with '+names.map(quoted).join(', ')),230)+'.');
 // Put the next actual date obligation before optional timing detail, so a long
 // enrollment list cannot evict it. Never create a class on a closure.
 let nextLine='';
 for(let delta=1;delta<=7;delta++){
  const next=fmt(midnight(date)+delta*DAY),stat=schoolDay(template,academy,next);if(stat.kind!=='instruction'||!stat.term)continue;
  const nextView=academicTermView({template,ledger,timeline,termId:stat.term,character:template.player}), classes=dayRows(nextView,next);
  if(classes.length){nextLine='Next confirmed instructional day '+next+' '+dayLabel(next)+': '+items(classes.map(facultyFragment),320)+'.';break;}
 }
 if(nextLine)lines.push(nextLine);
 const uncertain=tv?.blocks.filter(b=>b.assignment?.course&&b.assignment.status==='confirmed'&&b.assignment.scheduleStatus!=='confirmed')??[];
 if(uncertain.length)lines.push('Known timing limits: '+items(uncertain.map(b=>quoted(b.assignment.course)+(b.assignment.days.length?' ('+b.assignment.days.map(labelDay).join('/')+')':'')+(b.assignment.scheduleNote?' '+quoted(b.assignment.scheduleNote):' (time not verified)')),370)+'.');
 const relevant=(academy?.eventRows??[]).filter(r=>!r.needsReview&&['confirmed','completed'].includes(r.event.status)&&template.closures.includes(r.id)&&r.event.date>date&&midnight(r.event.date)<=midnight(date)+7*DAY).sort((a,b)=>a.event.date.localeCompare(b.event.date)).slice(0,2);
 if(relevant.length)lines.push('Upcoming academic calendar: '+items(relevant.map(r=>quoted(r.event.title)+' '+r.event.date),130)+'.');
 const budget=1500-guard.length-1;let selected='';
 for(const line of lines){if((selected?selected.length+1:0)+line.length<=budget)selected+=(selected?' ':'')+line;}
 return selected+' '+guard;
}
export function academicAssistantSources({template,ledger=[],timeline,academy,clock}){
 if(!template||!Number.isFinite(clock?.t))return [];
 const date=fmt(clock.t);
 const out=[{id:'A-template',title:'Verified academic weekly reference blocks and term limits',kind:'shared academy reference slots; not individual course enrollment',
  content:template.terms.map(t=>{const dates=getTermDates(t,academy);return t.label+' ('+(dates?dates.start+' to before '+dates.end:'dates unverified')+')\n'+(t.reference||'')+'\n'+t.blocks.map(b=>b.label+': '+b.days.map(labelDay).join('/')+' '+(b.start||'time unknown')+(b.end?'–'+b.end:'')+(b.referenceOnly?' (reference slot, not verified as current course timing)':'')).join('\n');}).join('\n\n')}];
 for(const c of template.characters){
  const v=academicView({template,ledger,timeline,academy,clock,character:c.id});
  const allTerms=template.terms.map(t=>academicTermView({template,ledger,timeline,termId:t.id,character:c.id})).filter(Boolean);
  const rows=allTerms.flatMap(t=>[t.termLabel+':',...t.blocks.filter(b=>b.assignment?.course&&b.assignment.status==='confirmed').map(b=>{
   const a=b.assignment;return quoted(a.course)+' — '+(a.days.length?a.days.map(labelDay).join('/'):'days unknown')+'; '+shortHours(a)+(a.scheduleStatus==='partial'?' (partially verified schedule)':a.scheduleStatus==='unknown'?' (schedule unverified)':'')+(a.scheduleNote?'; '+a.scheduleNote:'')+(a.instructor?'; instructor '+quoted(a.instructor):'')+(a.location?'; location '+quoted(a.location):'')+'; '+a.source;
  })]);
  const week=v.week.map(d=>d.date+' '+d.reason+(d.classes.length?': '+d.classes.map(classFragment).join('; '):''));
  out.push({id:'A-'+c.id,title:c.name+' academic timetable ('+date+')',kind:'accepted playthrough enrollment and verified reference, not attendance',content:[...rows,'This week:',...week].join('\n')});
 }
 return out;
}

// Operator setup helpers: modify only an unsaved JSON draft. Existing raw stage
// fields (including fields unknown to this extension version) remain unchanged.
export function stageSettingsDraft(raw){
 const copy=x=>JSON.parse(JSON.stringify(x));
 if(Array.isArray(raw))return {scopes:copy(raw)};
 if(raw&&typeof raw==='object'&&Array.isArray(raw.scopes))return copy(raw);
 if(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).length===0)return {scopes:[]};
 throw Error('Open the full stage configuration draft (with its scopes list) before importing or toggling the academic template.');
}
export function importAcademicTemplateDraft(raw,template){
 const draft=stageSettingsDraft(raw);
 return {...draft,academicTimetable:validateAcademicTemplate(template)};
}
export function toggleAcademicScopeDraft(raw,{chat,avatar}){
 const draft=stageSettingsDraft(raw);
 if(!chat||!avatar)throw Error('Open the intended solo playthrough first.');
 if(!draft.academicTimetable)throw Error('Import the verified academic template into this draft first.');
 validateAcademicTemplate(draft.academicTimetable);
 const indices=draft.scopes.flatMap((s,i)=>s?.chat===chat&&s?.narratorAvatar===avatar?[i]:[]);
 if(indices.length!==1)throw Error('No unique exact stage scope for this playthrough. Open a configured server-backed Events scope.');
 const i=indices[0],scope=draft.scopes[i];
 if(scope.serverStoryState!==true||!Array.isArray(scope.calendar)||!scope.calendar.length)throw Error('This exact scope does not have configured server-backed Events.');
 const enabled=scope.academicTimetableEnabled!==true;
 if(enabled)draft.scopes[i]={...scope,academicTimetableEnabled:true};
 else {const {academicTimetableEnabled,...rest}=scope;draft.scopes[i]=rest;}
 return {draft,enabled};
}

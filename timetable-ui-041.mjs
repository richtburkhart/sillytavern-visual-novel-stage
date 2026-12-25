// Render a tab inside the existing Events dialog; no new toolbar or storage.
const labels=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function el(tag,props={},children=[]){
 const n=document.createElement(tag);
 for(const [k,v] of Object.entries(props)){if(k==='text')n.textContent=v;else if(k in n)n[k]=v;else n.setAttribute(k,v);}
 n.append(...children);return n;
}
const button=(s,f,disabled=false)=>{const b=el('button',{type:'button',className:'st-event-action',text:s,disabled});b.onclick=f;return b;};
const field=(label,input,help='')=>el('label',{className:'st-event-field'},[el('span',{text:label}),input,...(help?[el('small',{text:help})]:[])]);
const textInput=(name,value,maxLength)=>el('input',{name,value,maxLength,autocomplete:'off'});
const desc=a=>a?(a.course||'Unassigned')+(a.status!=='confirmed'&&a.course?' (enrollment unknown)':'')+(a.days.length?' · '+a.days.map(n=>labels[n-1]).join(', '):' · Days unknown')+(a.start?' · '+a.start+(a.end?'–'+a.end:''):' · Time unknown')+(a.scheduleStatus==='partial'?' (partial timing)':a.scheduleStatus==='unknown'?' (schedule unverified)':'')+(a.scheduleNote?' · '+a.scheduleNote:'')+(a.separateSection?' · Separate meeting':'')+(a.instructor?' · '+a.instructor:'')+(a.location?' · '+a.location:''):'Removed / unassigned';
export function createTimetableTab({read,save,importRows,exportRows}){
 let person=null,term=null,mode='today',editor=null,scope=null,showRemoved=false;
 const reset=()=>{person=null;term=null;mode='today';editor=null;scope=null;showRemoved=false;};
 function render(host,state,{rerender,run,onEditing}){
  if(scope!==state.scopeKey){reset();scope=state.scopeKey;}
  const value=read(person,term);
  const resetPane=()=>{editor=null;onEditing(false);rerender();};
  if(!value){host.replaceChildren(el('p',{text:'No verified academic template is configured for this playthrough.'}));return;}
  person=value.selected;
  if(editor){
   const form=editor, disabled=!state.canSave||form.scope!==state.scopeKey||form.revision!==state.revisionKey||form.version!==state.editorVersion;
   host.append(form.element);form.submit.disabled=disabled;
   return;
  }
  const who=el('select',{'aria-label':'Timetable character'},value.players.map(p=>el('option',{value:p.id,text:p.name})));who.value=person;
  who.onchange=()=>{person=who.value;rerender();};
  const t=el('select',{'aria-label':'Academic term'},[el('option',{value:'',text:'Current academic term'}),...value.terms.map(x=>el('option',{value:x.id,text:x.label}))]);t.value=term??'';
  t.onchange=()=>{term=t.value||null;rerender();};
  const switcher=el('nav',{className:'st-event-tabs','aria-label':'Timetable views'},[['today','Today'],['week','This Week'],['edit','Recurring blocks / enrollment']].map(([k,s])=>{
   const b=button(s,()=>{mode=k;rerender()});b.setAttribute('aria-pressed',String(mode===k));return b;
  }));
  const pane=el('div',{className:'st-event-body'},[field('Character',who),switcher]);
  if(mode==='edit')pane.append(field('Term to edit',t));
  if(mode==='today'||mode==='week'){
   pane.append(el('p',{className:'st-event-help',text:'Classes are reference only. Times, days, or enrollment not verified are marked unknown. One-time closures are edited in Events, not recurring class blocks.'}));
   const rows=mode==='today'?(value.today?[value.today]:[]):value.week;
   for(const day of rows){
    const card=el('div',{className:'st-event-card'},[el('h3',{text:day.day+' '+day.date}),el('p',{text:day.reason})]);
    if(day.classes.length) card.append(el('ul',{},day.classes.map(c=>el('li',{text:desc(c)}))));
    else if(day.kind==='instruction')card.append(el('small',{text:'No confirmed class blocks for this date.'}));
    pane.append(card);
   }
   const enrolled=(value.termView?.blocks??[]).filter(b=>b.assignment?.course&&b.assignment.status==='confirmed');
   if(enrolled.length)pane.append(el('div',{className:'st-event-card'},[el('h3',{text:'Confirmed course enrollment'}),el('ul',{},enrolled.map(b=>el('li',{text:desc(b.assignment)})))]));
  } else {
   const tv=value.termView;
   if(!tv)pane.append(el('p',{text:'Select a verified academic term to edit recurring courses. The current date may be outside a known term.'}));
   else{
    pane.append(el('p',{className:'st-event-help',text:tv.termLabel+'. '+(tv.reference||'Shared course template is read-only.')+' Edits apply to every selected weekday in this block, for this character, this term, and this playthrough only.'}));
    if(tv.stale.length){
     pane.append(el('p',{className:'st-event-help',text:'Some earlier saved changes were tied to a discarded story reply. Review them below. Applying a change makes it an explicit recurring setting for this term.'}));
     for(const r of tv.staleRecords??[]){
      const block=tv.blocks.find(b=>b.blockId===r.blockId);
      pane.append(el('article',{className:'st-event-card'},[el('h3',{text:(block?.label??'Earlier recurring block')+' · Saved change needing review'}),el('p',{text:desc(r.assignment)}),button('Apply this saved change',()=>void run(()=>save({term:r.term,character:r.character,blockId:r.blockId,assignment:r.assignment},state),'Saved change applied.'),!state.canSave)]));
     }
    }
    const removed=tv.blocks.filter(b=>b.removed);
    if(removed.length)pane.append(button((showRemoved?'Hide':'Show')+' removed reference blocks ('+removed.length+')',()=>{showRemoved=!showRemoved;rerender();}));
    for(const b of tv.blocks.filter(b=>!b.removed||showRemoved)){
     
     const card=el('article',{className:'st-event-card'},[el('h3',{text:b.label}),el('p',{text:desc(b.assignment)})]);
     if(b.reference)card.append(el('small',{text:'Reference block: '+b.reference.days.map(n=>labels[n-1]).join('/')+' '+(b.reference.start||'time unknown')+(b.reference.end?'–'+b.reference.end:'')}));
     if(b.assignment?.source)card.append(el('small',{text:b.assignment.source}));
     card.append(button('Edit recurring block',()=>edit(b,tv,state,{rerender,run,onEditing}),!state.canSave));
     pane.append(card);
    }
    pane.append(button('Add course / recurring block',()=>edit({blockId:'custom-'+crypto.randomUUID(),label:'New course',assignment:null},tv,state,{rerender,run,onEditing}),!state.canSave));
   }
   const file=el('input',{type:'file',accept:'.json,application/json',hidden:true});
   const importBtn=button('Import reviewed enrollment backup',()=>file.click(),!state.canSave);
   file.onchange=()=>{const f=file.files?.[0];if(f)void run(()=>importRows(f,state),'Enrollment imported.');};
   pane.append(el('footer',{className:'st-event-transfers'},[button('Export timetable revisions',()=>void run(()=>exportRows(state),'Timetable exported.')),importBtn,file]));
  }
  host.replaceChildren(pane);
  function edit(b,tv,s,{rerender,run,onEditing}){
   const a=b.assignment?.course?b.assignment:{course:'',days:b.assignment?.days??b.reference?.days??[],start:b.assignment?.start??b.reference?.start??'',end:b.assignment?.end??b.reference?.end??'',instructor:'',location:'',status:'confirmed',scheduleStatus:(b.assignment?.days?.length||b.reference?.days?.length)?'confirmed':'unknown'};
   const course=textInput('course',a.course,120),instructor=textInput('instructor',a.instructor,120),location=textInput('location',a.location,140);
   const scheduleNote=textInput('scheduleNote',a.scheduleNote??'',200);
   const existingCourses=[...new Set(tv.blocks.filter(x=>x.assignment?.course&&x.assignment.status==='confirmed').map(x=>x.assignment.course))];
   const choices=el('select',{'aria-label':'Choose existing enrolled course'},[el('option',{value:'',text:'Enter or keep a course below'}),...existingCourses.map(value=>el('option',{value,text:value}))]);
   choices.value='';
   const additional=el('input',{type:'checkbox',checked:a.separateSection===true});
   const starts=el('input',{type:'time',value:a.start}),ends=el('input',{type:'time',value:a.end});
   const chosen=labels.map((label,i)=>{const input=el('input',{type:'checkbox',checked:a.days.includes(i+1)});return {input,node:el('label',{className:'st-event-toggle'},[input,el('span',{text:label})])};});
   const status=el('select',{},[el('option',{text:'Confirmed enrollment',value:'confirmed'}),el('option',{text:'Enrollment unconfirmed',value:'unknown'})]);status.value=a.status;
   const schedule=el('select',{},[el('option',{text:'Confirmed weekdays / times',value:'confirmed'}),el('option',{text:'Partially confirmed timing',value:'partial'}),el('option',{text:'Timing not yet verified',value:'unknown'})]);schedule.value=a.scheduleStatus;
   choices.onchange=()=>{if(!choices.value)return;const src=tv.blocks.find(x=>x.assignment?.course===choices.value)?.assignment;course.value=choices.value;if(src){instructor.value=src.instructor;location.value=src.location;status.value=src.status;}};
   const useSlot=b.reference?button('Use reference block days and hours',()=>{for(const [i,x] of chosen.entries())x.input.checked=b.reference.days.includes(i+1);starts.value=b.reference.start;ends.value=b.reference.end;schedule.value='confirmed';scheduleNote.value='';}):null;
   const form=el('form',{className:'st-event-form'});
   const submit=el('button',{type:'submit',className:'st-event-action st-event-primary',text:'Save recurring block'});
   const send=async assignment=>run(async()=>{await save({term:tv.term,character:tv.person.id,blockId:b.blockId,assignment},s);resetPane();},'Timetable updated.');
   form.append(el('h3',{text:b.label+' · '+tv.person.name}),el('p',{className:'st-event-help',text:'Changes repeat on the selected weekdays for this term only. Regular instruction excludes weekends and closures; use Events for weekend or one-time exceptions.'}),...(existingCourses.length?[field('Assign an existing enrolled course (optional)',choices,'By default, this moves the course from its previous block at save.')]:[]),field('Course (blank = unassigned)',course,'Choose above or enter a new course.'),
    field('Enrollment status',status),el('fieldset',{},[el('legend',{text:'Weekly days'}),...chosen.map(x=>x.node)]),
    el('div',{className:'st-event-dates'},[field('Start (optional)',starts),field('End (optional)',ends)]),...(useSlot?[useSlot]:[]),field('Timing status',schedule),field('Timing note (optional)',scheduleNote), el('label',{className:'st-event-toggle'},[additional,el('span',{text:'Keep as an additional distinct course meeting (do not move existing block)'})]),
    field('Instructor (optional)',instructor),field('Location (optional)',location),
    el('div',{className:'st-event-form-actions'},[submit,button('Remove assignment',()=>void send(null)),button('Back',resetPane)]));
   form.onsubmit=e=>{e.preventDefault();void send({course:course.value.trim(),days:chosen.map((x,i)=>x.input.checked?i+1:null).filter(Boolean),start:starts.value,end:ends.value,instructor:instructor.value.trim(),location:location.value.trim(),status:status.value,scheduleStatus:schedule.value,scheduleNote:scheduleNote.value.trim(),separateSection:additional.checked,source:'Player-approved recurring schedule edit.'});};
   editor={element:form,submit,scope:s.scopeKey,revision:s.revisionKey,version:s.editorVersion};onEditing(true);rerender();
  }
 }
 return {render,reset,isEditing:()=>!!editor};
}

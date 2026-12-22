import {getRequestHeaders} from '/script.js';
import {getCurrentUserHandle,accountsEnabled,currentUser} from '/scripts/user.js';
import {nativeWorldInfoRequest} from './lorebook-state-034.mjs';
import {artworkChoices,sceneArtwork,outfitSource,makeArtworkStore} from './artwork-store-038.mjs';
const store=makeArtworkStore({request:nativeWorldInfoRequest(getRequestHeaders),
 digest:async scope=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope))),x=>x.toString(16).padStart(2,'0')).join(''),uuid:()=>crypto.randomUUID()});
export function mountArtwork({ctx,getScope,onChange}){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const action=(label,fn)=>{const b=el('button',label);b.type='button';b.className='menu_button';b.onclick=fn;return b;};
 const button=action('Artwork',open);button.id='st-lab-artwork';button.setAttribute('aria-haspopup','dialog');
 const dialog=el('dialog'),header=el('header'),message=el('p'),body=el('div');
 dialog.id='st-lab-artwork-dialog';dialog.setAttribute('aria-label','Artwork');message.setAttribute('role','status');
 header.append(el('h2','Artwork'),action('Close',()=>{if(!busy)dialog.close();}));dialog.append(header,message,body);document.body.append(dialog);
 let key=null,value=null,ticket=0,busy=false,base=null,scene=null,sceneScope=null,lastFrames=[],automaticFrames=[],autoOutfits={};
 let cachedChoices=null;
 function scope(){
  const c=ctx(),setting=getScope(c);
  if(!c?.chatId||c.groupId||!setting?.cast?.length||(accountsEnabled&&!currentUser))return null;
  const avatar=c.characters?.[c.characterId]?.avatar;
  if(!avatar)return null;
  if(!cachedChoices||cachedChoices.cast!==setting.cast||cachedChoices.backgrounds!==setting.backgrounds||cachedChoices.rules!==setting.sceneOutfits)
   cachedChoices={cast:setting.cast,backgrounds:setting.backgrounds,rules:setting.sceneOutfits,choices:artworkChoices(setting)};
  return {key:JSON.stringify([getCurrentUserHandle(),c.chatId,avatar]),setting,choices:cachedChoices.choices};
 }
 function current(){const s=scope();return s&&s.key===key&&s.key===sceneScope&&value?sceneArtwork(value,scene?.id,s.choices):{background:'',outfits:{}};}
 function place(){
  const s=scope(),anchor=document.querySelector('#st-lab-threads')??document.querySelector('#st-lab-events')??document.querySelector('#st-lab-lore')??document.querySelector('#st-lab-director-note');
  if(!s||!anchor?.isConnected){button.remove();return;}
  if(button.previousElementSibling!==anchor)anchor.after(button);
  button.disabled=!scene||s.key!==sceneScope;button.title=button.disabled?'Artwork needs a selected dated scene.':'Correct artwork for the current scene.';
  const correction=current();const active=!!correction.background||Object.keys(correction.outfits).length>0||!!correction.stage;
  const label=active?'Artwork · Corrected':'Artwork';
  if(button.textContent!==label)button.textContent=label;
 }
 async function load(s){
  const n=++ticket;
  try{const result=await store.read(s.key);if(n!==ticket||scope()?.key!==s.key)return null;value=result;return result;}
  catch(e){if(n===ticket&&scope()?.key===s.key){value=null;message.textContent=e.message;}return null;}
  finally{if(n===ticket){place();onChange();}}
 }
 function refresh(){
  const s=scope(),next=s?.key??null;
  if(next!==key){key=next;value=null;scene=null;sceneScope=null;ticket++;if(dialog.open&&!busy)dialog.close();if(s)void load(s);}
  place();
 }
 function select(label,items,chosen){
  const wrap=el('label',label),pick=el('select');pick.append(new Option('Automatic',''),...items.map(([id,name])=>new Option(name,id)));pick.value=chosen??'';wrap.append(pick);return {wrap,pick};
 }
 async function open(){
  if(dialog.open)return;
  refresh();const s=scope();if(!s||!scene||sceneScope!==s.key)return;const anchor=scene;dialog.showModal();body.replaceChildren();message.textContent='Loading saved artwork…';
  const loaded=await load(s);if(!loaded||scope()?.key!==s.key||scene?.id!==anchor.id||!dialog.open){if(dialog.open&&scene?.id!==anchor.id)dialog.close();return;}
  base=loaded;message.textContent='Current scene: '+anchor.place+'. Corrections apply here until the location changes. Automatic artwork resumes in the next scene.';
  const draft=JSON.parse(JSON.stringify(sceneArtwork(base,anchor.id,s.choices)));
  const initialRoster=automaticFrames.map(f=>f.name).slice(0,2);
  const tabs=el('nav'),content=el('div'),footer=el('footer');
  tabs.className='st-artwork-tabs';footer.className='st-artwork-footer';
  let tab='artwork';
  const chooseTab=which=>{tab=which;render();};
  const arts=action('Appearance',()=>chooseTab('artwork')),stage=action('Stage',()=>chooseTab('stage'));
  tabs.append(arts,stage);body.append(tabs,content,footer);
  const ensureStage=()=>draft.stage??={roster:null,expressions:{}};
  const roster=()=>ensureStage().roster??initialRoster;
  const pin=()=>{const r=ensureStage();r.roster??=[...initialRoster];return r.roster;};
  function setOutfit(name,id){if(id)draft.outfits[name]=id;else delete draft.outfits[name];}
  function outfitsFor(name){return [...s.choices.actors.get(name)].map(([id,a])=>[id,a.label]);}
  function expressionsFor(name){const options=s.choices.actors.get(name),candidate=options.get(draft.outfits[name]??autoOutfits[name]??'standard')??options.get('standard');
   return [...new Set(['neutral',...Object.keys(candidate?.poses??{})])].map(p=>[p,p.replaceAll('-',' ').replace(/^./,x=>x.toUpperCase())]);}
  function render(){
   content.replaceChildren();
   arts.setAttribute('aria-pressed',String(tab==='artwork'));stage.setAttribute('aria-pressed',String(tab==='stage'));
   if(tab==='artwork'){
    const bg=select('Background',[...s.choices.backgrounds.entries()],draft.background);bg.pick.onchange=()=>{draft.background=bg.pick.value;};content.append(bg.wrap);
    for(const name of s.choices.actors.keys()){
     const p=select(name+' outfit',outfitsFor(name),draft.outfits[name]);p.pick.onchange=()=>setOutfit(name,p.pick.value);content.append(p.wrap);
    }
   }else{
    const r=ensureStage(),names=roster();
    content.append(el('p',r.roster===null?'Automatic presence · detected characters appear below. Add, remove or move a character to set a manual roster.':'Manual presence · these characters stay on stage until you change the roster or restore automatic staging.'));
    content.append(el('p','Two visible slots. One character is centered; two are ordered left and right.'));
    names.forEach((name,i)=>{
     const card=el('section');card.className='st-artwork-actor';
     const heading=el('h3',(names.length===1?'Center':i===0?'Left':'Right')+' · '+name);
     card.append(heading);
     const p=select(name+' outfit',outfitsFor(name),draft.outfits[name]);p.pick.onchange=()=>{setOutfit(name,p.pick.value);if(!expressionsFor(name).some(([id])=>id===r.expressions[name]))delete r.expressions[name];render();};
     const e=select(name+' expression',expressionsFor(name),r.expressions[name]);
     e.pick.onchange=()=>{if(e.pick.value)r.expressions[name]=e.pick.value;else delete r.expressions[name];};
     const buttons=el('div');
     const left=action('Move left',()=>{const a=pin();[a[i-1],a[i]]=[a[i],a[i-1]];render();});left.disabled=i===0;
     const right=action('Move right',()=>{const a=pin();[a[i+1],a[i]]=[a[i],a[i+1]];render();});right.disabled=i>=names.length-1;
     buttons.append(left,right,action('Remove',()=>{pin().splice(i,1);delete r.expressions[name];render();}));
     card.append(p.wrap,e.wrap,buttons);content.append(card);
    });
    if(names.length<2){const add=select('Add character',[...s.choices.actors.keys()].filter(n=>!names.includes(n)).map(n=>[n,n]),'');
     add.pick.options[0].textContent='Choose a character';const b=action('Add to stage',()=>{if(add.pick.value&&roster().length<2){pin().push(add.pick.value);render();}});content.append(add.wrap,b);}
    else content.append(el('p','Both slots are occupied. Remove a character first to make room.'));
    content.append(action('Restore automatic staging',()=>{delete draft.stage;render();}));
   }
  }
  footer.append(action('Save artwork',()=>void commit(s,anchor,draft)),
   action('Return this scene to Automatic',()=>void commit(s,anchor,{background:'',outfits:{}})));
  render();
 }
 async function commit(s,anchor,updates){
  if(busy||!base||scope()?.key!==s.key||scene?.id!==anchor.id){message.textContent='The scene changed. Reopen Artwork.';return;}busy=true;
  message.textContent='Saving artwork…';
  try{const saved=await store.save(s.key,base.version,anchor.id,updates,s.choices);if(scope()?.key===s.key){value=saved;base=saved;}dialog.close();place();onChange();}
  catch(e){message.textContent=e.message;}finally{busy=false;}
 }
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 const reload=()=>{const s=scope();if(s&&!busy&&!dialog.open)void load(s);};
 window.addEventListener('focus',reload);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)reload();});
 return {refresh,place,setScene(next){const s=scope(),wanted=s?.key??null;if(wanted!==sceneScope||next?.id!==scene?.id){scene=next;sceneScope=wanted;if(dialog.open&&!busy)dialog.close();}},background(automatic){const chosen=current().background;return chosen?[chosen,...automatic.filter(x=>x!==chosen)]:automatic;},
   outfit(name,pose,automatic){const s=scope();return s?outfitSource(s.choices,current(),name,pose,automatic):automatic;},stage:()=>current().stage??null,setFrames(frames,outfits,automatic=frames){lastFrames=frames;automaticFrames=automatic;autoOutfits=outfits;},stamp:()=>JSON.stringify(current())};
}

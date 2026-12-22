import {getRequestHeaders} from '/script.js';
import {getCurrentUserHandle,accountsEnabled,currentUser} from '/scripts/user.js';
import {nativeWorldInfoRequest} from './lorebook-state-034.mjs';
import {artworkChoices,sceneArtwork,outfitSource,makeArtworkStore} from './artwork-store-037.mjs';
const store=makeArtworkStore({request:nativeWorldInfoRequest(getRequestHeaders),
 digest:async scope=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope))),x=>x.toString(16).padStart(2,'0')).join(''),uuid:()=>crypto.randomUUID()});
export function mountArtwork({ctx,getScope,onChange}){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const action=(label,fn)=>{const b=el('button',label);b.type='button';b.className='menu_button';b.onclick=fn;return b;};
 const button=action('Artwork',open);button.id='st-lab-artwork';button.setAttribute('aria-haspopup','dialog');
 const dialog=el('dialog'),header=el('header'),message=el('p'),body=el('div');
 dialog.id='st-lab-artwork-dialog';dialog.setAttribute('aria-label','Artwork');message.setAttribute('role','status');
 header.append(el('h2','Artwork'),action('Close',()=>{if(!busy)dialog.close();}));dialog.append(header,message,body);document.body.append(dialog);
 let key=null,value=null,ticket=0,busy=false,base=null,scene=null,sceneScope=null;
 function scope(){
  const c=ctx(),setting=getScope(c);
  if(!c?.chatId||c.groupId||!setting?.cast?.length||(accountsEnabled&&!currentUser))return null;
  const avatar=c.characters?.[c.characterId]?.avatar;
  if(!avatar)return null;
  return {key:JSON.stringify([getCurrentUserHandle(),c.chatId,avatar]),setting,choices:artworkChoices(setting)};
 }
 function current(){const s=scope();return s&&s.key===key&&s.key===sceneScope&&value?sceneArtwork(value,scene?.id,s.choices):{background:'',outfits:{}};}
 function place(){
  const s=scope(),anchor=document.querySelector('#st-lab-threads')??document.querySelector('#st-lab-events')??document.querySelector('#st-lab-lore')??document.querySelector('#st-lab-director-note');
  if(!s||!anchor?.isConnected){button.remove();return;}
  if(button.previousElementSibling!==anchor)anchor.after(button);
  button.disabled=!scene||s.key!==sceneScope;button.title=button.disabled?'Artwork needs a selected dated scene.':'Correct artwork for the current scene.';
  const active=!!current().background||Object.keys(current().outfits).length>0;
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
  const selected=sceneArtwork(base,anchor.id,s.choices),bg=select('Background',[...s.choices.backgrounds.entries()],selected.background);
  body.append(bg.wrap);
  const picks=new Map();
  for(const [name,options] of s.choices.actors){
   const p=select(name+' outfit',[...options].map(([id,a])=>[id,a.label]),selected.outfits[name]);picks.set(name,p.pick);body.append(p.wrap);
  }
  body.append(action('Save artwork',()=>void commit(s,anchor,{background:bg.pick.value,outfits:Object.fromEntries([...picks].filter(([,p])=>p.value).map(([n,p])=>[n,p.value]))})),
   action('Return this scene to Automatic',()=>void commit(s,anchor,{background:'',outfits:{}})));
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
   outfit(name,pose,automatic){const s=scope();return s?outfitSource(s.choices,current(),name,pose,automatic):automatic;},stamp:()=>JSON.stringify(current())};
}

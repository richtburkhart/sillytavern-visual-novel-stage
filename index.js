import { visualState } from './stage-core.js';
const ID='st-lab-vn-stage';
const KEY='stLabVnStage.config.v1';
let config={}, manual=null, lastScope='', signature='', installed=false;
const root=document.createElement('div');root.id=ID;root.hidden=true;
root.setAttribute('aria-hidden','true');
const ctx=()=>window.SillyTavern?.getContext?.();
const pathOk=s=>typeof s==='string'&&/^\/user\/images\/(?:[\p{L}\p{N}_ %.-]+\/)*[\p{L}\p{N}_ %.-]+\.(?:webp|png)$/iu.test(s)&&!s.split('/').some(x=>x==='..'||/%2e|%2f|%5c/i.test(x));
function validate(x){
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
try { config=validate(JSON.parse(localStorage.getItem(KEY)??'null')); } catch {}
function sync() {
  const c=ctx(), avatar=c?.characters?.[c?.characterId]?.avatar??'';
  const scope=String(c?.chatId??'')+'\0'+avatar;
  if(scope!==lastScope){manual=null;lastScope=scope;}
  const valid=c?.chatId===config.chat&&avatar===config.narratorAvatar&&document.body.classList.contains('waifuMode');
  const v=valid?(manual?{active:manual,cast:[manual]}:config.auto?visualState(c.chat??[],config.cast??[],config.max):null):null;
  const next=JSON.stringify(v);
  if(next!==signature){
    signature=next;root.replaceChildren();
    for(const name of v?.cast??[]){
      const sprite=config.cast.find(x=>x.name===name);
      if(!sprite)continue;
      const im=document.createElement('img');im.alt='';im.src=sprite.src;
      im.className=name===v.active?'active':'secondary';
      im.addEventListener('error',()=>{im.remove();if(!root.childElementCount)root.hidden=true;},{once:true});
      root.append(im);
    }
  }
  root.hidden=!valid||!root.childElementCount;
}
function panel(){
  const host=document.querySelector('#extensions_settings2');
  if(!host||document.getElementById(ID+'-settings'))return;
  const el=document.createElement('details');el.id=ID+'-settings';
  const summary=document.createElement('summary');summary.textContent='ST Lab: Visual Novel Stage';
  const status=document.createElement('div');status.setAttribute('aria-live','polite');
  const cfg=document.createElement('textarea');cfg.rows=8;cfg.style.width='100%';cfg.setAttribute('aria-label','Visual Novel Stage configuration');
  cfg.value=JSON.stringify(config.chat?config:{chat:ctx()?.chatId??'',narratorAvatar:ctx()?.characters?.[ctx()?.characterId]?.avatar??'',auto:false,max:1,cast:[]},null,2);
  const chooser=document.createElement('select');chooser.setAttribute('aria-label','Preview sprite');
  const choices=()=>chooser.replaceChildren(new Option('Follow stage setting',''),...(config.cast??[]).map(x=>new Option(x.name,x.name)));
  choices();chooser.onchange=()=>{manual=chooser.value||null;signature='';sync();};
  const save=document.createElement('button');save.type='button';save.textContent='Save stage on this browser';
  save.onclick=()=>{try{
    const next=validate(JSON.parse(cfg.value));localStorage.setItem(KEY,JSON.stringify(next));
    config=next;manual=null;signature='';choices();sync();status.textContent='Saved locally. Chat and narrator were not changed.';
  }catch(e){status.textContent=e.message;}};
  const reset=document.createElement('button');reset.type='button';reset.textContent='Clear stage settings';
  reset.onclick=()=>{localStorage.removeItem(KEY);config={};manual=null;cfg.value='{}';choices();sync();status.textContent='Cleared.';};
  el.append(summary,cfg,save,reset,chooser,status);el.style.padding='0.5em';host.append(el);
}
function boot(){
  if(installed)return;
  const c=ctx();
  if(!c?.eventSource||!c?.eventTypes)return;
  installed=true;document.documentElement.append(root);
  const l=()=>requestAnimationFrame(sync);
  for(const key of ['CHAT_CHANGED','MESSAGE_RECEIVED','MESSAGE_SWIPED','MESSAGE_EDITED','MESSAGE_UPDATED','MESSAGE_DELETED','USER_MESSAGE_RENDERED','CHARACTER_MESSAGE_RENDERED','GENERATION_ENDED']){
    if(c.eventTypes[key])c.eventSource.on(c.eventTypes[key],l);
  }
  new MutationObserver(l).observe(document.body,{attributes:true,attributeFilter:['class']});
  panel();sync();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

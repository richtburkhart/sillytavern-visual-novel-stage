export function latestVisualHeader(rows,getHeader,pickText,prefix=null){
 const scan=text=>{let fence='',latest=null;for(const line of text.split(/\r?\n/)){const mark=/^\s*(\x60{3,}|~{3,})/.exec(line)?.[1];if(mark){if(!fence)fence=mark;else if(fence[0]===mark[0]&&mark.length>=fence.length)fence='';continue;}if(!fence){const h=getHeader(line);if(h)latest=h;}}return latest;};
 let i=rows.length-1;
 if(Array.isArray(prefix)&&i>=0&&!rows[i]?.is_user&&!rows[i]?.is_system){const h=scan(prefix.join('\n'));if(h)return h;i--;}
 for(;i>=0;i--){const r=rows[i];if(!r||r.is_user||r.is_system)continue;const h=scan(pickText(r));if(h)return h;}
 return null;
}
const locKey=s=>String(s??'').normalize('NFKC').replace(/&gt;|›|→|»/gi,'>').replace(/[’‘]/g,"'").split('>').map(x=>x.trim().replace(/^the\s+/i,'').replace(/[.\s]+$/u,'').replace(/\s+/g,' ').toLowerCase()).filter(Boolean).join(' > ');
function safePath(value){
 if(typeof value!=='string'||!value.startsWith('/')||value.includes('?')||value.includes('#'))return false;
 const parts=value.split('/');
 if(!((parts[1]==='backgrounds'&&parts.length===3)||(parts[1]==='user'&&parts[2]==='images'&&parts.length>=4)))return false;
 if(!/\.(?:jpg|jpeg|png|webp|avif)$/i.test(parts.at(-1)))return false;
 try{return parts.slice(1).every(p=>p&&/^[\p{L}\p{N} _().’'\-—]+$/u.test(decodeURIComponent(p))&&!['.','..'].includes(decodeURIComponent(p)));}catch{return false;}
}
export function compileSceneBackgrounds(config){
 if(!config||!Array.isArray(config.locations)||config.locations.length>250)throw Error('Expected up to 250 scene-background locations.');
 const map=new Map(),aliases=new Map(),parents=new Map();
 for(const record of config.locations){
  const key=locKey(record?.location);
  if(!key||key.length>180||map.has(key)||!safePath(record?.src))throw Error('Invalid or duplicate scene background.');
  map.set(key,record.src);
  const names=record.aliases??[];
  if(!Array.isArray(names)||names.length>16)throw Error('Too many background aliases.');
  for(const n of names){if(typeof n!=='string')throw Error('Invalid background alias.');const k=locKey(n);if(!k||k.length>180)throw Error('Invalid background alias.');if(k===key)continue;if(aliases.has(k)&&aliases.get(k)!==key)throw Error('Ambiguous background alias.');aliases.set(k,key);}
 }
 for(const [k,t] of aliases)if(map.has(k)&&k!==t)throw Error('Alias conflicts with canonical location.');
 if(config.parents!=null&&(!Array.isArray(config.parents)||config.parents.length>250))throw Error('Invalid scene background parent list.');
 for(const p of config.parents??[]){const k=locKey(p?.location),t=locKey(p?.parent);if(!k||!t||k===t||k.length>180||t.length>180||parents.has(k))throw Error('Invalid scene background parent.');parents.set(k,t);}
 // The phrase index contains configured location and parent keys only. It
 // never reads prose, lore, or filenames to guess at an unknown location.
 const phrases=[...new Set([...map.keys(),...aliases.keys(),...parents.keys()])].map(key=>({key,segments:key.split(' > ').map(words)}));
 // Optional final presentation fallbacks are separate from real location
 // mappings. They cannot outrank a named location or explicit ancestor.
 if(config.fallbacks!=null&&(!Array.isArray(config.fallbacks)||config.fallbacks.length>30))throw Error('Invalid generic background fallback list.');
 const terms=(arr,max,required)=>{if(!Array.isArray(arr)||arr.length>max||(required&&!arr.length))throw Error('Invalid generic background fallback terms.');return arr.map(v=>{if(typeof v!=='string'||v.length>80||locKey(v).includes('>')||!words(locKey(v)).length)throw Error('Invalid generic background fallback term.');return words(locKey(v));});};
 const fallbacks=(config.fallbacks??[]).map(r=>{const region=locKey(r?.region),target=locKey(r?.target);if(!region||region.includes('>')||region.length>180||!(map.has(target)||aliases.has(target)))throw Error('Generic fallback needs one root region and a mapped target.');return {region,target,terms:terms(r.terms,24,true),unless:terms(r.unless??[],24,false)};});
 return {map,aliases,parents,phrases,fallbacks};
}
// Match complete word sequences, not raw substrings. An established place
// named inside a qualified header segment (e.g. "North Hall entrance")
// can use that place's verified art without requiring an alias per phrasing.
const words=s=>String(s).normalize('NFKC').match(/[\p{L}\p{N}]+/gu)??[];
const containsWords=(hay,needle)=>needle.length>0&&needle.length<=hay.length&&hay.some((_,i)=>needle.every((x,j)=>hay[i+j]===x));
export function sceneBackgroundCandidates(place,compiled){
 const {map,aliases,parents,phrases,fallbacks}=compiled??{};if(!map||!aliases)return [];
 const parts=locKey(place).split(' > ').filter(Boolean),output=[];
 const original=parts.slice();
 function find(k){
  const seen=new Set(),sources=[];
  for(let n=k;n&&!seen.has(n);n=parents.get(n)??parents.get(aliases.get(n))){
   seen.add(n);const src=map.get(n)||map.get(aliases.get(n));if(src&&!sources.includes(src))sources.push(src);
  }
  return sources;
 }
 const offer=k=>{const srcs=find(k);for(const src of srcs)if(!output.includes(src))output.push(src);return srcs.length>0;};
 // Resolve the deepest location before ever falling back to an ancestor.
 // At each depth, exact full/suffix paths and explicit short aliases outrank
 // qualified phrases. An exact parent mapping also remains authoritative.
 while(parts.length){
  // The last remaining root typically maps broad campus art. Only use a
  // configured generic room proxy in that gap, when no more-specific
  // accepted-header mapping or ancestor exists.
  if(parts.length===1&&original.length>1&&!output.length){
   const leaf=words(original.at(-1)),hits=(fallbacks??[]).filter(r=>r.region===original[0]&&r.terms.some(t=>containsWords(leaf,t))&&!r.unless.some(t=>containsWords(leaf,t)));
   if(hits.length&&new Set(hits.map(r=>find(r.target)[0])).size===1)for(const r of hits)offer(r.target);
  }
  let exact=false;
  for(let i=0;i<parts.length;i++)exact=offer(parts.slice(i).join(' > '))||exact;
  const leaf=parts.at(-1),broad=leaf.split(',')[0].trim();
  if(!exact&&leaf!==broad){for(let i=0;i<parts.length;i++)exact=offer([...parts.slice(i,-1),broad].join(' > '))||exact;}
  if(!exact){
   const locationWords=parts.map(words),hits=[];
   for(const candidate of phrases??[]){
    const depth=candidate.segments.length;if(depth>parts.length)continue;
    // A multi-part mapping must match a contiguous path suffix. This
    // prevents a room alias from a different mapped building being chosen.
    const offset=parts.length-depth;
    if(!candidate.segments.every((part,i)=>containsWords(locationWords[offset+i],part)))continue;
    const srcs=find(candidate.key);if(!srcs.length)continue;
    hits.push({key:candidate.key,src:srcs[0],depth,weight:candidate.segments.flat().length});
   }
   hits.sort((a,b)=>b.depth-a.depth||b.weight-a.weight);
   if(hits.length){
    // Equally-specific competing destinations are ambiguous: use a known
    // ancestor rather than silently selecting an arbitrary location.
    const top=hits.filter(x=>x.depth===hits[0].depth&&x.weight===hits[0].weight);
    if(new Set(top.map(x=>x.src)).size===1)for(const x of top)offer(x.key);
   }
  }
  parts.pop();
 }
 return output;
}
export function sceneBackdrop(){
 let stamp='',serial=0,live=null,pending=null,previousHost=null;
 return candidates=>{
  const host=document.getElementById('bg1');
  if(!host)return;
  const signature=JSON.stringify(candidates);
  if(signature===stamp&&host===previousHost&&(!live||live.parentNode===host))return;
  stamp=signature;previousHost=host;
  const turn=++serial;pending=null;
  const fade=node=>{if(!node)return;node.classList.remove('st-lab-bg-visible');setTimeout(()=>node.remove(),210);};
  const reset=()=>{const old=live;live=null;fade(old);};
  const next=index=>{
   if(turn!==serial)return;
   const src=candidates[index];
   if(!src){reset();return;}
   if(live?.dataset.src===src&&live.parentNode===host)return;
   const load=new Image();pending=load;load.alt='';load.decoding='async';load.setAttribute('aria-hidden','true');
   load.onload=()=>{
    if(turn!==serial||pending!==load||!host.isConnected)return;
    pending=null;const before=live;live=load;
    load.dataset.src=src;load.className='st-lab-scene-bg';host.append(load);void load.offsetWidth;
    requestAnimationFrame(()=>{if(live===load){load.classList.add('st-lab-bg-visible');}else{load.remove();}fade(before);});
   };
   load.onerror=()=>{if(turn===serial&&pending===load){pending=null;next(index+1);}};
   load.src=src;
  };
  next(0);
 };
}

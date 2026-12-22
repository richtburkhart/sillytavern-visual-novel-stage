const slot='st-lab-artwork-v1';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const empty=scope=>({schema:2,scope,version:null,scenes:{}});
export function artworkChoices(setting){
 const backgrounds=new Map(),actors=new Map();
 for(const row of setting?.backgrounds?.locations??[]) backgrounds.set(row.src,row.location);
 for(const a of setting?.cast??[]) actors.set(a.name,new Map([['standard',{label:'Standard outfit',src:a.src,poses:a.poses}]]));
 for(const rule of setting?.sceneOutfits??[]) for(const [name,a] of Object.entries(rule.actors)){
  if(!actors.has(name))continue;
  const label=a.label??(rule.locations.some(l=>/ball/i.test(l))?'Starlight Ball formalwear':rule.locations.join(' / '));
  actors.get(name).set(a.src,{...a,label});
 }
 return {backgrounds,actors};
}
export function validArtwork(value,choices){
 const background=choices.backgrounds.has(value?.background)?value.background:'';
 const outfits=Object.fromEntries(Object.entries(value?.outfits??{}).filter(([n,id])=>choices.actors.get(n)?.has(id)));
 const roster=Array.isArray(value?.stage?.roster)?[...new Set(value.stage.roster.filter(n=>choices.actors.has(n)))].slice(0,2):null;
 const expressions=Object.fromEntries(Object.entries(value?.stage?.expressions??{}).filter(([n,pose])=>typeof pose==='string'&&(pose==='neutral'||[...(choices.actors.get(n)?.values()??[])].some(a=>Object.hasOwn(a.poses??{},pose)))&&choices.actors.has(n)));
 return {background,outfits,...(roster!==null||Object.keys(expressions).length?{stage:{roster,expressions}}:{})};
}
export function sceneArtwork(value,scene,choices){return validArtwork(value?.schema===2&&scene?value.scenes?.[scene]:null,choices);}
export function outfitSource(choices,overrides,name,pose,automatic){
 const selected=choices.actors.get(name)?.get(overrides?.outfits?.[name]);
 if(!selected)return automatic;
 const fallback={'suppressed-amusement':'amusement',teasing:'amusement',disapproval:'annoyance'}[pose];
 return selected.poses?.[pose]??selected.poses?.[fallback]??selected.src;
}
export function makeArtworkStore({request,digest,uuid}){
 const name=async key=>'ST-Lab-Private-Artwork-'+await digest(key);
 const busy=new Set();
 const validRecord=value=>value&&typeof value.background==='string'&&value.outfits&&typeof value.outfits==='object'&&!Array.isArray(value.outfits)&&Object.values(value.outfits).every(v=>typeof v==='string');
 const check=(value,scope)=>{
  if(!value||value.scope!==scope||typeof value.version!=='string'||!value.version||JSON.stringify(value).length>500000)throw Error('Artwork storage is invalid; no changes made.');
  const legacy=value.schema===1&&validRecord(value);
  const sceneData=value.schema===2&&value.scenes&&typeof value.scenes==='object'&&!Array.isArray(value.scenes)&&Object.entries(value.scenes).every(([k,v])=>/^\d+:\d+:\d+:\d+-[0-9a-f]+-[0-9a-f]+$/.test(k)&&validRecord(v));
  if(!legacy&&!sceneData)throw Error('Artwork storage is invalid; no changes made.');
  return value;
 };
 async function readNamed(book,scope,missing=true){
  const data=await request('get',{name:book});
  if(data?.extensions?.[slot]&&data.entries&&Object.keys(data.entries).length===0)return check(data.extensions[slot],scope);
  if(missing&&equal(data,{entries:{}})){
   const list=await request('list',{});
   if(Array.isArray(list)&&!list.some(r=>r.file_id===book))return empty(scope);
  }
  throw Error('Could not verify private artwork storage.');
 }
 async function write(book,value){
  const result=await request('edit',{name:book,data:{entries:{},extensions:{[slot]:value}}});
  if(result?.ok!==true||!equal(await readNamed(book,value.scope,false),value))throw Error('Server did not confirm artwork save.');
 }
 const read=async scope=>readNamed(await name(scope),scope);
 async function save(scope,version,scene,updates,choices){
  if(busy.has(scope))throw Error('An artwork save is already running.');
  busy.add(scope);
  try{
   const book=await name(scope),before=await readNamed(book,scope);
   if(before.version!==version)throw Error('Artwork changed on another device. Reopen Artwork.');
   if(!scene)throw Error('No dated location is selected.');
   const corrected=validArtwork(updates,choices),scenes={...(before.schema===2?before.scenes:{})};
   if(equal(sceneArtwork(before,scene,choices),corrected))return before;
   if(corrected.background||Object.keys(corrected.outfits).length||corrected.stage)scenes[scene]=corrected;else delete scenes[scene];
   const next=check({schema:2,scope,version:uuid(),scenes},scope);
   if(before.version!==null){await readNamed(book+'-Backup',scope);await write(book+'-Backup',before);}
   if(!equal(before,await readNamed(book,scope)))throw Error('Artwork changed while backing up. Reopen Artwork.');
   await write(book,next);return next;
  }finally{busy.delete(scope);}
 }
 return {read,save,backup:async scope=>readNamed((await name(scope))+'-Backup',scope,false)};
}

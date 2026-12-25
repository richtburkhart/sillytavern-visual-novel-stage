// Data-only SillyTavern World Info files; do not attach or activate them.
const slot = 'st-lab-playthrough-state-v1';
const describe = x => JSON.stringify(x);
const copy = x => JSON.parse(describe(x));
const fail = message => { throw new Error(message); };

export function makeLorebookState({request, digest, uuid, validate, maxBytes=1500000}) {
 const busy = new Set();
 const empty = scope => ({schema:1,scope,version:null,events:[],threads:[]});
 const bookName = async scope => 'ST-Lab-Private-State-' + await digest(scope);
 function check(state, scope) {
   if (!state || state.schema !== 1 || state.scope !== scope ||
       typeof state.version !== 'string' || !state.version ||
       !Array.isArray(state.events) || !Array.isArray(state.threads) ||
       new TextEncoder().encode(describe(state)).length > maxBytes) {
      fail('Invalid or oversized playthrough state. No changes saved.');
   }
   validate?.(state);
   return state;
 }
 async function readNamed(name,scope,{missing=false}={}) {
   const data=await request('get',{name});
   if (data?.extensions?.[slot] && data.entries && Object.keys(data.entries).length===0)
     return check(data.extensions[slot],scope);
   if (missing && describe(data)==='{"entries":{}}') {
      const books=await request('list',{});
      if (!Array.isArray(books)) fail('Could not verify storage.');
      if (!books.some(book => book.file_id===name)) return empty(scope);
   }
   fail('Storage book is missing, invalid, or has lore entries. No changes saved.');
 }
 async function write(name,state) {
   const data={entries:{},extensions:{[slot]:state}};
   const result=await request('edit',{name,data});
   if(result?.ok!==true) fail('Server did not confirm the save.');
   const actual=await readNamed(name,state.scope);
   if(describe(actual)!==describe(state)) fail('The saved data changed. Reopen the editor.');
 }
 async function read(scope) {
    if(typeof scope!=='string'||!scope)fail('Playthrough is not selected.');
    return readNamed(await bookName(scope),scope,{missing:true});
 }
 async function save(scope,baseVersion,edit,{preserveBackup=false}={}){
    const name=await bookName(scope), bak=name+'-Backup';
    if(busy.has(scope)) fail('A save is already in progress.');
    busy.add(scope);
    try{
      const before=await readNamed(name,scope,{missing:true});
      if(before.version!==baseVersion)fail('The server has a newer edit. Reopen the editor.');
      const change=edit(copy(before));
      if(!change||typeof change!=='object')fail('No state to save.');
      const candidate=check({...change,scope,schema:1,version:uuid()},scope);
      if(describe(before.events)===describe(candidate.events) &&
         describe(before.threads)===describe(candidate.threads) && describe(before.proposals??[])===describe(candidate.proposals??[]) && describe(before.timetable??[])===describe(candidate.timetable??[]) && describe(before.cycles??[])===describe(candidate.cycles??[]) && (before.discoveryEnabled===true)===(candidate.discoveryEnabled===true))return before;
      if(before.version!==null&&!preserveBackup){
        await readNamed(bak,scope,{missing:true}); // Do not replace malformed or conflicting books.
        await write(bak,before);
      }
      const latest=await readNamed(name,scope,{missing:true});
      if(describe(latest)!==describe(before))fail('The server changed during backup. Reopen the editor.');
      await write(name,candidate);
      return candidate;
    }finally{busy.delete(scope);}
 }
 return {read,save,async backup(scope){return readNamed((await bookName(scope))+'-Backup',scope);},
   async restore(scope,baseVersion,source){const valid=check(source,scope);return save(scope,baseVersion,current=>({...copy(valid),cycles:[...new Set([...(valid.cycles??[]),...(current.cycles??[])])]}));}};
}

export function nativeWorldInfoRequest(getHeaders, fetchImpl=fetch){
 return async (verb, body)=>{
  if(!['get','list','edit'].includes(verb))fail('Unsupported storage call.');
  const r=await fetchImpl('/api/worldinfo/'+verb,{method:'POST',headers:getHeaders(),body:JSON.stringify(body),cache:'no-store'});
  if(!r.ok)fail('Server storage request failed ('+r.status+').');
  return r.json();
 };
}

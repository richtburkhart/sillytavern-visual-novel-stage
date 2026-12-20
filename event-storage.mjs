// Private browser-local IndexedDB avoids touching SillyTavern's chat and settings saves.
// Individual read/write transactions merge against the latest ledger on this browser.
let dbPromise;
function database(){
 return dbPromise??=new Promise((resolve,reject)=>{
  const req=indexedDB.open('st-lab-story-events-v1',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('playthroughs');
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();dbPromise=null;};resolve(db);};
  req.onerror=()=>{dbPromise=null;reject(req.error??Error('Events storage could not open.'));};
  req.onblocked=()=>{dbPromise=null;reject(Error('Close the other tab to open Events storage.'));};
 });
}
export async function eventsTransaction(scope,edit=null){
 const db=await database();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('playthroughs',edit?'readwrite':'readonly');
  let current,reason;
  tx.oncomplete=()=>resolve(current);
  tx.onabort=()=>reject(reason??tx.error??Error('Events were not saved.'));
  tx.onerror=()=>{};
  const store=tx.objectStore('playthroughs'),req=store.get(scope);
  req.onsuccess=()=>{
   try{
    current=req.result??[];
    if(!Array.isArray(current))throw Error('Events storage has an unexpected format.');
    if(edit){current=edit(current);store.put(current,scope);}
   }catch(e){reason=e;tx.abort();}
  };
 });
}
export function mergeExport(local, incoming, {normalize,limit=2500}){
 if(!Array.isArray(incoming)||incoming.length>limit)throw Error('Invalid or oversized Events backup.');
 const imported=incoming.map(normalize);
 const group=rows=>{const g=new Map();for(const x of rows){if(!g.has(x.id))g.set(x.id,[]);g.get(x.id).push(x);}return g;};
 const source=group(imported),dest=group(local);
 const skip=new Map();
 for(const [id,versions] of source){
  const exist=dest.get(id)??[];
  for(let i=0;i<Math.min(exist.length,versions.length);i++){
   if(JSON.stringify(versions[i])!==JSON.stringify(exist[i]))throw Error('This backup and browser have conflicting edits. Keep both copies rather than replacing either timeline.');
  }
  skip.set(id,Math.min(exist.length,versions.length));
 }
 const add=imported.filter(x=>{const s=skip.get(x.id);if(s>0){skip.set(x.id,s-1);return false;}return true;});
 if(local.length+add.length>limit)throw Error('This calendar has too many revisions to import.');
 return [...local,...add];
}

// Display-only scene identity. No clock simulation, lore activation, or chat mutation.
export const placeKey=text=>String(text??'').normalize('NFKC').replace(/&gt;|›|→/gi,'>').split('>').map(x=>x.trim().replace(/\s+/g,' ').replace(/^the\s+/i,'').replace(/[.]+$/,'').toLowerCase()).filter(Boolean).join(' > ');
export function fingerprint(text){
 // Two deterministic independent 32-bit hashes, plus text length. No excerpts saved.
 let a=2166136261,b=5381;
 for(let i=0;i<text.length;i++){const n=text.charCodeAt(i);a=Math.imul(a^n,16777619);b=Math.imul(b,33)^n;}
 return [text.length,(a>>>0).toString(16),(b>>>0).toString(16)].join('-');
}
function headers(text,getHeader){
 let fence='',rows=[];
 for(const line of text.split(/\r?\n/)){
  const mark=/^\s*(`{3,}|~{3,})/.exec(line)?.[1];
  if(mark){if(!fence)fence=mark;else if(fence[0]===mark[0]&&mark.length>=fence.length)fence='';continue;}
  if(fence)continue;
  const h=getHeader(line);if(h)rows.push(h);
 }
 return rows;
}
const rowCache=new WeakMap();
export function currentArtworkScene(rows,getHeader,pickText,prefix=null){
 let anchor=null,place='';
 const last=rows.length-1;
 for(let i=0;i<rows.length;i++){
  const row=rows[i];if(!row||row.is_user||row.is_system)continue;
  const accepted=pickText(row);
  let cached=rowCache.get(row);
  if(!cached||cached.text!==accepted||cached.getHeader!==getHeader){cached={text:accepted,getHeader,headers:headers(accepted,getHeader)};rowCache.set(row,cached);}
  const full=cached.headers;
  const visible=i===last&&Array.isArray(prefix)?headers(prefix.join('\n'),getHeader):full;
  // Only consume the exact ordered prefix of accepted headers, never an unselected rendering.
  if(i===last&&Array.isArray(prefix)&&visible.some((h,j)=>h.t!==full[j]?.t||placeKey(h.place)!==placeKey(full[j]?.place)))return null;
  for(const [ordinal,h] of visible.entries()){
   const next=placeKey(h.place);
   if(!next)continue;
   if(next!==place){
    anchor={id:[i,row.swipe_id??0,ordinal,(cached.fingerprint??=fingerprint(accepted))].join(':'),place:h.place,rowIndex:i,ordinal};
    place=next;
   }
  }
 }
 return anchor;
}

// Short revision key, without stringifying the entire historical transcript repeatedly.
const revisions=new WeakMap();
export function timelineKey(rows,pickText,start=0){
 return rows.slice(start).map(row=>{
  if(!row||row.is_user||row.is_system)return '-';
  const text=pickText(row),swipe=row.swipe_id??0;
  let c=revisions.get(row);
  if(!c||c.text!==text||c.swipe!==swipe){c={text,swipe,key:swipe+':'+fingerprint(text)};revisions.set(row,c);}
  return c.key;
 }).join('|');
}
export function scenePassages(rows,scene,prefix,getHeader,selectedBlocks){
 const output=[],start=scene?.rowIndex??0,last=rows.length-1;
 for(let i=start;i<rows.length;i++){
  const row=rows[i];
  if(!row||row.is_user||row.is_system)continue;
  const blocks=i===last&&Array.isArray(prefix)?prefix:selectedBlocks(row).map(b=>b.text);
  let found=!(i===start&&scene),ordinal=0;
  for(const block of blocks){
   if(found){output.push(block);continue;}
   const lines=block.split('\n');
   for(let j=0;j<lines.length;j++){
    if(getHeader(lines[j])&&ordinal++===scene.ordinal){found=true;output.push(lines.slice(j).join('\n'));break;}
   }
  }
 }
 return output;
}

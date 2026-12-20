// Passage-local cues. One reserved HTML control line immediately after its prose.
const KEY='wvAdjacent1';
export const nativePattern=String.raw`/(?:\r?\n)?[ \t]*<!--[ \t]*WVA\b[^\r\n]*|(?:\r?\n)?[ \t]*<(?:!(?:-(?:-(?:[wW](?:[vV][aA]?)?)?)?)?)?$(?![\s\S])/gi`;
const marker=/^[ \t]*<!--[ \t]*WVA[ \t]+([^<>\r\n]{1,180})-->[ \t]*$/;
const action=/^([+-]?)([A-Za-z][\w-]{0,23})(?:\/([a-z][\w-]{0,31}))?$/;
function revision(text){
 // Local change detector, not an authentication mechanism. Two independent
 // non-cryptographic accumulators avoid retaining a second copy of the story.
 let h=2166136261,k=5381;
 for(let i=0;i<text.length;i++){const x=text.charCodeAt(i);h=Math.imul(h^x,16777619);k=Math.imul(k,33)^x;}
 return [text.length,h,k].join(':');
}

export function demux(source,actors){
 if(typeof source!=='string')return null;
 const prose=source.replace(new RegExp(nativePattern.slice(1,-3),'gi'),'');
 if(prose===source)return null;
 const parts=source.split(/\r?\n[ \t]*\r?\n/).filter(x=>x.trim());
 const cleanParts=prose.split(/\r?\n[ \t]*\r?\n/).filter(x=>x.trim());
 const cues=[];
 // A malformed/misplaced marker is still stripped, but cannot shift cue timing.
 if(parts.length!==cleanParts.length||parts.some(x=>/^\s*(?:```|~~~|>)/u.test(x)))return {prose,cues};
 for(let i=0;i<parts.length;i++){
   const lines=parts[i].split(/\r?\n/), m=lines.at(-1).match(marker);
   if(!m||lines.length<2||!lines.slice(0,-1).join('\n').trim())continue;
   const block=lines.slice(0,-1).join('\n');
   if(/<!--[ \t]*WVA\b/i.test(block))continue;
   const fields=m[1].split(','), used=new Set(), actions=[];
   if(fields.length>4)continue;
   for(const field of fields){
     const a=field.trim().match(action);
     if(!a){actions.length=0;break;}
     const [,prefix,id,pose]=a,op=prefix||'~';
     if(!actors.has(id)||used.has(id)||(op==='-'&&pose)||(op==='~'&&!pose)){actions.length=0;break;}
     used.add(id);
     // An unknown expression must not invalidate an otherwise valid entry cue.
     const safePose=pose&&actors.get(id).has(pose)?pose:null;
     if(op==='-'||op==='+'){
       const plain=block.normalize('NFKC').replace(/[_*]/g,'');
       const words=id.replaceAll('_',' ');
       const name=new RegExp('(?<![\\p{L}\\p{N}])'+words+'(?![\\p{L}\\p{N}])','iu');
       if(!name.test(plain))continue;
     }
     if(op==='~'&&!safePose)continue;
     actions.push({op,id,pose:safePose});
   }
   if(actions.length)cues.push({passage:i,actions});
 }
 return {prose,cues};
}
function extrasFor(row,index){
 if(!Array.isArray(row.swipe_info))row.swipe_info=[];
 if(!row.swipe_info[index]||typeof row.swipe_info[index]!=='object')row.swipe_info[index]={send_date:row.send_date};
 return row.swipe_info[index].extra??={};
}
function setCue(target,result){
 if(result.cues.length)target[KEY]={rev:revision(result.prose),cues:result.cues};
 else delete target[KEY];
}
export function clearCue(row){
 if(row.extra)delete row.extra[KEY];
 const i=row.swipe_id, old=row.swipe_info?.[i]?.extra;
 if(old&&row.swipes?.[i]===row.mes)delete old[KEY];
}
export function storeCue(row,result){
 const i=row.swipe_id;
 setCue((row.extra??={}),result);
 if(Array.isArray(row.swipes)&&Number.isInteger(i)&&i>=0&&row.swipes[i]===row.mes)setCue(extrasFor(row,i),result);
}
export function selectedCues(row,actors){
 if(!row)return [];
 const sw=Array.isArray(row.swipes)&&row.swipes.length>0;
 const chosen=sw?row.swipe_info?.[row.swipe_id]?.extra?.[KEY]:row.extra?.[KEY];
 const raw=sw?row.swipes[row.swipe_id]:row.mes;
 if(typeof raw!=='string'||!chosen||raw!==row.mes||chosen.rev!==revision(raw)||!Array.isArray(chosen.cues))return [];
 return chosen.cues.filter(x=>Number.isSafeInteger(x?.passage)&&x.passage>=0&&Array.isArray(x.actions)&&x.actions.length<=4&&x.actions.every(y=>['+','-','~'].includes(y.op)&&actors.has(y.id)&&(!y.pose||actors.get(y.id).has(y.pose))));
}

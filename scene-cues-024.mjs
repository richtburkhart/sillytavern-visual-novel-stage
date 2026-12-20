// Compact presentation footer. Only accepted selected revisions get metadata.
const KEY='wv1';
const START='<!--WV1 ';
const FOOT=/\r?\n[ \t]*\r?\n[ \t]*<!--[ \t]*WV1\b[^\r\n]*(?:\r?\n[ \t]*)*$(?![\s\S])/i;
const RESERVED=/<!--[ \t]*WV1\b[^\r\n]*(?:\r?\n|$)/gi;
const ACTION=/^([+-]?)([A-Za-z][\w-]{0,23})(?:\/([a-z][\w-]{0,31}))?$/;
function revision(text){
 // Local change detector, not an authentication mechanism. Two independent
 // non-cryptographic accumulators avoid retaining a second copy of the story.
 let h=2166136261,k=5381;
 for(let i=0;i<text.length;i++){const x=text.charCodeAt(i);h=Math.imul(h^x,16777619);k=Math.imul(k,33)^x;}
 return [text.length,h,k].join(':');
}
export function demux(source,actorPoses){
 if(typeof source!=='string')return null;
 const footer=source.match(FOOT), probable=/<!--[ \t]*WV1\b/i.test(source);
 let partial='';
 for(let i=START.length-1;i>=2;i--){
  const candidate=START.slice(0,i);
  if(new RegExp('(?:\\r?\\n){2}'+candidate.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$','i').test(source)){partial=candidate;break;}
 }
 if(!footer&&!probable&&!partial)return null;
 const rawProse=footer?source.slice(0,footer.index):partial?source.slice(0,-partial.length).replace(/(?:\r?\n){2}$/,''):source;
 RESERVED.lastIndex=0;
 const embedded=RESERVED.test(rawProse);
 RESERVED.lastIndex=0;
 const prose=embedded?rawProse.replace(RESERVED,''):rawProse;
 const footerBody=footer?.[0].trim().match(/^<!--[ \t]*WV1[ \t]+([^<>\r\n]{1,384})-->$/);
 const cues=[];
 if(!footerBody||embedded)return {prose,cues};
 const parts=prose.replace(/\r\n?/g,'\n').split(/\n[ \t]*\n/).filter(s=>s.trim());
 if(parts.some(s=>/^\s*(?:```|~~~)/.test(s)))return {prose,cues};
 const seen=new Set(), fields=footerBody[1].trim().split(';');
 if(fields.length>12)return {prose,cues:[]};
 for(const field of fields){
  const m=field.trim().match(/^([1-9]\d?):([\s\S]+)$/);
  if(!m||+m[1]>parts.length||seen.has(+m[1]))return {prose,cues:[]};
  seen.add(+m[1]);
  const entries=m[2].split(','), actions=[], used=new Set();
  if(entries.length>4)return {prose,cues:[]};
  for(const entry of entries){
   const a=entry.trim().match(ACTION);
   if(!a)return {prose,cues:[]};
   const [,prefix,id,pose]=a,op=prefix||'~';
   if(!actorPoses.has(id)||used.has(id)||(op==='-'&&pose)||(op==='~'&&!pose)||(pose&&!actorPoses.get(id).has(pose)))return {prose,cues:[]};
   used.add(id); actions.push({op,id,pose:pose??null});
  }
  cues.push({passage:+m[1]-1,actions});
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

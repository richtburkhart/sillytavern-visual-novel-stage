const nameKey=x=>x.trim().normalize('NFKC').toLocaleLowerCase('en-US');
const dialogue=/^\s*(?:=>\s*)?(?:\*\*([^*:\n]+)\*\*\s*:|\*\*([^*:\n]+):\*\*|([^*:\n]{1,80}):)\s*["“‘']/u;
const metadata=/^\s*(?:\*\*)?(Stage present|Stage enter|Stage exit)\s*:\s*([^\n]+?)\s*(?:\*\*)?\s*$/iu;
export function selectedText(row) {
  if(Array.isArray(row?.swipes)&&row.swipes.length) {
    return Number.isInteger(row.swipe_id)&&typeof row.swipes[row.swipe_id]==='string' ? row.swipes[row.swipe_id] : '';
  }
  return typeof row?.mes==='string' ? row.mes : '';
}
export function visualState(chat,cast,max=1) {
  const allowed=new Map(cast.map(x=>[nameKey(x.name),x.name]));
  const lookup=x=>allowed.get(nameKey(x));
  let scene='', confirmed=null, heard=[], newest=null;
  for(const row of chat) {
    if(row?.is_user||row?.is_system)continue;
    newest=row;
    let turn=[], exits=new Set(), fenced=false;
    for(const line of selectedText(row).split(/\r?\n/)) {
      if(/^\s*(?:```|~~~)/.test(line)){fenced=!fenced;continue;}
      if(fenced)continue;
      // The configured Narrator's dated header: only its location, not its date, resets staging.
      const heading=line.match(/^\s*(?:\*\*)?(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s.+\s\|\s(.+?)\s*(?:\*\*)?\s*$/i);
      if(heading) {
        const location=nameKey(heading[1]);
        if(location!==scene){scene=location;confirmed=null;turn=[];exits=new Set();}
        continue;
      }
      const cue=line.match(metadata);
      if(cue) {
        const values=cue[2].split(/[,;]/).map(x=>lookup(x)).filter(Boolean);
        const tag=cue[1].toLowerCase();
        if(tag==='stage present'){
          // Unknown-only lists clear the stage rather than leaking guesswork.
          confirmed=new Set(values);exits=new Set();turn=[];
        } else if(tag==='stage enter'){
          confirmed ??=new Set(turn);
          for(const x of values){confirmed.add(x);exits.delete(x);}
        } else {
          for(const x of values){confirmed?.delete(x);exits.add(x);}
          turn=turn.filter(x=>!exits.has(x));
        }
        continue;
      }
      const speech=line.match(dialogue);
      if(speech) {
        const who=lookup(speech[1]||speech[2]||speech[3]);
        if(who&&!exits.has(who)&&(!confirmed||confirmed.has(who))){
          turn=turn.filter(x=>x!==who).concat(who);
        }
      }
    }
    heard=turn;
  }
  if(!newest||chat.at(-1)?.is_user)return {active:null,cast:[]};
  const last=heard.at(-1);
  const people=confirmed?[...confirmed]:heard;
  if(!people.length)return {active:null,cast:[]};
  // Unconfirmed scenes: the latest explicitly speaking NPC only, never stale across turns.
  if(!confirmed)return {active:last,cast:last?[last]:[]};
  const order=last?[last,...people.filter(x=>x!==last)]:people;
  return {active:last??people[0],cast:order.slice(0,max)};
}

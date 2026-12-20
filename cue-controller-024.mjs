import { demux, storeCue, clearCue } from './scene-cues-024.mjs';

export const promptKey='st-lab-vn-cues-v1';
export const nativeGuard=Object.freeze({
    scriptName:'VN cue footer — discard before saving',
    findRegex:String.raw`/(?:\r?\n){2}[ \t]*<(?:!(?:-(?:-(?:[wW](?:[vV]1?)?)?)?)?)?$|(?:\r?\n){2}[ \t]*<!--[ \t]*WV1\b[^\r\n]*(?:\r?\n[ \t]*)*$(?![\s\S])|<!--[ \t]*WV1\b[^\r\n]*(?:\r?\n|$)/gi`,
    replaceString:'',placement:[2],trimStrings:[],substituteRegex:0,markdownOnly:false,promptOnly:false,runOnEdit:false,disabled:false,
});
const supported=t=>t===undefined||['normal','swipe','regenerate'].includes(t);
const validId=/^[A-Za-z][\w-]{0,23}$/;
const poses=['neutral','amusement','suppressed-amusement','teasing','embarrassment','disapproval','annoyance','surprise','concern','sadness','anger','relief','joy'];
function cuePrompt(actors){
    const usable=[...actors].filter(([id,keys])=>validId.test(id)&&keys.has('neutral')&&keys.size>1).slice(0,12);
    if(!usable.length)return '';
    const common=poses.filter(p=>usable.every(([,keys])=>keys.has(p)));
    if(common.length<2)return '';
    return 'Visual stage only. For explicit visible changes, optionally add ONE last blank-line-separated footer, e.g. <!--WV1 2:+Actor_A,+Actor_B;3:Actor_A/amusement,Actor_B/disapproval;4:-Actor_B-->. Number blank-line-separated paragraphs from 1, counting the scene header. + enters, - exits, actor/pose updates a present character, even when silent. Do not infer poses. IDs: '+usable.map(([id])=>id).join(',')+'. Poses: '+common.join(',')+'. Omit the footer if unchanged; do not explain it.';
}

export function bindSpriteCues({getContext,getScope,getActorPoses,nativeRegex}){
    const initial=getContext();
    if(!initial?.eventSource||!initial?.eventTypes||!nativeRegex?.getScriptsByType||!nativeRegex?.getRegexedString)return false;
    const events=initial.eventSource,t=initial.eventTypes;
    const signalNames=['GENERATION_AFTER_COMMANDS','STREAM_TOKEN_RECEIVED','MESSAGE_RECEIVED','GENERATION_STOPPED','GENERATION_ENDED','CHAT_CHANGED'];
    if(signalNames.some(x=>!t[x])||typeof events.makeFirst!=='function')return false;
    let pending=null;
    const identity=c=>[c?.chatId,c?.characters?.[c?.characterId]?.avatar,c?.characterId];
    const same=(a,b)=>a&&b&&a.every((x,i)=>x===b[i]);
    function set(c,txt){c?.setExtensionPrompt?.(promptKey,txt,1,1,false,0);}
    function hasGuard(){
        // A real active, character-scoped native rule is required. Do not edit
        // any setting programmatically or inspect model request credentials.
        try{
            const matched=nativeRegex.getScriptsByType(nativeRegex.SCRIPT_TYPES.SCOPED,{allowedOnly:true}).some(s=>s&&!s.disabled&&s.findRegex===nativeGuard.findRegex&&s.replaceString===''&&!s.promptOnly&&!s.markdownOnly&&s.placement?.length===1&&s.placement[0]===2);
            return matched&&['<','<!--W','<!--WV1 2:Actor_A/amusement','<!--WV1 2:Actor_A/amusement-->'].every(payload=>
                nativeRegex.getRegexedString('stage probe\n\n'+payload,nativeRegex.regex_placement.AI_OUTPUT)==='stage probe');
        }catch{return false;}
    }
    function eligible(c,s,type){
        const o=c?.chatCompletionSettings;
        return Boolean(s?.cueMode===true&&s.expressions===true&&!c.groupId&&c.chatId&&c.characters?.[c.characterId]?.avatar&&
            supported(type)&&c.mainApi==='openai'&&o?.stream_openai===true&&o.chat_completion_source==='nanogpt'&&
            /^(?:z-ai\/)?glm-5\.2$/i.test(o.nanogpt_model??''));
    }
    events.makeFirst(t.GENERATION_AFTER_COMMANDS,(type,_options,dryRun)=>{
        const c=getContext(),s=getScope(c);
        set(c,'');
        if(dryRun)return;
        pending=null;
        if(!eligible(c,s,type)||!hasGuard())return;
        const actors=getActorPoses(s);
        const text=cuePrompt(actors);
        if(!text)return;
        pending={key:identity(c),actors,raw:''};
        set(c,text);
    });
    events.makeFirst(t.STREAM_TOKEN_RECEIVED,raw=>{
        if(pending&&same(pending.key,identity(getContext()))&&typeof raw==='string')pending.raw=raw;
    });
    events.makeFirst(t.MESSAGE_RECEIVED,(id,type)=>{
        const c=getContext(),s=getScope(c);
        if(!s?.cueMode||id!==c.chat?.length-1||!['normal','swipe','regenerate','continue','append','appendFinal'].includes(type))return;
        const row=c.chat[id];
        if(!row||row.is_user||row.is_system)return;
        clearCue(row);
        const task=pending;
        pending=null;
        if(!task||!same(task.key,identity(c))||!supported(type)||!hasGuard())return;
        const result=demux(task.raw,task.actors);
        if(!result?.cues.length||result.prose.trimEnd()!==row.mes?.trimEnd())return;
        storeCue(row,{prose:row.mes,cues:result.cues});
    });
    events.makeFirst(t.GENERATION_STOPPED,()=>{pending=null;set(getContext(),'');});
    events.makeFirst(t.CHAT_CHANGED,()=>{pending=null;set(getContext(),'');});
    // 1.19's GENERATION_ENDED is raised before final MESSAGE_RECEIVED during
    // streaming. Clear its prompt but leave the current raw capture until receipt.
    events.makeFirst(t.GENERATION_ENDED,()=>set(getContext(),''));
    return true;
}

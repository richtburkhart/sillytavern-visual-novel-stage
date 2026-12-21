// Uses a user-configured server-side secret through the native profile service.
// Refuse normal NanoGPT/paygo endpoints, presets, alternate models, and proxies.
const base='https://nano-gpt.com/api/subscription/v1';
const model='deepseek/deepseek-v4.1-flash-1017';
export function makeSubscriptionAnalysis(context, getProfileId) {
 const checkConnection=()=>{
   const c=context(), id=getProfileId(), service=c?.ConnectionManagerRequestService;
   if(!id||!service?.getProfile)throw Error('No dedicated thread-analysis profile is configured.');
   const p=service.getProfile(id), map=service.validateProfile(p);
   if(map.selected!=='openai'||map.source!=='custom'||p?.['api-url']?.replace(/\/$/,'')!==base||
      p.model!==model||!p['secret-id']||(p.proxy&&p.proxy!=='None')||(p['prompt-post-processing']&&p['prompt-post-processing']!=='none')) {
     throw Error('Thread analysis needs an exact subscription-only connection profile.');
   }
   return {service,id};
 };
 const analyze=async body=>{
   const {service,id}=checkConnection();
   const result=await service.sendRequest(id,body.messages,Math.min(600,body.max_tokens),
    {stream:false,extractData:false,includePreset:false,signal:AbortSignal.timeout(45000)},
    {custom_url:base,model,temperature:0,stop:null,stream:false,enable_web_search:false,nanogpt_payg_override:false,reverse_proxy:undefined,proxy_password:undefined});
   const content=result?.choices?.[0]?.message?.content;
   if(typeof content!=='string')throw Error('No thread-analysis response.');
   const usage=Object.fromEntries(['prompt_tokens','completion_tokens','total_tokens'].filter(k=>Number.isInteger(result?.usage?.[k])&&result.usage[k]>=0).map(k=>[k,result.usage[k]]));
   return {content,usage};
 };
 analyze.checkConnection=checkConnection;
 analyze.verifiedSubscriptionOnly=true;
 return analyze;
}

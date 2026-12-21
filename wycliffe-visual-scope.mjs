const mainAvatar = 'Wycliffe — Day One.png';
const allowed = new Set([mainAvatar, 'One Dance With Cecily.png', 'Caught Between.png', 'The Lion and the Serpent.png']);

export function resolveVisualScope(context, saved) {
  const avatar = context?.characters?.[context?.characterId]?.avatar ?? '';
  const chat = context?.chatId;
  const scopes = saved?.scopes ?? [];
  const exact = scopes.find(s => s.chat === chat && s.narratorAvatar === avatar);
  if (!chat || context?.groupId || !allowed.has(avatar)) return exact;
  const main = scopes.find(s => s.chat === 'Wycliffe Academy' && s.narratorAvatar === mainAvatar);
  if (!main) return exact;
  // Copy only presentation references. Every story-state lookup still gets the actual identity.
  const visual = {cast:main.cast, backgrounds:main.backgrounds, auto:main.auto, max:main.max, expressions:main.expressions,sceneOutfits:exact?.sceneOutfits??main.sceneOutfits};
  return {...exact, ...visual, chat, narratorAvatar:avatar, cueMode:false};
}

const locationKey = text => String(text ?? '').normalize('NFKC')
  .replace(/&gt;|›|→/gi,'>').split('>').at(-1).split(',')[0].trim()
  .replace(/^the\s+/i,'').replace(/\s+/g,' ').replace(/[.]+$/,'').toLowerCase();

export function sceneOutfit(rules, header, name, pose) {
  if (!Number.isFinite(header?.t)) return undefined;
  const stamp = new Date(header.t).toISOString().slice(0,16);
  const place = locationKey(header.place);
  const match = rules?.find(r => stamp >= r.from && stamp < r.until &&
    r.locations.some(l => place === locationKey(l)) && Object.hasOwn(r.actors, name));
  const actor = match?.actors[name];
  return (pose && actor?.poses && Object.hasOwn(actor.poses,pose) ? actor.poses[pose] : undefined) ?? actor?.src;
}

export function validateOutfits(rules, pathOk, supported, names) {
  if (!Array.isArray(rules) || rules.length > 30) throw Error('Expected up to 30 scene outfits.');
  for (const r of rules) {
    if (!r || ![r.from,r.until].every(t => typeof t === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(t) && Number.isFinite(Date.parse(t+'Z')) && new Date(t+'Z').toISOString().slice(0,16)===t)
     || r.from >= r.until || !Array.isArray(r.locations) || !r.locations.length || r.locations.length>17
     || r.locations.some(x=>typeof x!=='string'||!locationKey(x)||x.length>180)
     || !r.actors || typeof r.actors!=='object' || Array.isArray(r.actors)) throw Error('Invalid scene outfit window or location.');
    for(const [name,a] of Object.entries(r.actors)){
      if(!names.has(name)||!a||!pathOk(a.src)||a.poses!=null&&(typeof a.poses!=='object'||Array.isArray(a.poses)||Object.entries(a.poses).some(([key,src])=>!supported.has(key)||!pathOk(src))))throw Error('Invalid scene outfit actor or art.');
    }
  }
  return rules;
}

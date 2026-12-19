// Content is supplied by the account's exact-chat scope, never bundled here.
const datePattern=/^\d{4}-\d\d-\d\d$/;
const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
function validDate(value){
 if(typeof value!=='string'||!datePattern.test(value))return false;
 const time=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
export function validateCalendar(entries){
 if(!Array.isArray(entries)||entries.length>250)throw Error('Calendar must be a list of up to 250 entries.');
 return entries.map(entry=>{
  if(!entry||!validDate(entry.date)||typeof entry.text!=='string'||!entry.text.trim()||entry.text.length>200||/[\r\n]/.test(entry.text))throw Error('Each calendar entry needs a valid YYYY-MM-DD date and a short, single-line message.');
  const out={date:entry.date,text:entry.text.trim()};
  if(entry.through!=null){if(!validDate(entry.through)||entry.through<entry.date)throw Error('Calendar range ends before it starts or has an invalid date.');out.through=entry.through;}
  if(entry.after!=null){if(typeof entry.after!=='string'||!timePattern.test(entry.after))throw Error('Calendar start time must be HH:MM.');out.after=entry.after;}
  if(entry.until!=null){if(typeof entry.until!=='string'||!timePattern.test(entry.until))throw Error('Calendar end time must be HH:MM.');out.until=entry.until;}
  if(out.after&&out.until&&out.after>=out.until)throw Error('Calendar time window is empty.');
  return out;
 });
}
export function calendarSentence(clock,entries){
 if(!Number.isFinite(clock?.t)||!entries?.length)return '';
 const time=new Date(clock.t);
 if(Number.isNaN(time.getTime()))return '';
 const iso=time.toISOString(), date=iso.slice(0,10), minute=iso.slice(11,16);
 return entries.find(x=>x.date<=date&&date<=(x.through??x.date)&&(!x.after||x.after<=minute)&&(!x.until||minute<x.until))?.text??'';
}

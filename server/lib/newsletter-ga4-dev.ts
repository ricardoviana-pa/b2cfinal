import { randomInt } from "node:crypto";

// This ID belongs exclusively to Portugal Active B2C DEV, property 571881007.
export const DEV_MEASUREMENT_ID = "G-1LDSVKXEPD";
const endpoint = "https://region1.google-analytics.com";
const eventNames = ["newsletter_view","newsletter_signup","newsletter_popup_shown","newsletter_popup_closed"] as const;
const placements = ["footer","editorial","popup"];
const locales = ["en","pt","es","fr","de","it","nl","fi","sv"];
const pages = ["home","catalog","journal","article","collection"];
const keys = ["event","placement","ui_locale","page_kind","device","marketing_language","environment","trigger","close_reason"];
type Params = Record<string,string>;
type Event = {name:typeof eventNames[number];params:Params};

export function parseDevGa4Events(body:unknown): {batchId:string;events:Event[]}|null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b=body as Record<string,unknown>;
  if (Object.keys(b).some(k=>!["batchId","events","analyticsConsent"].includes(k)) || b.analyticsConsent!==true || typeof b.batchId!=="string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.batchId) || !Array.isArray(b.events) || b.events.length<1 || b.events.length>12) return null;
  const events:Event[]=[];
  for(const entry of b.events) {
    if(!entry || typeof entry!=="object" || Array.isArray(entry) || Object.keys(entry).some(k=>!keys.includes(k)))return null;
    const e=entry as Record<string,unknown>;
    const name=e.event as Event["name"];
    if(!eventNames.includes(name) || !placements.includes(e.placement as string) || !locales.includes(e.ui_locale as string) || !pages.includes(e.page_kind as string) || !["mobile","desktop"].includes(e.device as string) || e.marketing_language!=="en" || e.environment!=="dev")return null;
    if(e.placement==="footer"&&!["home","catalog"].includes(e.page_kind as string))return null;
    if(e.placement==="editorial"&&!["journal","article","collection"].includes(e.page_kind as string))return null;
    const popup=name==="newsletter_popup_shown"||name==="newsletter_popup_closed";
    if(popup ? e.placement!=="popup"||e.trigger!=="manual" : e.trigger!==undefined)return null;
    if(name==="newsletter_popup_closed" ? !["dismiss","navigation"].includes(e.close_reason as string) : e.close_reason!==undefined)return null;
    const params:Params={placement:e.placement as string,ui_locale:e.ui_locale as string,page_kind:e.page_kind as string,device:e.device as string,marketing_language:"en",environment:"dev"};
    if(popup)params.trigger="manual";
    if(name==="newsletter_popup_closed")params.close_reason=e.close_reason as string;
    events.push({name,params});
  }
  return {batchId:b.batchId,events};
}
// Strict web Measurement Protocol expects client_id in number.number format.
// Both values are independent random QA identifiers, not a browser cookie or contact ID.
export function newDevGa4Identity(){return {clientId:`${randomInt(1,2**31)}.${randomInt(1,2**31)}`,sessionId:Math.floor(Date.now()/1000)};}
export function devGa4Configured(env:NodeJS.ProcessEnv=process.env) {
  return env.APP_ENV==="preview" && env.RENDER_SERVICE_ID==="srv-d7b7d7qdbo4c73b1st8g" && env.RENDER_GIT_BRANCH==="dev" && env.DEV_NEWSLETTER_GA4_MEASUREMENT_ID===DEV_MEASUREMENT_ID && !!env.DEV_NEWSLETTER_GA4_API_SECRET;
}
export async function transmitDevGa4(events:Event[],identity:ReturnType<typeof newDevGa4Identity>,env:NodeJS.ProcessEnv=process.env,request=fetch):Promise<"disabled"|"validated_and_sent"|"validation_failed"|"delivery_unknown">{
  if(!devGa4Configured(env))return "disabled";
  const query=new URLSearchParams({measurement_id:DEV_MEASUREMENT_ID,api_secret:env.DEV_NEWSLETTER_GA4_API_SECRET!});
  const payload={client_id:identity.clientId,consent:{ad_user_data:"DENIED",ad_personalization:"DENIED"},events:events.map(event=>({name:event.name,params:{...event.params,session_id:identity.sessionId,engagement_time_msec:1,debug_mode:1}}))};
  try {
    const validation=await request(endpoint+"/debug/mp/collect?"+query,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,validation_behavior:"ENFORCE_RECOMMENDATIONS"}),signal:AbortSignal.timeout(6000),redirect:"error"});
    if(!validation.ok)return "validation_failed";
    const result=await validation.json() as {validationMessages?:unknown[]};
    if(!Array.isArray(result.validationMessages)||result.validationMessages.length!==0)return "validation_failed";
  }catch{return "validation_failed";}
  try{
    const response=await request(endpoint+"/mp/collect?"+query,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(6000),redirect:"error"});
    return response.ok?"validated_and_sent":"delivery_unknown";
  }catch{return "delivery_unknown";}
}

import { randomBytes, timingSafeEqual } from "node:crypto";
import { runMailupDevQA } from "./newsletter-mailup-dev";

const HOST = "https://b2c-dev.onrender.com";
const CALLBACK = HOST+"/api/dev/newsletter-sandbox/mailup-callback/";
const AUTHORIZE = "https://services.mailup.com/Authorization/OAuth/LogOn";
const TOKEN = "https://services.mailup.com/Authorization/OAuth/Token";
type OAuthConfig = {clientId:string;clientSecret:string;key:string;until:number};
function config(env:NodeJS.ProcessEnv):OAuthConfig|null {
  const {DEV_NEWSLETTER_MAILUP_CLIENT_ID:clientId,DEV_NEWSLETTER_MAILUP_CLIENT_SECRET:clientSecret,DEV_NEWSLETTER_MAILUP_QA_KEY:key,DEV_NEWSLETTER_MAILUP_QA_UNTIL:deadline}=env;
  const until=Number(deadline);
  if(env.APP_ENV!=="preview"||env.RENDER_SERVICE_ID!=="srv-d7b7d7qdbo4c73b1st8g"||env.RENDER_GIT_BRANCH!=="dev"||!clientId||!clientSecret||!key||key.length<32||!Number.isSafeInteger(until)||Date.now()>=until)return null;
  return {clientId,clientSecret,key,until};
}
function validKey(value:unknown,key:string) {
  return typeof value==="string"&&Buffer.byteLength(value)===Buffer.byteLength(key)&&timingSafeEqual(Buffer.from(value),Buffer.from(key));
}
function object(value:unknown):Record<string,unknown> {
  return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
function safeToken(value:unknown):value is string {
  return typeof value==="string"&&value.length>=16&&value.length<=8192&&!/\s/.test(value);
}
export function createMailupOAuthDev(env:NodeJS.ProcessEnv=process.env, request:typeof fetch=fetch, wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))) {
  let pending:{nonce:string;until:number}|null=null;
  let running=false;
  let writeAttempted=false;
  return {
    start(key:unknown,accepted:boolean) {
      const c=config(env);
      if(!c||!validKey(key,c.key)||!accepted||running||writeAttempted||(pending&&pending.until>Date.now()))return null;
      const nonce=randomBytes(32).toString("hex");
      pending={nonce,until:Math.min(c.until,Date.now()+10*60*1000)};
      // MailUp's documented callback may POST tokens, so bind state to an unguessable callback path.
      const url=new URL(AUTHORIZE);
      url.searchParams.set("client_id",c.clientId);
      url.searchParams.set("response_type","code");
      url.searchParams.set("redirect_uri",CALLBACK+nonce);
      url.searchParams.set("state",nonce);
      return url.toString();
    },
    async callback(nonce:string,method:string,body:unknown,query:unknown) {
      const c=config(env);
      if(!c||running||writeAttempted||!pending||pending.until<=Date.now()||!validKey(nonce,pending.nonce))return "invalid_or_expired";
      // Atomically consume the single-use state before contacting the provider.
      pending=null;running=true;
      try{
        const q=object(query), b=object(body);
        const returnedState=q.state??b.state;
        if(returnedState!==undefined&&returnedState!==nonce)return "invalid_or_expired";
        if(q.error||b.error)return "authorization_denied";
        let token:unknown;
        if(method==="POST"&&safeToken(b.access_token)) token=b.access_token;
        else {
          const code=q.code??b.code;
          if(typeof code!=="string"||!code||code.length>8192)return "authorization_missing";
          const res=await request(TOKEN,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json",Authorization:"Basic "+Buffer.from(c.clientId+":"+c.clientSecret).toString("base64")},body:new URLSearchParams({grant_type:"authorization_code",code,redirect_uri:CALLBACK+nonce,client_id:c.clientId,client_secret:c.clientSecret}),redirect:"error",signal:AbortSignal.timeout(10000)});
          if(!res.ok)return "token_exchange_failed";
          token=object(await res.json()).access_token;
        }
        if(!safeToken(token))return "token_exchange_failed";
        // Never persist access or refresh tokens. This action is tied to one synthetic QA signup.
        const initial=await runMailupDevQA({accessToken:token,mode:"verify",env,request});
        if(initial==="verified_optout")return "verified_optout_already_present";
        if(initial!=="empty")return "preflight_"+initial;
        writeAttempted=true;
        await wait(1200);
        const queued=await runMailupDevQA({accessToken:token,mode:"import",env,request});
        if(queued!=="queued_optout"&&queued!=="duplicate_optout")return queued;
        for(let i=0;i<5;i++){
          await wait(2000);
          const verify=await runMailupDevQA({accessToken:token,mode:"verify",env,request});
          if(verify==="verified_optout"){
            // A second logical submission must be deduplicated and not write again.
            await wait(1200);
            const duplicate=await runMailupDevQA({accessToken:token,mode:"import",env,request});
            return duplicate==="duplicate_optout"?"verified_optout_and_deduplicated":"verified_optout_dedup_unverified";
          }
        }
        return "queued_verification_pending";
      }catch{return "authorization_or_provider_error";}
      finally{running=false;}
    }
  };
}

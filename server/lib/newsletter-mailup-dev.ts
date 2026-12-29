/** Isolated MailUp QA adapter. Not a commercial subscription path.
 * Only one fixed, non-deliverable recipient may be imported, as OPTOUT.
 * No general-purpose MailUp client, send, confirmation, or list mutation API.
 */
const BASE = "https://services.mailup.com/API/v1.1/Rest/ConsoleService.svc";
export const MAILUP_QA_ADDRESS = "qa-mailup-dev-20261229@example.invalid";
export const MAILUP_QA_GROUP = "B2C Cold Leads EN — DEV TEST";
const GROUPS = "/Console/List/1/Groups?PageNumber=0&PageSize=50";
const MEMBERS = "/Console/List/1/Recipients/EmailOptins?Groups=17&PageNumber=0&PageSize=20";
const LOOKUP = "/Console/Recipients?email=" + encodeURIComponent('"' + MAILUP_QA_ADDRESS + '"');
const IMPORT = "/Console/Group/17/Recipients?importType=asOptout&ignoreMobile=true&ConfirmEmail=false&removeFromPrevGroups=false";
type Data = Record<string, unknown>;
type Result = "disabled"|"held"|"duplicate_optout"|"queued_optout"|"unknown_check_manually"|"empty"|"verified_optout";
type Options = {accessToken:string; mode:"verify"|"import"; env?:NodeJS.ProcessEnv; request?:typeof fetch};
function record(x:unknown): Data {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw Error("unexpected MailUp response");
  return x as Data;
}
function items(x:unknown):Data[] {
  const page=record(x);
  if (!Array.isArray(page.Items) || typeof page.TotalElementsCount !== "number" || page.TotalElementsCount!==page.Items.length) throw Error("incomplete MailUp response");
  return page.Items.map(record);
}
function address(x:Data) { return typeof x.Email==="string" ? x.Email.toLowerCase() : ""; }

export async function runMailupDevQA({accessToken,mode,env=process.env,request=fetch}:Options):Promise<Result> {
  if(env.APP_ENV!=="preview" || env.RENDER_SERVICE_ID!=="srv-d7b7d7qdbo4c73b1st8g" || env.RENDER_GIT_BRANCH!=="dev" || !accessToken) return "disabled";
  let writeAttempted=false;
  async function get(path:string) {
    const r=await request(BASE+path,{method:"GET",headers:{Authorization:"Bearer "+accessToken,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
    if(!r.ok) throw Error("MailUp read failed");
    return items(await r.json());
  }
  try {
    const groups=await get(GROUPS);
    const group=groups.filter(g=>g.idGroup===17 && g.idList===1 && g.Name===MAILUP_QA_GROUP && typeof g.Notes==="string" && g.Notes.startsWith("DEV QA ONLY"));
    if(group.length!==1)return "held";
    const members=await get(MEMBERS);
    // A group with anything other than our sole synthetic optout is quarantined.
    if(members.length>1 || members.some(m=>address(m)!==MAILUP_QA_ADDRESS || m.Status!=="OPTOUT"))return "held";
    const found=await get(LOOKUP);
    if(found.length>1 || found.some(m=>address(m)!==MAILUP_QA_ADDRESS))return "held";
    if(found.length===1) {
      const match=found[0];
      if(members.length!==1 || match.idRecipient!==members[0].idRecipient ||
        !Array.isArray(match.SubscribedOnEmailChannel) || match.SubscribedOnEmailChannel.length!==0 ||
        !Array.isArray(match.PendingOnEmailChannel) || match.PendingOnEmailChannel.length!==0 ||
        !Array.isArray(match.UnsubscribedOnEmailChannel) || !match.UnsubscribedOnEmailChannel.includes(1))return "held";
      return mode==="verify"?"verified_optout":"duplicate_optout";
    }
    if(members.length!==0)return "held";
    if(mode==="verify")return "empty";
    // Never retry automatically after this point, even when the response is lost.
    writeAttempted=true;
    const r=await request(BASE+IMPORT,{method:"POST",headers:{Authorization:"Bearer "+accessToken,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify([{Email:MAILUP_QA_ADDRESS}]),redirect:"error",signal:AbortSignal.timeout(10000)});
    return r.ok?"queued_optout":"unknown_check_manually";
  }catch{
    return writeAttempted?"unknown_check_manually":"held";
  }
}

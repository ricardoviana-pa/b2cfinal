import {describe,it,expect,vi} from "vitest";
import {createMailupOAuthDev} from "./newsletter-mailup-oauth-dev";
import {MAILUP_QA_ADDRESS,MAILUP_QA_GROUP} from "./newsletter-mailup-dev";
const key="a".repeat(64), access="b".repeat(64);
const env={APP_ENV:"preview",RENDER_SERVICE_ID:"srv-d7b7d7qdbo4c73b1st8g",RENDER_GIT_BRANCH:"dev",DEV_NEWSLETTER_MAILUP_CLIENT_ID:"test-client",DEV_NEWSLETTER_MAILUP_CLIENT_SECRET:"test-secret",DEV_NEWSLETTER_MAILUP_QA_KEY:key,DEV_NEWSLETTER_MAILUP_QA_UNTIL:String(Date.now()+3600000)};
const group={idGroup:17,idList:1,Name:MAILUP_QA_GROUP,Notes:"DEV QA ONLY"};
const member={Email:MAILUP_QA_ADDRESS,Status:"OPTOUT",idRecipient:99};
const recipient={Email:MAILUP_QA_ADDRESS,idRecipient:99,SubscribedOnEmailChannel:[],PendingOnEmailChannel:[],UnsubscribedOnEmailChannel:[1]};
const page=(Items:unknown[])=>new Response(JSON.stringify({Items,TotalElementsCount:Items.length}),{status:200});
const nonce=(url:string)=>new URL(new URL(url).searchParams.get("redirect_uri")!).pathname.split("/").pop()!;
describe("MailUp OAuth one-time DEV run",()=>{
  it("requires the operator key, accepted synthetic signup, and DEV identity",()=>{
    const r=vi.fn<typeof fetch>();
    const qa=createMailupOAuthDev(env,r);
    expect(qa.start("bad",true)).toBeNull();expect(qa.start(key,false)).toBeNull();
    expect(createMailupOAuthDev({...env,RENDER_GIT_BRANCH:"main"},r).start(key,true)).toBeNull();
    expect(createMailupOAuthDev({...env,DEV_NEWSLETTER_MAILUP_QA_UNTIL:"0"},r).start(key,true)).toBeNull();
    expect(r).not.toHaveBeenCalled();
  });
  it("blocks malformed callback and replay before using provider credentials",async()=>{
    const r=vi.fn<typeof fetch>();const qa=createMailupOAuthDev(env,r);
    const url=qa.start(key,true)!;
    expect(await qa.callback("wrong","POST",{access_token:access},{})).toBe("invalid_or_expired");
    expect(await qa.callback(nonce(url),"GET",{},{})).toBe("authorization_missing");
    expect(await qa.callback(nonce(url),"POST",{access_token:access},{})).toBe("invalid_or_expired");
    expect(r).not.toHaveBeenCalled();
  });
  it("accepts documented POST token, imports OPTOUT only once and verifies dedup",async()=>{
    const r=vi.fn<typeof fetch>();
    for(let i=0;i<2;i++)r.mockResolvedValueOnce(page([group])).mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([]));
    r.mockResolvedValueOnce(new Response("123",{status:200}));
    for(let i=0;i<2;i++)r.mockResolvedValueOnce(page([group])).mockResolvedValueOnce(page([member])).mockResolvedValueOnce(page([recipient]));
    const qa=createMailupOAuthDev(env,r,async()=>{});
    const url=qa.start(key,true)!;
    expect(new URL(url).origin).toBe("https://services.mailup.com");
    expect(await qa.callback(nonce(url),"POST",{access_token:access,refresh_token:"ignored"},{})).toBe("verified_optout_and_deduplicated");
    expect(r.mock.calls.filter(([,init])=>init?.method==="POST")).toHaveLength(1);
    expect(qa.start(key,true)).toBeNull();
  });
  it("holds if preflight finds an existing unrelated recipient",async()=>{
    const r=vi.fn<typeof fetch>().mockResolvedValueOnce(page([group])).mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([recipient]));
    const qa=createMailupOAuthDev(env,r,async()=>{});
    expect(await qa.callback(nonce(qa.start(key,true)!),"POST",{access_token:access},{})).toBe("preflight_held");
    expect(r.mock.calls.every(([,i])=>i?.method==="GET")).toBe(true);
  });
});

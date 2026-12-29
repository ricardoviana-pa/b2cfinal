import {describe,it,expect,vi} from "vitest";
import {runMailupDevQA,MAILUP_QA_ADDRESS,MAILUP_QA_GROUP} from "./newsletter-mailup-dev";
const env={APP_ENV:"preview",RENDER_SERVICE_ID:"srv-d7b7d7qdbo4c73b1st8g",RENDER_GIT_BRANCH:"dev"};
const group={idGroup:17,idList:1,Name:MAILUP_QA_GROUP,Notes:"DEV QA ONLY"};
const member={Email:MAILUP_QA_ADDRESS,Status:"OPTOUT",idRecipient:99};
const recipient={Email:MAILUP_QA_ADDRESS,idRecipient:99,SubscribedOnEmailChannel:[],PendingOnEmailChannel:[],UnsubscribedOnEmailChannel:[1]};
const page=(Items:unknown[])=>new Response(JSON.stringify({Items,TotalElementsCount:Items.length}),{status:200});
const mock=(g=[group],m:unknown[]=[],r:unknown[]=[])=>vi.fn<typeof fetch>().mockResolvedValueOnce(page(g)).mockResolvedValueOnce(page(m)).mockResolvedValueOnce(page(r)).mockResolvedValueOnce(new Response("123",{status:200}));
describe("MailUp DEV test group only",()=>{
  it("blocks non-DEV environments before any network call",async()=>{const request=mock();expect(await runMailupDevQA({accessToken:"test",mode:"import",env:{...env,RENDER_GIT_BRANCH:"main"},request})).toBe("disabled");expect(request).not.toHaveBeenCalled();});
  it("uses only the fixed optout import",async()=>{const request=mock();expect(await runMailupDevQA({accessToken:"test",mode:"import",env,request})).toBe("queued_optout");const [url,opts]=request.mock.calls[3];expect(url).toContain("/Console/Group/17/Recipients?importType=asOptout");expect(url).toContain("ConfirmEmail=false");expect(opts?.body).toBe(JSON.stringify([{Email:MAILUP_QA_ADDRESS}]));});
  it("never mutates existing recipients outside the test group",async()=>{const request=mock([group],[],[recipient]);expect(await runMailupDevQA({accessToken:"test",mode:"import",env,request})).toBe("held");expect(request).toHaveBeenCalledTimes(3);});
  it("deduplicates verified optout",async()=>{const request=mock([group],[member],[recipient]);expect(await runMailupDevQA({accessToken:"test",mode:"import",env,request})).toBe("duplicate_optout");expect(request).toHaveBeenCalledTimes(3);});
  it("refuses a group with subscribed or other addresses",async()=>{const request=mock([group],[{...member,Status:"OPTIN"}]);expect(await runMailupDevQA({accessToken:"test",mode:"import",env,request})).toBe("held");expect(request).toHaveBeenCalledTimes(2);});
  it("refuses an unexpected group",async()=>{const request=mock([{...group,Name:"England Clients"}]);expect(await runMailupDevQA({accessToken:"test",mode:"import",env,request})).toBe("held");expect(request).toHaveBeenCalledTimes(1);});
  it("verify mode is read-only",async()=>{const request=mock();expect(await runMailupDevQA({accessToken:"test",mode:"verify",env,request})).toBe("empty");expect(request).toHaveBeenCalledTimes(3);});
  it("does not resend after ambiguous failures",async()=>{const request=mock();request.mockReset().mockResolvedValueOnce(page([group])).mockResolvedValueOnce(page([])).mockResolvedValueOnce(page([])).mockRejectedValueOnce(Error("timeout"));expect(await runMailupDevQA({accessToken:"test",mode:"import",env,request})).toBe("unknown_check_manually");expect(request).toHaveBeenCalledTimes(4);});
});

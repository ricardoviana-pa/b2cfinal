import {describe,it,expect,vi} from "vitest";
import {parseDevGa4Events,devGa4Configured,newDevGa4Identity,transmitDevGa4} from "./newsletter-ga4-dev";
const event={event:"newsletter_signup",placement:"footer",ui_locale:"es",page_kind:"home",device:"desktop",marketing_language:"en",environment:"dev"};
const batch={batchId:"12345678-1234-1234-1234-123456789012",analyticsConsent:true,events:[event]};
const env={APP_ENV:"preview",RENDER_SERVICE_ID:"srv-d7b7d7qdbo4c73b1st8g",RENDER_GIT_BRANCH:"dev",DEV_NEWSLETTER_GA4_MEASUREMENT_ID:"G-1LDSVKXEPD",DEV_NEWSLETTER_GA4_API_SECRET:"test-only"};
describe("newsletter DEV GA4",()=>{
  it("generates a synthetic numeric client ID in the GA4 web format",()=>{
    const first=newDevGa4Identity(), second=newDevGa4Identity();
    expect(first.clientId).toMatch(/^\d+\.\d+$/);
    expect(first.clientId).not.toBe(second.clientId);
    expect(first.sessionId).toBeGreaterThan(0);
  });
  it("allows all nine locales, only synthetic fixed schema",()=>{
    for(const ui_locale of ["en","pt","es","fr","de","it","nl","fi","sv"])expect(parseDevGa4Events({...batch,events:[{...event,ui_locale}]})).not.toBeNull();
    for(const bad of [{...event,email:"person@example.com"},{...event,ui_locale:"test@example.com"},{...event,page_kind:"checkout"},{...event,environment:"prod"},{...event,trigger:"manual"}])expect(parseDevGa4Events({...batch,events:[bad]})).toBeNull();
    expect(parseDevGa4Events({...batch,analyticsConsent:false})).toBeNull();
    expect(parseDevGa4Events({...batch,events:Array(13).fill(event)})).toBeNull();
  });
  it("blocks anything outside exact DEV or different measurement ID",()=>{
    expect(devGa4Configured(env)).toBe(true);
    for(const patch of [{RENDER_GIT_BRANCH:"main"},{APP_ENV:"production"},{RENDER_SERVICE_ID:"other"},{DEV_NEWSLETTER_GA4_MEASUREMENT_ID:"G-OTHER"},{DEV_NEWSLETTER_GA4_API_SECRET:""}])expect(devGa4Configured({...env,...patch})).toBe(false);
  });
  it("validates before sending and uses only DEV destination",async()=>{
    const request=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({validationMessages:[]})).mockResolvedValueOnce(new Response(null,{status:204}));
    expect(await transmitDevGa4(parseDevGa4Events(batch)!.events,newDevGa4Identity(),env,request)).toBe("validated_and_sent");
    expect(request).toHaveBeenCalledTimes(2);
    expect(String(request.mock.calls[0][0])).toContain("/debug/mp/collect?measurement_id=G-1LDSVKXEPD");
    expect(String(request.mock.calls[1][0])).toContain("/mp/collect?measurement_id=G-1LDSVKXEPD");
    const payload=JSON.parse(String(request.mock.calls[1][1]?.body));
    expect(payload.consent).toEqual({ad_user_data:"DENIED",ad_personalization:"DENIED"});
    expect(payload.events[0].params).toMatchObject({ui_locale:"es",marketing_language:"en",debug_mode:1});
    expect(JSON.stringify(payload)).not.toMatch(/email|example\.com|page_location|user_id/);
  });
  it("does not submit invalid payloads or unconfigured destinations",async()=>{
    const request=vi.fn<typeof fetch>().mockResolvedValue(Response.json({validationMessages:[{validationCode:"INVALID_VALUE"}]}));
    expect(await transmitDevGa4(parseDevGa4Events(batch)!.events,newDevGa4Identity(),env,request)).toBe("validation_failed");
    expect(request).toHaveBeenCalledTimes(1);
    expect(await transmitDevGa4(parseDevGa4Events(batch)!.events,newDevGa4Identity(),{...env,RENDER_GIT_BRANCH:"main"},request)).toBe("disabled");
    expect(request).toHaveBeenCalledTimes(1);
  });
});

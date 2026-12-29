import { describe, expect, it } from "vitest";
import { createNewsletterSandbox, parseSignup } from "./newsletter-sandbox";
import { NEWSLETTER_CONSENT_VERSION, NEWSLETTER_COPY } from "@shared/newsletterCopy";
import { isNewsletterSandboxEnabled } from "../routes/newsletter-sandbox";
const body=(email="test@example.invalid",locale="es")=>({email,locale,placement:"footer",page:"home",consentVersion:NEWSLETTER_CONSENT_VERSION,website:""});
describe("newsletter DEV sandbox",()=>{
  it("only exact isolated Render service and branch",()=>{
    expect(isNewsletterSandboxEnabled({APP_ENV:"preview",RENDER_SERVICE_ID:"srv-d7b7d7qdbo4c73b1st8g",RENDER_GIT_BRANCH:"dev"})).toBe(true);
    expect(isNewsletterSandboxEnabled({APP_ENV:"preview",RENDER_SERVICE_ID:"srv-d7b7d7qdbo4c73b1st8g",RENDER_GIT_BRANCH:"main"})).toBe(false);
    expect(isNewsletterSandboxEnabled({APP_ENV:"preview"})).toBe(false);
  });
  it("allows all nine locales with server-owned consent",()=>{
    expect(Object.keys(NEWSLETTER_COPY)).toHaveLength(9);
    for(const l of Object.keys(NEWSLETTER_COPY)) expect(parseSignup(body("test@example.invalid",l))?.locale).toBe(l);
    expect(parseSignup({...body(),consentVersion:"forged"})).toBeNull();
    expect(parseSignup({...body(),website:"spam"})).toBeNull();
    expect(parseSignup({...body(),page:"checkout"})).toBeNull();
    expect(parseSignup(body("real@example.com"))).toBeNull();
  });
  it("single opt-in immediately syncs and queues a welcome exactly once",()=>{
    const s=createNewsletterSandbox();
    expect(s.signup(body()).code).toBe("subscribed");
    expect(s.snapshot()).toMatchObject({subscribed:1,synced:1,welcomeQueued:1,language:"en",group:"B2C Cold Leads EN"});
    expect(s.signup(body(" TEST@EXAMPLE.INVALID ")).code).toBe("duplicate_subscribed");
    expect(s.signup(body()).code).toBe("duplicate_subscribed");
    expect(s.snapshot()).toMatchObject({subscribed:1,synced:1,welcomeQueued:1});
  });
  it("suppression and existing users held outside group",()=>{
    const s=createNewsletterSandbox();
    for(const local of ["guest","owner","suppressed","unsubscribed","pending"])expect(s.signup(body(local+"@example.invalid")).code).toBe("held");
    expect(s.snapshot()).toMatchObject({subscribed:0,synced:0,welcomeQueued:0});
  });
  it("retry after recorded consent never duplicates or queues early",()=>{
    const s=createNewsletterSandbox();
    expect(s.signup(body("retry@example.invalid")).code).toBe("subscribed");
    expect(s.snapshot()).toMatchObject({subscribed:1,synced:0,welcomeQueued:0,retry:1});
    expect(s.signup(body("retry@example.invalid")).code).toBe("duplicate_subscribed");
    expect(s.retry()).toMatchObject({synced:1,welcomeQueued:1,retry:0});
    expect(s.retry()).toMatchObject({synced:1,welcomeQueued:1,retry:0});
  });
});

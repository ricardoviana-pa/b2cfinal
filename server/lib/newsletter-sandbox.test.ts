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
  it("pending, case and whitespace dedupe, confirmed and replay",()=>{
    const s=createNewsletterSandbox();
    const first=s.signup(body()); expect(first.code).toBe("pending");expect(s.snapshot().synced).toBe(0);
    expect(s.signup(body(" TEST@EXAMPLE.INVALID ")).code).toBe("duplicate_pending");
    expect(s.snapshot().pending).toBe(1);
    expect(s.confirm(first.token).code).toBe("confirmed");expect(s.snapshot()).toMatchObject({pending:0,confirmed:1,synced:1,language:"en",group:"B2C Cold Leads EN"});
    expect(s.confirm(first.token).code).toBe("already_confirmed");
    expect(s.signup(body()).code).toBe("duplicate_confirmed");expect(s.snapshot().synced).toBe(1);
  });
  it("suppression and existing users held outside group",()=>{
    const s=createNewsletterSandbox();
    for(const local of ["guest","owner","suppressed","unsubscribed","pending"])expect(s.signup(body(local+"@example.invalid")).code).toBe("held");
    expect(s.snapshot()).toMatchObject({pending:0,confirmed:0,synced:0});
  });
  it("expires and refuses invalid and replayed expired tokens",()=>{
    let time=0;const s=createNewsletterSandbox(()=>time);const first=s.signup(body());
    time+=8*86400000;expect(s.confirm(first.token).confirmed).toBe(false);
    const second=s.signup(body());expect(second.token).not.toBe(first.token);expect(s.confirm(first.token).confirmed).toBe(false);
    expect(s.confirm(second.token).confirmed).toBe(true);
  });
  it("retry only after confirm, never duplicates",()=>{
    const s=createNewsletterSandbox();const r=s.signup(body("retry@example.invalid"));
    expect(s.retry().synced).toBe(0);expect(s.confirm(r.token).confirmed).toBe(true);
    expect(s.snapshot()).toMatchObject({confirmed:1,synced:0,retry:1});
    expect(s.retry()).toMatchObject({synced:1,retry:0});expect(s.retry().synced).toBe(1);
  });
});

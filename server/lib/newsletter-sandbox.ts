import { createHash, randomBytes } from "node:crypto";
import { NEWSLETTER_COPY, NEWSLETTER_CONSENT_VERSION } from "@shared/newsletterCopy";

export const GROUP = "B2C Cold Leads EN";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const DAY = 86400000;
const fixtures: Record<string, string> = {
  "guest@example.invalid": "existing_guest",
  "owner@example.invalid": "existing_owner",
  "suppressed@example.invalid": "suppressed",
  "unsubscribed@example.invalid": "unsubscribed",
  "pending@example.invalid": "existing_pending",
};
const placements = ["footer","editorial","popup"] as const;
type Placement = typeof placements[number];
const pages = ["home","catalog","journal","article","collection"] as const;
type Page = typeof pages[number];
type Context = { locale: string; placement: Placement; page: Page };
type Entry = Context & { address:string; consentText:string; consentVersion:string; consentAt:string; language:"en"; state:"pending"|"confirmed"; expires:number; tokenHash:string; confirmedAt?:string; sync:"not_eligible"|"simulated_synced"|"retry_required" };
const isLocale = (s: unknown): s is string => typeof s === "string" && Object.prototype.hasOwnProperty.call(NEWSLETTER_COPY,s);
export function parseSignup(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string,unknown>;
  if (Object.keys(b).some(k=>!["email","locale","placement","page","consentVersion","website"].includes(k))) return null;
  if (typeof b.email !== "string" || b.email.length > 254 || !isLocale(b.locale) || !placements.includes(b.placement as Placement) || !pages.includes(b.page as Page) || b.consentVersion !== NEWSLETTER_CONSENT_VERSION || b.website !== "") return null;
  const address = b.email.trim().toLowerCase();
  // Only test addresses, no production or external recipients. No alias rewriting.
  if (!/^[a-z0-9][a-z0-9._+\-]{0,62}@example\.invalid$/.test(address) || address.includes("..")) return null;
  if (b.placement === "footer" && !["home","catalog"].includes(b.page as string)) return null;
  if (b.placement === "editorial" && !["journal","article","collection"].includes(b.page as string)) return null;
  return {address, locale:b.locale, placement:b.placement as Placement, page:b.page as Page};
}

export function createNewsletterSandbox(now = Date.now) {
  const entries = new Map<string,Entry>();
  // A fake confirmation inbox only. No emails, external API or credentials.
  const outbox = new Map<string,string>();
  const group = new Set<string>();
  const snapshot = () => ({ group:GROUP, language:"en", adapter:"mock", pending:[...entries.values()].filter(e=>e.state==="pending" && e.expires>now()).length, confirmed:[...entries.values()].filter(e=>e.state==="confirmed").length, synced:group.size, retry:[...entries.values()].filter(e=>e.sync==="retry_required").length });
  const signup = (body:unknown) => {
    const input = parseSignup(body);
    if (!input) return { code:"invalid", accepted:false };
    if (fixtures[input.address]) return { code:"held", reason:fixtures[input.address], accepted:true, stats:snapshot() };
    const previous = entries.get(input.address);
    if (previous?.state === "confirmed") return {code:"duplicate_confirmed", accepted:true, stats:snapshot()};
    if (previous && previous.expires>now()) return {code:"duplicate_pending", accepted:true, token:outbox.get(input.address), stats:snapshot()};
    if (!previous && entries.size>=100) return {code:"capacity",accepted:false};
    const token = randomBytes(32).toString("base64url");
    entries.set(input.address,{...input, consentText:NEWSLETTER_COPY[input.locale][8],consentVersion:NEWSLETTER_CONSENT_VERSION,consentAt:new Date(now()).toISOString(),language:"en",state:"pending",expires:now()+7*DAY,tokenHash:hash(token),sync:"not_eligible"});
    outbox.set(input.address,token);
    return {code:"pending",accepted:true,token,stats:snapshot()};
  };
  const confirm = (token:unknown) => {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return {code:"invalid",confirmed:false};
    const entry = [...entries.values()].find(e=>e.tokenHash===hash(token));
    if (!entry || entry.expires<=now()) return {code:"expired_or_invalid",confirmed:false};
    if (entry.state==="confirmed") return {code:"already_confirmed",confirmed:true,stats:snapshot()};
    entry.state="confirmed"; entry.confirmedAt=new Date(now()).toISOString(); outbox.delete(entry.address);
    // Simulated provider failure, deliberately retryable for QA.
    if (entry.address==="retry@example.invalid") entry.sync="retry_required";
    else { group.add(entry.address); entry.sync="simulated_synced"; }
    return {code:"confirmed",confirmed:true, context:{locale:entry.locale,placement:entry.placement,page:entry.page}, stats:snapshot()};
  };
  const retry = () => {
    for (const e of entries.values()) if (e.state==="confirmed" && e.sync==="retry_required") {group.add(e.address);e.sync="simulated_synced";}
    return snapshot();
  };
  return {signup,confirm,retry,snapshot};
}

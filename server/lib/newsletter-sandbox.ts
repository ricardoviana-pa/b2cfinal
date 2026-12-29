import { NEWSLETTER_COPY, NEWSLETTER_CONSENT_VERSION } from "@shared/newsletterCopy";

export const GROUP = "B2C Cold Leads EN";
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
type Entry = Context & { address:string; consentText:string; consentVersion:string; consentAt:string; language:"en"; sync:"simulated_synced"|"retry_required" };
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
  // Simulated group and welcome queue only; no external API or email.
  const group = new Set<string>();
  const welcome = new Set<string>();
  const sync = (entry: Entry) => {
    group.add(entry.address);
    welcome.add(entry.address);
    entry.sync = "simulated_synced";
  };
  const snapshot = () => ({group:GROUP,language:"en",adapter:"mock",subscribed:entries.size,synced:group.size,welcomeQueued:welcome.size,retry:[...entries.values()].filter(e=>e.sync==="retry_required").length});
  const signup = (body:unknown) => {
    const input = parseSignup(body);
    if (!input) return {code:"invalid",accepted:false};
    if (fixtures[input.address]) return {code:"held",reason:fixtures[input.address],accepted:true,stats:snapshot()};
    if (entries.has(input.address)) return {code:"duplicate_subscribed",accepted:true,stats:snapshot()};
    if (entries.size>=100) return {code:"capacity",accepted:false};
    const entry: Entry = {...input,consentText:NEWSLETTER_COPY[input.locale][8],consentVersion:NEWSLETTER_CONSENT_VERSION,consentAt:new Date(now()).toISOString(),language:"en",sync:"retry_required"};
    entries.set(input.address,entry);
    // Deliberate transient failure fixture; accepted consent does not need reconfirmation.
    if (entry.address!=="retry@example.invalid") sync(entry);
    return {code:"subscribed",accepted:true,sync:entry.sync,stats:snapshot()};
  };
  const retry = () => {
    for (const e of entries.values()) if(e.sync==="retry_required") sync(e);
    return snapshot();
  };
  return {signup,retry,snapshot,hasAccepted:(address:string)=>entries.has(address)};
}


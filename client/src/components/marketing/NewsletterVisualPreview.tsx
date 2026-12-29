import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import "./NewsletterVisualPreview.css";
import { NEWSLETTER_COPY as COPY, NEWSLETTER_CONSENT_VERSION } from "@shared/newsletterCopy";
import { getCookieCategories, COOKIE_CHOICE_EVENT } from "@/lib/measurementConsent";

// DEV-only preview; synthetic sandbox and explicitly sent GA4 QA batches, never production providers.
const DEV_HOST = "b2c-dev.onrender.com";
const KEY = "pa-newsletter-visual-review";

type Variant = "footer" | "editorial" | null;
type Status = "idle" | "subscribed";
type Popup = "closed" | "invitation" | "dialog";
type Stats = { group:string; language:string; adapter:string; subscribed:number; synced:number; welcomeQueued:number; retry:number };
type Placement = "footer"|"editorial"|"popup";
type Context = {locale:string;placement:Placement;page:string};
type Reply = {mailupAuthorizationUrl?:string;ga4?:string;count?:number;code?:string;accepted?:boolean;sync?:string;reason?:string;stats?:Stats;context?:Context};
type Preview = {
  active: boolean; variant: Variant; status: Status; popup: Popup;
  stats:Stats|null; feedback:string; busy:boolean;
  submitTest: (email:string,context:Context,website:string) => Promise<void>;
  retryTest:()=>Promise<void>;
  setStatus: (status: Status) => void; openPopup: () => void;
  setPopup: (popup: Popup) => void; reset: () => void; exit: () => void;
};
const noop = () => {};
const asyncNoop = async () => {};
const PreviewContext = createContext<Preview>({active:false,variant:null,status:"idle",popup:"closed",stats:null,feedback:"",busy:false,submitTest:asyncNoop,retryTest:asyncNoop,setStatus:noop,openPopup:noop,setPopup:noop,reset:noop,exit:noop});
export const useNewsletterVisualPreview = () => useContext(PreviewContext);

/** Explicit allowlist: never cover checkout, account, admin or property detail. */
export function newsletterReviewVariant(path: string): Variant {
  const clean = path.replace(/^\/(en|pt|es|fr|de|it|nl|fi|sv)(?=\/|$)/, "").replace(/\/+$/, "") || "/";
  if (clean === "/" || clean === "/homes") return "footer";
  if (clean === "/blog" || /^\/blog\/[^/]+$/.test(clean) || /^\/collections\/[^/]+$/.test(clean)) return "editorial";
  return null;
}
function useCopy() {
  const { i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language || "en").split("-")[0];
  return { copy: COPY[lang] || COPY.en, lang: COPY[lang] ? lang : "en" };
}
function isReviewHost() {
  return typeof window !== "undefined" && window.location.hostname.toLowerCase() === DEV_HOST;
}
function testPage(path:string) {
  const clean=path.replace(/^\/(en|pt|es|fr|de|it|nl|fi|sv)(?=\/|$)/,"").replace(/\/+$/,"")||"/";
  return clean==="/"?"home":clean==="/homes"?"catalog":clean==="/blog"?"journal":clean.startsWith("/blog/")?"article":"collection";
}
let sandboxSession = "";
const seenViews = new Set<string>();
const unsentGa4:Record<string,unknown>[]=[];
async function sandboxCall(action:string, body:Record<string,unknown>):Promise<Reply> {
  if (!isReviewHost()) throw new Error("DEV only");
  if (!sandboxSession) {
    try { sandboxSession=sessionStorage.getItem("pa-newsletter-sandbox-session") || ""; } catch {}
    if (!/^[0-9a-f-]{36}$/i.test(sandboxSession)) sandboxSession=crypto.randomUUID();
    try { sessionStorage.setItem("pa-newsletter-sandbox-session",sandboxSession); } catch {}
  }
  const r=await fetch("/api/dev/newsletter-sandbox/"+action,{method:"POST",headers:{"Content-Type":"application/json","X-Newsletter-Sandbox":sandboxSession},body:JSON.stringify(body),credentials:"same-origin",cache:"no-store"});
  if(!r.ok) throw new Error("Sandbox unavailable");
  return r.json();
}
type EventName="newsletter_view"|"newsletter_signup"|"newsletter_popup_shown"|"newsletter_popup_closed";
function newsletterEvent(event:EventName,context:Context,reason?:"dismiss"|"navigation") {
  if (!isReviewHost() || !getCookieCategories().analytics) return;
  if (!Object.prototype.hasOwnProperty.call(COPY,context.locale) || !["footer","editorial","popup"].includes(context.placement) || !["home","catalog","journal","article","collection"].includes(context.page)) return;
  // GTM is blocked on DEV. Only this allowlisted schema enters the local dataLayer.
  const payload={event,placement:context.placement,ui_locale:context.locale,page_kind:context.page,device:window.matchMedia("(max-width:767px)").matches?"mobile":"desktop",marketing_language:"en",environment:"dev",...(event.startsWith("newsletter_popup_")?{trigger:"manual"}:{}),...(reason?{close_reason:reason}:{})};
  window.dataLayer=window.dataLayer||[];
  window.dataLayer.push(payload);
  if(unsentGa4.length<40)unsentGa4.push(payload);
  window.dispatchEvent(new Event("pa:newsletter-debug"));
}
/** Developer-only diagnostics and explicit, isolated GA4 QA transmission. */
export function NewsletterMeasurementDebug() {
  const review=useNewsletterVisualPreview();
  const [events,setEvents]=useState<Record<string,unknown>[]>([]);
  const [sendState,setSendState]=useState("");
  const [sending,setSending]=useState(false);
  const sendLock=useRef(false);
  const qaKeyRef=useRef<HTMLInputElement>(null);
  const [mailupState,setMailupState]=useState("");
  const startMailup=async()=>{
    const input=qaKeyRef.current;
    if(!input?.value || !isReviewHost())return;
    const qaKey=input.value;input.value="";setMailupState("Starting OAuth…");
    try{
      const r=await sandboxCall("mailup-start",{qaKey});
      if(!r.mailupAuthorizationUrl)throw Error("Unavailable");
      const url=new URL(r.mailupAuthorizationUrl);
      if(url.origin!=="https://services.mailup.com"||url.pathname!=="/Authorization/OAuth/LogOn")throw Error("Unexpected OAuth URL");
      window.location.assign(url.href);
    }catch{setMailupState("Not available. Submit the exact synthetic QA address, then use an authorized test key.");}
  };
  const sendQa=async()=>{
    if(sendLock.current||!isReviewHost()||!getCookieCategories().analytics)return;
    const batch=unsentGa4.slice(0,12); if(!batch.length){setSendState("No new events.");return;}
    sendLock.current=true;setSending(true);setSendState("");
    // Explicit QA action, not an automatic production tag. Never resend an uncertain batch.
    try{
      const r=await sandboxCall("analytics",{batchId:crypto.randomUUID(),analyticsConsent:true,events:batch});
      if(r.ga4==="disabled"){setSendState("GA4 DEV is not configured.");return;}
      unsentGa4.splice(0,batch.length);
      setSendState(r.ga4==="validated_and_sent"?"Validated and submitted to GA4 DEV: "+r.count+". Check DebugView.":"GA4 DEV: "+(r.ga4||"unknown")+". Use fresh test events.");
    }catch{unsentGa4.splice(0,batch.length);setSendState("Delivery unknown or rejected. Use fresh test events.");}
    finally{sendLock.current=false;setSending(false);}
  };
  useEffect(()=>{
    if(!review.active || !isReviewHost())return;
    const update=()=>{
      const allowed=["event","placement","ui_locale","page_kind","device","marketing_language","environment","trigger","close_reason"];
      const known=["newsletter_view","newsletter_signup","newsletter_popup_shown","newsletter_popup_closed"];
      setEvents((window.dataLayer||[]).filter((entry): entry is Record<string,unknown>=>!!entry&&typeof entry==="object"&&"event" in entry&&known.includes(String(entry.event))).slice(-12).map(entry=>Object.fromEntries(allowed.filter(k=>typeof entry[k]==="string").map(k=>[k,entry[k]]))));
    };
    const clearOnDenial=()=>{if(!getCookieCategories().analytics)unsentGa4.length=0;};
    update(); window.addEventListener("pa:newsletter-debug",update);window.addEventListener(COOKIE_CHOICE_EVENT,clearOnDenial);return ()=>{window.removeEventListener("pa:newsletter-debug",update);window.removeEventListener(COOKIE_CHOICE_EVENT,clearOnDenial);};
  },[review.active]);
  if(!review.active||!isReviewHost())return null;
  return <details className="mt-1 max-w-[min(420px,85vw)]">
    <summary className="cursor-pointer underline">GA4 local QA ({events.length})</summary>
    <p>DEV only · Events stay local until you explicitly send a QA batch to the separate GA4 property. Analytics refusal is respected.</p>
    <button type="button" className="underline" disabled={sending} onClick={()=>void sendQa()}>{sending?"Sending QA…":"Send QA events to GA4 DEV"}</button>
    {sendState&&<p role="status">{sendState}</p>}
    <details className="mt-2">
      <summary className="cursor-pointer underline">MailUp DEV QA (operator only)</summary>
      <p>First submit qa-mailup-dev-20261229@example.invalid in the newsletter. OAuth will test only group 17 as an unsubscribed synthetic contact. No email will be sent.</p>
      <input ref={qaKeyRef} type="password" aria-label="MailUp QA operator key" autoComplete="off" className="border rounded p-1"/>
      <button type="button" className="underline" onClick={()=>void startMailup()}>Authorize MailUp DEV QA</button>
      {mailupState&&<p role="status">{mailupState}</p>}
    </details>
    <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words text-[10px]" data-newsletter-ga4-debug>{JSON.stringify(events,null,2)}</pre>
  </details>;
}
export function NewsletterVisualPreviewProvider({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [popup, setPopupRaw] = useState<Popup>("closed");
  const [stats,setStats]=useState<Stats|null>(null);
  const [feedback,setFeedback]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const {lang}=useCopy();
  const context=(placement: Placement):Context=>({locale:lang,placement,page:testPage(location)});
  const setPopup=(next:Popup)=>{
    if(next==="closed" && popup!=="closed") newsletterEvent("newsletter_popup_closed",context("popup"),"dismiss");
    setPopupRaw(next);
  };
  const submitTest=async(email:string,ctx:Context,website:string)=>{
    if(lock.current)return; lock.current=true; setBusy(true);setFeedback("");
    try {
      const r=await sandboxCall("subscribe",{email,locale:ctx.locale,placement:ctx.placement,page:ctx.page,consentVersion:NEWSLETTER_CONSENT_VERSION,website});
      if(r.stats)setStats(r.stats);
      if(!r.accepted){setFeedback("DEV · Use a synthetic address ending in @example.invalid.");return;}
      if(r.code==="held"){setFeedback("DEV · Excluded: "+r.reason+". No group assignment.");return;}
      if(r.code==="duplicate_subscribed"){setFeedback("DEV · Duplicate contact. No new entry or welcome.");setStatus("subscribed");return;}
      if(r.code==="subscribed"){
        newsletterEvent("newsletter_signup",ctx);
        setStatus("subscribed");
        setFeedback(r.sync==="retry_required"?"DEV · Subscribed; mock provider retry required.":"DEV · Subscribed. Mock MailUp updated; mock welcome queued.");
      }
    }catch{setFeedback("DEV · Sandbox temporarily unavailable; retry.");}finally{lock.current=false;setBusy(false);}
  };
  const retryTest=async()=>{if(lock.current)return;lock.current=true;setBusy(true);try{const r=await sandboxCall("retry",{});if(r.stats)setStats(r.stats);setFeedback("DEV · Mock sync retried.");}catch{setFeedback("DEV · Retry failed.");}finally{lock.current=false;setBusy(false);}};
  useEffect(() => {
    if (!isReviewHost()) return;
    const value = new URLSearchParams(window.location.search).get("newsletter-preview");
    let stored = false;
    try {
      if (value === "1") sessionStorage.setItem(KEY,"1");
      else if (value === "0") sessionStorage.removeItem(KEY);
      stored = sessionStorage.getItem(KEY) === "1";
    } catch { /* review still available for the explicit URL */ }
    setActive(value === "1" || (value !== "0" && stored));
    setPopupRaw("closed");
  }, [location]);
  const variant = active ? newsletterReviewVariant(location) : null;
  const exit = () => {
    if (!isReviewHost()) return;
    try { sessionStorage.removeItem(KEY); } catch {}
    const url = new URL(window.location.href);
    url.searchParams.delete("newsletter-preview");
    if (url.hash === "#newsletter-preview") url.hash = "";
    window.history.replaceState(window.history.state,"",url);
    setActive(false); setStatus("idle"); setFeedback(""); setPopup("closed");
  };
  const openPopup = () => {
    if (!variant || !isReviewHost()) return;
    if(popup==="closed") newsletterEvent("newsletter_popup_shown",context("popup"));
    setPopup(window.matchMedia("(max-width: 767px)").matches ? "invitation" : "dialog");
  };
  const value = { active, variant, status, popup: variant ? popup : "closed" as Popup,
    stats,feedback,busy,submitTest,retryTest,setStatus,openPopup,setPopup,reset:()=>{setStatus("idle");setFeedback("");},exit };
  return <PreviewContext.Provider value={value}>{children}{variant && <NewsletterPreviewPopup />}</PreviewContext.Provider>;
}

function PreviewCapture({ dark = false, placement }: { dark?: boolean; placement:Placement }) {
  const review = useNewsletterVisualPreview();
  const {status,stats,feedback,busy}=review;
  const { copy, lang } = useCopy();
  const [loc]=useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const hostRef=useRef<HTMLDivElement>(null);
  const honey=useRef<HTMLInputElement>(null);
  const consentId = useId();
  useEffect(()=>{
    const el=hostRef.current;
    if(!el||status!=="idle"||(placement!=="popup"&&review.popup==="dialog"))return;
    const obs=new IntersectionObserver(items=>{
      if(items.some(i=>i.isIntersecting&&i.intersectionRatio>=0.5)){
        const viewKey=loc+"|"+lang+"|"+placement;
        if(!seenViews.has(viewKey)&&getCookieCategories().analytics){seenViews.add(viewKey);newsletterEvent("newsletter_view",{locale:lang,placement,page:testPage(loc)});}
        obs.disconnect();
      }
    },{threshold:0.5});
    obs.observe(el);return ()=>obs.disconnect();
  },[lang,placement,loc,status,review.popup]);
  const submit = async () => {
    if (!isReviewHost() || !inputRef.current?.reportValidity() || busy) return;
    const address=inputRef.current.value.trim();
    if(!/^[a-z0-9][a-z0-9._+\-]{0,62}@example\.invalid$/i.test(address) || address.includes("..")){
      inputRef.current.setCustomValidity("DEV: use @example.invalid");
      inputRef.current.reportValidity(); return;
    }
    inputRef.current.value="";
    await review.submitTest(address,{locale:lang,placement,page:testPage(loc)},honey.current?.value||"");
  };
  return <div ref={hostRef} className={"pa-nl-review-capture"+(dark?" pa-nl-review-capture-dark":"")}>
    {status==="idle"?<>
      <p id={consentId} className="pa-nl-review-consent">{copy[8]} <a href={"/" + lang + "/legal/privacy"} target="_blank" rel="noopener noreferrer">{copy[9]}</a></p>
      <div className="pa-nl-review-email">
        <input ref={inputRef} type="email" required maxLength={254} autoComplete="off" inputMode="email" placeholder={copy[6]} aria-label={copy[6]} aria-describedby={consentId} onInput={e=>e.currentTarget.setCustomValidity("")} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void submit(); } }} />
        <button type="button" className="pa-nl-review-button" disabled={busy} onClick={()=>void submit()}>{copy[7]}</button>
      </div>
      <input ref={honey} type="text" name="website" tabIndex={-1} autoComplete="off" hidden aria-hidden="true"/>
      <small>DEV · Synthetic tests only: preview@example.invalid</small>
    </>:<div className="pa-nl-review-result" role="status" aria-live="polite">
      <p>{copy[10]}</p>
    </div>}
    {feedback&&<small role="status">{feedback}</small>}
    {stats&&<small data-newsletter-sandbox-stats>MailUp mock · {stats.group} · EN · Subscribed {stats.subscribed} · In group {stats.synced} · Welcome queued {stats.welcomeQueued} · Retry {stats.retry}</small>}
    {!!stats?.retry&&<button type="button" className="pa-nl-review-button" disabled={busy} onClick={()=>void review.retryTest()}>DEV · Retry mock sync</button>}
  </div>;
}

/** Mount immediately before the real footer; never both designs on one page. */
export function NewsletterPreviewBlock() {
  const { variant } = useNewsletterVisualPreview();
  const { copy } = useCopy();
  useEffect(() => {
    if (!variant || window.location.hash !== "#newsletter-preview") return;
    const frame = requestAnimationFrame(() => document.getElementById("newsletter-preview")?.scrollIntoView({block:"start"}));
    return () => cancelAnimationFrame(frame);
  }, [variant]);
  if (!variant) return null;
  const editorial = variant === "editorial";
  return <section id="newsletter-preview" data-newsletter-review={variant} className={"pa-nl-review-section" + (editorial ? " pa-nl-review-editorial" : "")} aria-labelledby="newsletter-preview-heading">
    <div className="pa-nl-review-block">
      <img className="pa-nl-review-photo" src={editorial ? "/hero/home-pool-twilight.webp" : "/hero/home-carcavelos-cover-1280.webp"} alt="" loading="lazy" decoding="async" />
      <div className="pa-nl-review-content">
        <h2 id="newsletter-preview-heading">{copy[editorial ? 4 : 0]}</h2>
        <p className="pa-nl-review-description">{copy[editorial ? 5 : 1]}</p>
        <PreviewCapture dark={editorial} placement={editorial?"editorial":"footer"} />
      </div>
    </div>
  </section>;
}

/** Deliberately manual in review mode. No automatic campaign triggers. */
function NewsletterPreviewPopup() {
  const { popup, setPopup } = useNewsletterVisualPreview();
  const { copy } = useCopy();
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = () => document.getElementById("newsletter-review-open")?.focus();
  if (popup === "invitation") return <aside className="pa-nl-review-invitation" aria-label={copy[2]}>
    <span>{copy[2]}</span>
    <button className="pa-nl-review-button" type="button" onClick={() => setPopup("dialog")}>{copy[7]}</button>
    <button className="pa-nl-review-invitation-close" type="button" aria-label={copy[11]} onClick={() => {setPopup("closed");returnFocus();}}>×</button>
  </aside>;
  return <Dialog.Root open={popup === "dialog"} onOpenChange={open => { if (!open) setPopup("closed"); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="pa-nl-review-overlay" />
      <Dialog.Content className="pa-nl-review-popup" onOpenAutoFocus={e => {e.preventDefault();closeRef.current?.focus();}} onCloseAutoFocus={e => {e.preventDefault();returnFocus();}}>
        <Dialog.Close asChild><button ref={closeRef} type="button" className="pa-nl-review-close" aria-label={copy[11]}>×</button></Dialog.Close>
        <img className="pa-nl-review-photo" src="/hero/home-cliff-villa-768.webp" alt="" decoding="async" />
        <div className="pa-nl-review-content">
          <Dialog.Title className="pa-nl-review-title">{copy[2]}</Dialog.Title>
          <Dialog.Description className="pa-nl-review-description">{copy[3]}</Dialog.Description>
          <PreviewCapture placement="popup" />
          <Dialog.Close asChild><button type="button" className="pa-nl-review-not-now">{copy[11]}</button></Dialog.Close>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}


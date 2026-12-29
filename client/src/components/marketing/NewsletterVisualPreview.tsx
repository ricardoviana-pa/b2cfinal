import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import "./NewsletterVisualPreview.css";

// Isolated visual review. No API, marketing, analytics or email-provider imports.
const DEV_HOST = "b2c-dev.onrender.com";
const KEY = "pa-newsletter-visual-review";
const COPY: Record<string, readonly string[]> = {
  "en": [
    "Discover a more private Portugal.",
    "Exceptional homes, curated escapes and exclusive offers, delivered to your inbox.",
    "Somewhere extraordinary awaits.",
    "Be the first to discover remarkable homes and inspiration for your next escape.",
    "Let Portugal inspire your next escape.",
    "Travel stories, exceptional stays and experiences worth travelling for.",
    "Your email address",
    "Join our private list",
    "By subscribing, you agree to receive marketing emails in English from Portugal Active. You can unsubscribe at any time.",
    "Privacy Policy",
    "Check your inbox to confirm your subscription.",
    "Confirm subscription",
    "Your subscription is confirmed.",
    "Not now"
  ],
  "es": [
    "Descubre un Portugal más privado.",
    "Casas excepcionales, escapadas seleccionadas y ofertas exclusivas, directamente en tu correo.",
    "Te espera un lugar extraordinario.",
    "Descubre antes que nadie nuevas casas e inspiración para tu próxima escapada.",
    "Deja que Portugal inspire tu próxima escapada.",
    "Historias de viaje, estancias excepcionales y experiencias que merecen un viaje.",
    "Tu correo electrónico",
    "Únete a nuestra lista privada",
    "Al suscribirte, aceptas recibir emails de marketing en inglés de Portugal Active. Puedes darte de baja en cualquier momento.",
    "Política de privacidad",
    "Revisa tu correo para confirmar tu suscripción.",
    "Confirmar suscripción",
    "Tu suscripción está confirmada.",
    "Ahora no"
  ],
  "pt": [
    "Descubra um Portugal mais privado.",
    "Casas excecionais, escapadas selecionadas e ofertas exclusivas, diretamente no seu email.",
    "Um lugar extraordinário espera por si.",
    "Descubra em primeira mão novas casas e inspiração para a sua próxima escapada.",
    "Deixe Portugal inspirar a sua próxima escapada.",
    "Histórias de viagem, estadias excecionais e experiências que merecem uma viagem.",
    "O seu email",
    "Junte-se à nossa lista privada",
    "Ao subscrever, aceita receber emails de marketing em inglês da Portugal Active. Pode cancelar a subscrição a qualquer momento.",
    "Política de privacidade",
    "Consulte o seu email para confirmar a subscrição.",
    "Confirmar subscrição",
    "A sua subscrição está confirmada.",
    "Agora não"
  ],
  "fr": [
    "Découvrez un Portugal plus intime.",
    "Des maisons d’exception, des escapades choisies et des offres exclusives, directement dans votre boîte mail.",
    "Un lieu extraordinaire vous attend.",
    "Découvrez en avant-première de nouvelles maisons et des idées pour votre prochaine escapade.",
    "Laissez le Portugal inspirer votre prochaine escapade.",
    "Récits de voyage, séjours d’exception et expériences qui valent le détour.",
    "Votre adresse e-mail",
    "Rejoignez notre liste privée",
    "En vous inscrivant, vous acceptez de recevoir des e-mails marketing en anglais de Portugal Active. Vous pouvez vous désinscrire à tout moment.",
    "Politique de confidentialité",
    "Consultez votre boîte mail pour confirmer votre inscription.",
    "Confirmer l’inscription",
    "Votre inscription est confirmée.",
    "Pas maintenant"
  ],
  "de": [
    "Entdecken Sie ein privateres Portugal.",
    "Außergewöhnliche Häuser, ausgewählte Auszeiten und exklusive Angebote direkt in Ihrem Postfach.",
    "Ein außergewöhnlicher Ort erwartet Sie.",
    "Entdecken Sie als Erste neue Häuser und Inspiration für Ihre nächste Auszeit.",
    "Lassen Sie Portugal Ihre nächste Auszeit inspirieren.",
    "Reisegeschichten, besondere Aufenthalte und unvergessliche Erlebnisse.",
    "Ihre E-Mail-Adresse",
    "Für unsere private Liste anmelden",
    "Mit Ihrer Anmeldung stimmen Sie Marketing-E-Mails von Portugal Active auf Englisch zu. Sie können sich jederzeit abmelden.",
    "Datenschutzerklärung",
    "Bitte bestätigen Sie Ihre Anmeldung über Ihr E-Mail-Postfach.",
    "Anmeldung bestätigen",
    "Ihre Anmeldung ist bestätigt.",
    "Nicht jetzt"
  ],
  "it": [
    "Scopri un Portogallo più riservato.",
    "Dimore eccezionali, soggiorni selezionati e offerte esclusive, direttamente nella tua casella di posta.",
    "Un luogo straordinario ti aspetta.",
    "Scopri in anteprima nuove dimore e idee per la tua prossima vacanza.",
    "Lascia che il Portogallo ispiri la tua prossima fuga.",
    "Storie di viaggio, soggiorni eccezionali ed esperienze che meritano un viaggio.",
    "Il tuo indirizzo email",
    "Iscriviti alla nostra lista privata",
    "Iscrivendoti, accetti di ricevere email di marketing in inglese da Portugal Active. Puoi annullare l’iscrizione in qualsiasi momento.",
    "Informativa sulla privacy",
    "Controlla la posta per confermare l’iscrizione.",
    "Conferma l’iscrizione",
    "La tua iscrizione è confermata.",
    "Non ora"
  ],
  "nl": [
    "Ontdek een meer privé Portugal.",
    "Bijzondere huizen, zorgvuldig gekozen vakanties en exclusieve aanbiedingen, rechtstreeks in je inbox.",
    "Een bijzondere plek wacht op je.",
    "Ontdek als eerste nieuwe huizen en inspiratie voor je volgende vakantie.",
    "Laat Portugal je volgende vakantie inspireren.",
    "Reisverhalen, bijzondere verblijven en ervaringen die de reis waard zijn.",
    "Je e-mailadres",
    "Meld je aan voor onze privélijst",
    "Door je aan te melden, stem je in met Engelstalige marketingmails van Portugal Active. Je kunt je op elk moment afmelden.",
    "Privacybeleid",
    "Controleer je inbox om je aanmelding te bevestigen.",
    "Aanmelding bevestigen",
    "Je aanmelding is bevestigd.",
    "Niet nu"
  ],
  "fi": [
    "Tutustu yksityisempään Portugaliin.",
    "Upeat kodit, valikoidut lomat ja eksklusiiviset tarjoukset suoraan sähköpostiisi.",
    "Jotain ainutlaatuista odottaa sinua.",
    "Tutustu ensimmäisten joukossa uusiin koteihin ja löydä inspiraatiota seuraavalle lomallesi.",
    "Anna Portugalin inspiroida seuraavaa lomaasi.",
    "Matkatarinoita, ainutlaatuisia majoituksia ja matkan arvoisia elämyksiä.",
    "Sähköpostiosoitteesi",
    "Liity yksityiselle listallemme",
    "Liittymällä hyväksyt Portugal Activen englanninkieliset markkinointiviestit. Voit peruuttaa tilauksen milloin tahansa.",
    "Tietosuojakäytäntö",
    "Vahvista tilauksesi sähköpostistasi.",
    "Vahvista tilaus",
    "Tilauksesi on vahvistettu.",
    "Ei nyt"
  ],
  "sv": [
    "Upptäck ett mer privat Portugal.",
    "Exceptionella hem, handplockade resor och exklusiva erbjudanden direkt i din inkorg.",
    "En extraordinär plats väntar på dig.",
    "Upptäck nya hem och inspiration till din nästa semester före alla andra.",
    "Låt Portugal inspirera din nästa semester.",
    "Reseberättelser, exceptionella vistelser och upplevelser värda en resa.",
    "Din e-postadress",
    "Gå med i vår privata lista",
    "Genom att prenumerera godkänner du marknadsföringsmejl på engelska från Portugal Active. Du kan avsluta prenumerationen när som helst.",
    "Integritetspolicy",
    "Kontrollera din inkorg för att bekräfta prenumerationen.",
    "Bekräfta prenumerationen",
    "Din prenumeration är bekräftad.",
    "Inte nu"
  ]
};
type Variant = "footer" | "editorial" | null;
type Status = "idle" | "pending" | "confirmed";
type Popup = "closed" | "invitation" | "dialog";
type Preview = {
  active: boolean; variant: Variant; status: Status; popup: Popup;
  setStatus: (status: Status) => void; openPopup: () => void;
  setPopup: (popup: Popup) => void; reset: () => void; exit: () => void;
};
const noop = () => {};
const PreviewContext = createContext<Preview>({active:false,variant:null,status:"idle",popup:"closed",setStatus:noop,openPopup:noop,setPopup:noop,reset:noop,exit:noop});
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
export function NewsletterVisualPreviewProvider({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [popup, setPopup] = useState<Popup>("closed");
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
    setPopup("closed");
  }, [location]);
  const variant = active ? newsletterReviewVariant(location) : null;
  const exit = () => {
    if (!isReviewHost()) return;
    try { sessionStorage.removeItem(KEY); } catch {}
    const url = new URL(window.location.href);
    url.searchParams.delete("newsletter-preview");
    if (url.hash === "#newsletter-preview") url.hash = "";
    window.history.replaceState(window.history.state,"",url);
    setActive(false); setStatus("idle"); setPopup("closed");
  };
  const openPopup = () => {
    if (!variant || !isReviewHost()) return;
    setPopup(window.matchMedia("(max-width: 767px)").matches ? "invitation" : "dialog");
  };
  const value = { active, variant, status, popup: variant ? popup : "closed" as Popup,
    setStatus, openPopup, setPopup, reset: () => setStatus("idle"), exit };
  return <PreviewContext.Provider value={value}>{children}{variant && <NewsletterPreviewPopup />}</PreviewContext.Provider>;
}

function PreviewCapture({ dark = false }: { dark?: boolean }) {
  const { status, setStatus } = useNewsletterVisualPreview();
  const { copy, lang } = useCopy();
  const inputRef = useRef<HTMLInputElement>(null);
  const consentId = useId();
  const submit = () => {
    if (!isReviewHost() || !inputRef.current?.reportValidity()) return;
    // The address is never stored, submitted or logged. Clear the uncontrolled field.
    inputRef.current.value = "";
    setStatus("pending");
  };
  if (status !== "idle") return <div className="pa-nl-review-result" role="status" aria-live="polite">
    <p>{status === "pending" ? copy[10] : copy[12]}</p>
    {status === "pending" && <button type="button" className="pa-nl-review-button" onClick={() => setStatus("confirmed")}>DEV · {copy[11]}</button>}
  </div>;
  return <div className={"pa-nl-review-capture" + (dark ? " pa-nl-review-capture-dark" : "")}>
    <p id={consentId} className="pa-nl-review-consent">{copy[8]} <a href={"/" + lang + "/legal/privacy"} target="_blank" rel="noopener noreferrer">{copy[9]}</a></p>
    <div className="pa-nl-review-email">
      <input ref={inputRef} type="email" required maxLength={254} autoComplete="off" inputMode="email" placeholder={copy[6]} aria-label={copy[6]} aria-describedby={consentId} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); submit(); } }} />
      <button type="button" className="pa-nl-review-button" onClick={submit}>{copy[7]}</button>
    </div>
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
        <PreviewCapture dark={editorial} />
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
    <button className="pa-nl-review-invitation-close" type="button" aria-label={copy[13]} onClick={() => {setPopup("closed");returnFocus();}}>×</button>
  </aside>;
  return <Dialog.Root open={popup === "dialog"} onOpenChange={open => { if (!open) setPopup("closed"); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="pa-nl-review-overlay" />
      <Dialog.Content className="pa-nl-review-popup" onOpenAutoFocus={e => {e.preventDefault();closeRef.current?.focus();}} onCloseAutoFocus={e => {e.preventDefault();returnFocus();}}>
        <Dialog.Close asChild><button ref={closeRef} type="button" className="pa-nl-review-close" aria-label={copy[13]}>×</button></Dialog.Close>
        <img className="pa-nl-review-photo" src="/hero/home-cliff-villa-768.webp" alt="" decoding="async" />
        <div className="pa-nl-review-content">
          <Dialog.Title className="pa-nl-review-title">{copy[2]}</Dialog.Title>
          <Dialog.Description className="pa-nl-review-description">{copy[3]}</Dialog.Description>
          <PreviewCapture />
          <Dialog.Close asChild><button type="button" className="pa-nl-review-not-now">{copy[13]}</button></Dialog.Close>
        </div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

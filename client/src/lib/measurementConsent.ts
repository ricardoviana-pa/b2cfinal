import { isLiveSiteHostname } from "@shared/deployment";
import { VISIT_ORIGIN_STORAGE_KEY } from "@shared/visit-origin";
/** Opt-out (10 Dec 2026, decided by Ricardo, replaces the 8 Oct opt-in):
 *  measurement is on for every visitor until they choose "Apenas essenciais".
 *  Google consent defaults to `granted` unless that refusal is stored; a refusal
 *  is respected from then on (Google back to `denied` with ads_data_redaction,
 *  Meta/Clarity/OpenAI revoked, measurement cookies cleared). Meta and Clarity
 *  tags stay gated inside GTM (additional consent `ad_storage` /
 *  `analytics_storage`), so they follow the same state. */
/** Granular choice (10 dez 2026, pedido do Ricardo): "Personalizar" in the
 *  banner lets the visitor turn off analytics and/or advertising separately.
 *  'analytics' = only analytics kept, 'marketing' = only advertising kept. */
export type CookieChoice = 'all' | 'essential' | 'analytics' | 'marketing';
export type CookieCategories = { analytics: boolean; marketing: boolean };
export const COOKIE_CHOICE_KEY = 'pa-cookies-consent';
// Bumped whenever earlier grants must be asked again; denials ("essential")
// are always kept. v2: grants did not name OpenAI. v3 (10 dez 2026, pedido do
// Ricardo): fresh start with the opt-out banner; earlier "Aceitar tudo" answers
// are cleared, earlier refusals stay respected.
const CURRENT_ALL_GRANT = 'all-v3';
const STORED_PARTIAL: Record<string, CookieChoice> = { 'analytics-v3': 'analytics', 'marketing-v3': 'marketing' };
const PARTIAL_KEY: Partial<Record<CookieChoice, string>> = { analytics: 'analytics-v3', marketing: 'marketing-v3' };
export const COOKIE_PREFERENCES_EVENT = 'pa:cookie-preferences';
export const COOKIE_CHOICE_EVENT = 'pa:cookie-choice';
const SESSION_DENIAL_KEY = 'pa-cookies-denied';

type ConsentState = 'granted' | 'denied';
type ClarityFunction = ((...args: unknown[]) => void) & { q?: unknown[][] };

declare global {
  interface Window {
    dataLayer: (Record<string, unknown> | IArguments)[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    oaiq?: (...args: unknown[]) => void;
    clarity?: ClarityFunction;
  }
}

let initialized = false;
let choice: CookieChoice | null = null;
let gtmLoaded = false;
/** True once Meta/Clarity may have started in this document (GTM loaded with a grant). */
let vendorsMayBeActive = false;
export const CONSENT_GRANTED_EVENT = 'pa_consent_granted';
let preferencesRequested = false;

/** Opt-out: each category is on until the visitor turns it off. */
function categoriesOf(value: CookieChoice | null = choice): CookieCategories {
  return {
    analytics: value !== 'essential' && value !== 'marketing',
    marketing: value !== 'essential' && value !== 'analytics',
  };
}

function choiceFor({ analytics, marketing }: CookieCategories): CookieChoice {
  if (analytics && marketing) return 'all';
  if (analytics) return 'analytics';
  if (marketing) return 'marketing';
  return 'essential';
}

/** Any optional measurement on (until "Apenas essenciais"). */
function measurementGranted(value: CookieChoice | null = choice): boolean {
  const c = categoriesOf(value);
  return c.analytics || c.marketing;
}

function storedChoice(): CookieChoice | null {
  try {
    const denial = window.sessionStorage.getItem(SESSION_DENIAL_KEY);
    if (denial === '1' || denial === 'essential') return 'essential';
    if (denial === 'analytics' || denial === 'marketing') return denial;
  } catch { /* Storage can be unavailable in private/embedded browsers. */ }
  try {
    const value = window.localStorage.getItem(COOKIE_CHOICE_KEY);
    if (value === CURRENT_ALL_GRANT) return 'all';
    if (value === 'essential') return 'essential';
    return (value && STORED_PARTIAL[value]) || null;
  } catch { return null; }
}

function googleConsent({ analytics, marketing }: CookieCategories) {
  const ads: ConsentState = marketing ? 'granted' : 'denied';
  return {
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
    analytics_storage: (analytics ? 'granted' : 'denied') as ConsentState,
  };
}

function updateConsent(categories: CookieCategories) {
  if (!isLiveSiteHostname(window.location.hostname)) return;
  window.gtag?.('consent', 'update', googleConsent(categories));
  const ads = categories.marketing ? 'granted' : 'denied';
  const analytics = categories.analytics ? 'granted' : 'denied';
  // Queue the decision before Clarity's script is injected by GTM.
  if (categories.analytics && !window.clarity) {
    const queue: ClarityFunction = (...args) => { (queue.q = queue.q || []).push(args); };
    window.clarity = queue;
  }
  window.clarity?.('consentv2', { ad_Storage: ads, analytics_Storage: analytics });
  window.fbq?.('consent', categories.marketing ? 'grant' : 'revoke');
  // The GTM base tag must explicitly grant consent before initialization as well.
  try { window.oaiq?.('consent', categories.marketing); } catch { /* optional vendor must not break booking */ }
}

const ANALYTICS_COOKIES = /^(_ga($|_)|_gid$|_gat($|_)|_clck$|_clsk$)/;
const MARKETING_COOKIES = /^(_gcl_|_fbi$|_fbp$|_fbc$|__oppref$|__obref$)/;

function clearMeasurementCookies(categories: CookieCategories = { analytics: false, marketing: false }) {
  if (!isLiveSiteHostname(window.location.hostname)) return;
  // Only known measurement cookies of the refused categories. Booking, login and basket storage are untouched.
  const names = document.cookie.split(';').map(part => part.split('=')[0].trim())
    .filter(name => (!categories.analytics && ANALYTICS_COOKIES.test(name)) || (!categories.marketing && MARKETING_COOKIES.test(name)));
  const host = window.location.hostname;
  const domains = ['', host];
  if (host === 'portugalactive.com' || host.endsWith('.portugalactive.com')) domains.push('portugalactive.com');
  for (const name of names) {
    for (const domain of new Set(domains)) {
      document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${domain ? `; Domain=${domain}` : ''}`;
    }
  }
}

/** Armazenamento de primeira parte que só existe com "Aceitar tudo" (origem
 *  da visita, lib/visitOrigin.ts). Sai em qualquer domínio, não só no live. */
function clearMeasurementStorage() {
  try { window.localStorage.removeItem(VISIT_ORIGIN_STORAGE_KEY); } catch { /* unavailable */ }
}

function loadMeasurement() {
  if (gtmLoaded || !isLiveSiteHostname(window.location.hostname)) return;
  gtmLoaded = true;
  if (measurementGranted()) vendorsMayBeActive = true;
  window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-TRPCDT3';
  script.dataset.paMeasurement = 'gtm';
  document.head.appendChild(script);
}

function startWhenReady() {
  if (document.readyState === 'complete') window.setTimeout(loadMeasurement, 100);
  // bootstrapMeasurement already registered the load listener if needed.
}

export function getCookieChoice(): CookieChoice | null {
  return typeof window === 'undefined' ? null : choice;
}

/** Inspeção do dataLayer fora do live (DEV, previews, localhost): com
 *  `localStorage['pa-dl-debug'] = '1'` os eventos entram no window.dataLayer e
 *  aparecem na consola. O GTM nunca carrega fora do live, por isso nada sai do
 *  browser. Serve para rever payloads no preview antes de um deploy. */
export const DATALAYER_DEBUG_KEY = 'pa-dl-debug';
export function dataLayerDebugEnabled(): boolean {
  if (typeof window === 'undefined' || isLiveSiteHostname(window.location.hostname)) return false;
  try { return window.localStorage.getItem(DATALAYER_DEBUG_KEY) === '1'; } catch { return false; }
}

export function hasMeasurementConsent(): boolean {
  if (typeof window === 'undefined') return false;
  if (dataLayerDebugEnabled()) return true;
  return isLiveSiteHostname(window.location.hostname) && measurementGranted();
}

/** Opt-out state for modules that only need on/off (true until "Apenas essenciais"). */
export function isMeasurementGranted(): boolean {
  return typeof window !== 'undefined' && measurementGranted();
}

/** Current categories (opt-out: both on until turned off). */
export function getCookieCategories(): CookieCategories {
  return typeof window === 'undefined' ? { analytics: false, marketing: false } : categoriesOf();
}

/** Advertising on (Google Ads, Meta, OpenAI): enhanced conversions, Meta
 *  Conversions API signals and the visit's campaign origin depend on it. */
export function isMarketingGranted(): boolean {
  return typeof window !== 'undefined' && categoriesOf().marketing;
}

export function hasMarketingConsent(): boolean {
  if (typeof window === 'undefined') return false;
  if (dataLayerDebugEnabled()) return true;
  return isLiveSiteHostname(window.location.hostname) && categoriesOf().marketing;
}

export function willReloadForEssential(): boolean {
  return vendorsMayBeActive;
}

export function openCookiePreferences(): void {
  preferencesRequested = true;
  window.dispatchEvent(new Event(COOKIE_PREFERENCES_EVENT));
}

export function consumeCookiePreferencesRequest(): boolean {
  const requested = preferencesRequested;
  preferencesRequested = false;
  return requested;
}

function applyChoice(value: CookieChoice | null) {
  const hadVendors = vendorsMayBeActive;
  const before = categoriesOf();
  const after = categoriesOf(value);
  choice = value;
  updateConsent(after);
  const newlyGranted = (after.analytics && !before.analytics) || (after.marketing && !before.marketing);
  const revoked = (before.analytics && !after.analytics) || (before.marketing && !after.marketing);
  if (newlyGranted && gtmLoaded && isLiveSiteHostname(window.location.hostname)) {
    // GTM already ran its page-load triggers while consent was denied, so the
    // gated Meta/Clarity tags need an explicit event to start on this page.
    vendorsMayBeActive = true;
    window.dataLayer.push({ event: CONSENT_GRANTED_EVENT });
  }
  if (!after.analytics || !after.marketing) clearMeasurementCookies(after);
  if (!after.marketing) clearMeasurementStorage();
  window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT));
  if (after.analytics || after.marketing) startWhenReady();
  // A loaded recording library cannot be unloaded reliably in an SPA. Revocation
  // is signalled first, then a fresh document keeps the refused vendors absent.
  // GTM itself stays (Google tags fall back to cookieless pings).
  if (revoked && hadVendors) window.location.reload();
}

export function saveCookieChoice(value: CookieChoice): void {
  try {
    window.localStorage.setItem(COOKIE_CHOICE_KEY, value === 'all' ? CURRENT_ALL_GRANT : (PARTIAL_KEY[value] ?? value));
    window.sessionStorage.removeItem(SESSION_DENIAL_KEY);
  } catch {
    if (value !== 'all') {
      // Avoid restoring an earlier wider choice after a quota/write failure.
      try { window.localStorage.removeItem(COOKIE_CHOICE_KEY); } catch { /* unavailable */ }
      try { window.sessionStorage.setItem(SESSION_DENIAL_KEY, value === 'essential' ? '1' : value); } catch { /* unavailable */ }
    }
  }
  applyChoice(value);
}

/** "Personalizar": save the categories the visitor left on. */
export function saveCookieCategories(categories: CookieCategories): void {
  saveCookieChoice(choiceFor(categories));
}

export function bootstrapMeasurement(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  choice = storedChoice();
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  const categories = categoriesOf();
  window.gtag('consent', 'default', googleConsent(categories));
  // Advertising refused: Google Ads only sends redacted cookieless pings.
  if (!categories.marketing) { window.gtag('set', 'ads_data_redaction', true); clearMeasurementStorage(); }
  if (!categories.analytics || !categories.marketing) clearMeasurementCookies(categories);
  if (categories.analytics || categories.marketing) updateConsent(categories);
  if (document.readyState === 'complete') startWhenReady();
  else window.addEventListener('load', () => window.setTimeout(loadMeasurement, 100), { once: true });
  window.addEventListener('storage', event => {
    if (event.key !== COOKIE_CHOICE_KEY && event.key !== null) return;
    // A decision in another tab wins over this tab's fallback.
    try { window.sessionStorage.removeItem(SESSION_DENIAL_KEY); } catch { /* unavailable */ }
    applyChoice(storedChoice());
  });
}

bootstrapMeasurement();

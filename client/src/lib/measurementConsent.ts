import { isLiveSiteHostname } from "@shared/deployment";
import { VISIT_ORIGIN_STORAGE_KEY } from "@shared/visit-origin";
/** Opt-out (10 Dec 2026, decided by Ricardo, replaces the 8 Oct opt-in):
 *  measurement is on for every visitor until they choose "Apenas essenciais".
 *  Google consent defaults to `granted` unless that refusal is stored; a refusal
 *  is respected from then on (Google back to `denied` with ads_data_redaction,
 *  Meta/Clarity/OpenAI revoked, measurement cookies cleared). Meta and Clarity
 *  tags stay gated inside GTM (additional consent `ad_storage` /
 *  `analytics_storage`), so they follow the same state. */
export type CookieChoice = 'all' | 'essential';
export const COOKIE_CHOICE_KEY = 'pa-cookies-consent';
// Bumped whenever earlier grants must be asked again; denials ("essential")
// are always kept. v2: grants did not name OpenAI. v3 (10 dez 2026, pedido do
// Ricardo): fresh start with the opt-out banner; earlier "Aceitar tudo" answers
// are cleared, earlier refusals stay respected.
const CURRENT_ALL_GRANT = 'all-v3';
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

/** Opt-out: only an explicit "Apenas essenciais" turns measurement off. */
function measurementGranted(value: CookieChoice | null = choice): boolean {
  return value !== 'essential';
}

function storedChoice(): CookieChoice | null {
  try {
    if (window.sessionStorage.getItem(SESSION_DENIAL_KEY) === '1') return 'essential';
  } catch { /* Storage can be unavailable in private/embedded browsers. */ }
  try {
    const value = window.localStorage.getItem(COOKIE_CHOICE_KEY);
    return value === CURRENT_ALL_GRANT ? 'all' : value === 'essential' ? 'essential' : null;
  } catch { return null; }
}

function googleConsent(state: ConsentState) {
  return {
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: state,
    analytics_storage: state,
  };
}

function updateConsent(granted: boolean) {
  if (!isLiveSiteHostname(window.location.hostname)) return;
  const state = granted ? 'granted' : 'denied';
  window.gtag?.('consent', 'update', googleConsent(state));
  // Queue the decision before Clarity's script is injected by GTM.
  if (granted && !window.clarity) {
    const queue: ClarityFunction = (...args) => { (queue.q = queue.q || []).push(args); };
    window.clarity = queue;
  }
  window.clarity?.('consentv2', { ad_Storage: state, analytics_Storage: state });
  window.fbq?.('consent', granted ? 'grant' : 'revoke');
  // The GTM base tag must explicitly grant consent before initialization as well.
  try { window.oaiq?.('consent', granted); } catch { /* optional vendor must not break booking */ }
}

function clearMeasurementCookies() {
  if (!isLiveSiteHostname(window.location.hostname)) return;
  // Only known measurement cookies. Booking, login and basket storage are untouched.
  const names = document.cookie.split(';').map(part => part.split('=')[0].trim())
    .filter(name => /^(_ga($|_)|_gid$|_gat($|_)|_gcl_|_fbi$|_fbp$|_fbc$|_clck$|_clsk$|__oppref$|__obref$)/.test(name));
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
  const wasGranted = measurementGranted();
  const granted = measurementGranted(value);
  choice = value;
  updateConsent(granted);
  if (granted && !wasGranted && gtmLoaded && isLiveSiteHostname(window.location.hostname)) {
    // GTM already ran its page-load triggers while consent was denied, so the
    // gated Meta/Clarity tags need an explicit event to start on this page.
    vendorsMayBeActive = true;
    window.dataLayer.push({ event: CONSENT_GRANTED_EVENT });
  }
  if (!granted) { clearMeasurementCookies(); clearMeasurementStorage(); }
  window.dispatchEvent(new Event(COOKIE_CHOICE_EVENT));
  if (granted) startWhenReady();
  // A loaded recording library cannot be unloaded reliably in an SPA. Revocation
  // is signalled first, then a fresh document keeps Meta/Clarity absent. GTM
  // itself stays (Google tags fall back to cookieless pings).
  else if (hadVendors) window.location.reload();
}

export function saveCookieChoice(value: CookieChoice): void {
  try {
    window.localStorage.setItem(COOKIE_CHOICE_KEY, value === 'all' ? CURRENT_ALL_GRANT : value);
    window.sessionStorage.removeItem(SESSION_DENIAL_KEY);
  } catch {
    if (value === 'essential') {
      // Avoid restoring a legacy "all" choice after a quota/write failure.
      try { window.localStorage.removeItem(COOKIE_CHOICE_KEY); } catch { /* unavailable */ }
      try { window.sessionStorage.setItem(SESSION_DENIAL_KEY, '1'); } catch { /* unavailable */ }
    }
  }
  applyChoice(value);
}

export function bootstrapMeasurement(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  choice = storedChoice();
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  const granted = measurementGranted();
  window.gtag('consent', 'default', googleConsent(granted ? 'granted' : 'denied'));
  if (granted) updateConsent(true);
  else {
    // Refused: Google tags only send redacted cookieless pings.
    window.gtag('set', 'ads_data_redaction', true);
    clearMeasurementCookies(); clearMeasurementStorage();
  }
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

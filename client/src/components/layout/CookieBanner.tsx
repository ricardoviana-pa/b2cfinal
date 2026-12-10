/* ==========================================================================
   COOKIE BANNER — Optional measurement preferences
   High-visibility bottom bar matching Portugal Active design language
   ========================================================================== */

import { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { COOKIE_CHOICE_EVENT, COOKIE_PREFERENCES_EVENT, consumeCookiePreferencesRequest, getCookieChoice, saveCookieChoice, willReloadForEssential } from '@/lib/measurementConsent';
import { COOKIE_BANNER_OPEN_ATTR } from '@/lib/fixedBottom';
import { isLiveSiteHostname } from '@shared/deployment';
import { isHomePath } from '@/lib/languageSuggestion';

/** The banner opens by itself only on the homepage, this long after arrival
 *  (10 dez 2026, pedido do Ricardo). "Cookie settings" opens it at once anywhere. */
export const COOKIE_BANNER_DELAY_MS = 3500;

// Aggregate initial banner exposures and decisions, without identity or browsing history.
let impressionDevice: 'mobile' | 'desktop' | null = null;
let decisionRecorded = false;
function reportBanner(event: 'impression' | 'accept' | 'essential', device: 'mobile' | 'desktop') {
  if (!isLiveSiteHostname(window.location.hostname)) return;
  void fetch('/api/cookie-banner-metrics', {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event, device }),
  }).catch(() => { /* Measurement must never interfere with a choice. */ });
}
function reportInitialImpression() {
  if (getCookieChoice() !== null || impressionDevice !== null) return;
  impressionDevice = window.matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop';
  reportBanner('impression', impressionDevice);
}
function reportInitialDecision(event: 'accept' | 'essential') {
  if (getCookieChoice() !== null || decisionRecorded) return;
  reportInitialImpression();
  if (impressionDevice !== null) {
    decisionRecorded = true;
    reportBanner(event, impressionDevice);
  }
}

export default function CookieBanner() {
  const { t } = useTranslation();
  const [location] = useLocation();
  const onHome = isHomePath(location);
  const [visible, setVisible] = useState(false);
  const [reloadNotice, setReloadNotice] = useState(false);
  /** Opened from "Cookie settings": stays open on any page until a choice. */
  const requestedRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // "Cookie settings" (footer, cookie policy page): open at once, on any page.
  useEffect(() => {
    const open = () => {
      consumeCookiePreferencesRequest();
      requestedRef.current = true;
      setReloadNotice(willReloadForEssential() || getCookieChoice() === 'all');
      setVisible(true);
    };
    const sync = () => { if (getCookieChoice()) { requestedRef.current = false; setVisible(false); } };
    window.addEventListener(COOKIE_PREFERENCES_EVENT, open);
    window.addEventListener(COOKIE_CHOICE_EVENT, sync);
    if (consumeCookiePreferencesRequest()) open();
    return () => {
      window.removeEventListener(COOKIE_PREFERENCES_EVENT, open);
      window.removeEventListener(COOKIE_CHOICE_EVENT, sync);
    };
  }, []);

  // Without a choice: only on the homepage, COOKIE_BANNER_DELAY_MS after
  // arriving there; leaving the homepage closes it (unless opened by request).
  useEffect(() => {
    if (requestedRef.current || getCookieChoice()) return;
    if (!onHome) { setVisible(false); return; }
    const timer = window.setTimeout(() => {
      if (requestedRef.current || getCookieChoice()) return;
      setReloadNotice(willReloadForEssential());
      setVisible(true);
    }, COOKIE_BANNER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [onHome]);

  // Publish the banner's real height as --cookie-banner-h so fixed/bottom UI
  // elsewhere (e.g. the checkout bottom bar) can sit above it instead of
  // being covered by this z-[60] overlay — and mark <html> while it is open,
  // for what steps aside instead (lib/fixedBottom.ts, COOKIE_BANNER_OPEN_ATTR).
  useEffect(() => {
    const root = document.documentElement;
    if (!visible || !wrapperRef.current) {
      root.style.setProperty('--cookie-banner-h', '0px');
      root.removeAttribute(COOKIE_BANNER_OPEN_ATTR);
      return;
    }
    const el = wrapperRef.current;
    reportInitialImpression();
    const update = () => root.style.setProperty('--cookie-banner-h', `${el.offsetHeight}px`);
    update();
    root.setAttribute(COOKIE_BANNER_OPEN_ATTR, '');
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.setProperty('--cookie-banner-h', '0px');
      root.removeAttribute(COOKIE_BANNER_OPEN_ATTR);
    };
  }, [visible]);

  const handleAcceptAll = () => {
    reportInitialDecision('accept');
    saveCookieChoice('all');
    setVisible(false);
  };

  const handleEssentialOnly = () => {
    reportInitialDecision('essential');
    saveCookieChoice('essential');
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      ref={wrapperRef}
      role="region"
      aria-label={t('cookieBanner.title')}
      data-cookie-banner=""
      className="fixed bottom-0 left-0 right-0 z-[60]"
      style={{
        background: '#E5DACA',
        animation: 'cookieSlideUp 0.5s cubic-bezier(0.16,1,0.3,1)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Brand accent */}
      <div className="h-[3px] bg-[#8B7355]" />

      <div
        className="bg-[#E5DACA] shadow-[0_-8px_28px_rgba(26,26,24,0.18)]"
      >
        {/* On a phone the banner is as short as its text allows: smaller,
            tighter text and the two buttons side by side. The two choices remain clearly labeled and equally accessible.
            The text itself is the consent notice and is not cut. */}
        <div className="container py-4 md:py-5 px-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 md:gap-4">
            {/* Text — compact */}
            <div className="flex-1 min-w-0">
              <h2 className="text-[21px] md:text-[25px] leading-tight mb-1 text-[#1A1A18]" style={{ fontFamily: 'var(--font-display)' }}>{t('cookieBanner.title')}</h2>
              <p
                className="text-[13px] leading-snug md:text-[14px] md:leading-relaxed text-[#34322E]"
                style={{ fontFamily: 'var(--font-body)', fontWeight: 400 }}
              >
                {t('cookieBanner.description')}{' '}
                <Link
                  href="/legal/cookies"
                  className="text-[#725638] hover:text-[#1A1A18] underline underline-offset-2 transition-colors whitespace-nowrap"
                >
                  {t('cookieBanner.policyLink')}
                </Link>
              </p>
              {reloadNotice && <p className="mt-2 text-xs text-[#34322E]">{t('cookieBanner.reloadNotice')}</p>}
            </div>

            {/* Buttons — inline. On a phone each takes the width its label
                needs and the two share what is left: in two equal columns
                "ESSENTIELS UNIQUEMENT" (French) broke in two inside its
                button beside a one-line "ACCEPTER TOUT". */}
            <div className="flex gap-2 md:items-center md:gap-3 flex-shrink-0">
              <button
                type="button"
                onClick={handleEssentialOnly}
                className="pa-action flex-1 basis-auto md:flex-none px-2 md:px-4 xl:px-5 py-2 text-[12px] leading-tight font-medium max-md:tracking-[0.04em]! uppercase min-h-11 text-[#1A1A18] bg-transparent border border-[#8B7355] hover:bg-[#E9DFCF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#725638] transition-colors md:whitespace-nowrap"
              >
                {t('cookieBanner.essentialOnly')}
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="pa-action flex-1 basis-auto md:flex-none px-2 md:px-4 xl:px-5 py-2 text-[12px] leading-tight font-medium max-md:tracking-[0.04em]! uppercase min-h-11 text-white bg-[#725638] border border-[#725638] hover:bg-[#5D442C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#725638] transition-colors md:whitespace-nowrap"
              >
                {t('cookieBanner.acceptAll')}
              </button>
            </div>
          </div>
        </div>
      </div>
      <style>{`
        @keyframes cookieSlideUp {
          from { transform: translateY(100%); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          [data-cookie-banner] { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

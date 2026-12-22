/* ==========================================================================
   COOKIE BANNER — Optional measurement preferences
   Compact card in the bottom-right corner (full width on a phone), 10 dez 2026:
   short notice, "Personalizar" opens the categories (all on by default, as the
   site measures until a refusal) with "Apenas essenciais" and "Guardar".
   ========================================================================== */

import { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { COOKIE_CHOICE_EVENT, COOKIE_PREFERENCES_EVENT, consumeCookiePreferencesRequest, getCookieCategories, getCookieChoice, saveCookieCategories, saveCookieChoice, type CookieCategories } from '@/lib/measurementConsent';
import { COOKIE_BANNER_DISMISSED_KEY, COOKIE_BANNER_OPEN_ATTR, cookieBannerDismissed } from '@/lib/fixedBottom';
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
  /** "Personalizar" open: the categories and "Apenas essenciais" / "Guardar". */
  const [customizing, setCustomizing] = useState(false);
  const [categories, setCategories] = useState<CookieCategories>({ analytics: true, marketing: true });
  /** Opened from "Cookie settings": stays open on any page until a choice. */
  const requestedRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // "Cookie settings" (footer, cookie policy page): open at once, on any page.
  useEffect(() => {
    const open = () => {
      consumeCookiePreferencesRequest();
      requestedRef.current = true;
      setCustomizing(false);
      setCategories(getCookieCategories());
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
    if (requestedRef.current || getCookieChoice() || cookieBannerDismissed()) return;
    if (!onHome) { setVisible(false); return; }
    const timer = window.setTimeout(() => {
      if (requestedRef.current || getCookieChoice() || cookieBannerDismissed()) return;
      setCustomizing(false);
      setCategories(getCookieCategories());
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

  const handleClose = () => {
    try { window.sessionStorage.setItem(COOKIE_BANNER_DISMISSED_KEY, '1'); } catch { /* unavailable: closes for this page only */ }
    requestedRef.current = false;
    setVisible(false);
  };

  const handleCustomize = () => {
    setCategories(getCookieCategories());
    setCustomizing(true);
  };

  // Daily totals keep two outcomes: everything on counts as "accept", any
  // category turned off as "essential".
  const handleSave = () => {
    reportInitialDecision(categories.analytics && categories.marketing ? 'accept' : 'essential');
    saveCookieCategories(categories);
    setVisible(false);
  };

  if (!visible) return null;

  // Two equal halves, sentence-case labels at the banner's own text size.
  const small = 'pa-action flex-1 basis-0 min-w-0 px-2 py-1.5 text-[12px] leading-tight font-medium normal-case tracking-normal! min-h-11 sm:min-h-8! text-balance focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#725638] transition-colors';
  const secondary = `${small} text-[#1A1A18] bg-transparent border border-[#8B7355] hover:bg-[#EDE4D5]`;
  const primary = `${small} text-white bg-[#725638] border border-[#725638] hover:bg-[#5D442C]`;
  const option = (key: keyof CookieCategories, label: string, note: string) => (
    <label className="flex items-start gap-2 cursor-pointer">
      <input
        type="checkbox"
        checked={categories[key]}
        onChange={(e) => setCategories((c) => ({ ...c, [key]: e.target.checked }))}
        className="mt-0.5 h-3.5 w-3.5 min-h-0 min-w-0 shrink-0 accent-[#725638]"
      />
      <span className="text-[12px] leading-snug text-[#1A1A18]">
        {label} <span className="text-[12px] text-[#34322E]">· {note}</span>
      </span>
    </label>
  );

  return (
    <div
      ref={wrapperRef}
      role="region"
      aria-label={t('cookieBanner.title')}
      data-cookie-banner=""
      className="fixed bottom-0 left-0 right-0 z-[60]"
      style={{
        pointerEvents: 'none',
        animation: 'cookieSlideUp 0.5s cubic-bezier(0.16,1,0.3,1)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* The wrapper spans the bottom (its height lifts the bars and the
          floating buttons, lib/fixedBottom.ts) but lets clicks through; only
          the card takes them. */}
      <div className="flex justify-end p-3 sm:p-4">
        <div className="relative pointer-events-auto w-full sm:w-[320px] rounded-xl bg-[#E5DACA] border-t-[3px] border-[#8B7355] shadow-[0_8px_28px_rgba(26,26,24,0.22)] p-3.5">
          <button
            type="button"
            onClick={handleClose}
            aria-label={t('common.close')}
            title={t('common.close')}
            className="absolute top-1.5 right-1.5 flex h-8 w-8 min-h-0 min-w-0 items-center justify-center rounded-full text-[#34322E] hover:bg-[#EDE4D5] hover:text-[#1A1A18] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#725638] transition-colors"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
          <p
            className="pr-7 text-[12px] leading-snug text-[#34322E]"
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

          {customizing && (
            <fieldset id="cookie-categories" className="mt-3 space-y-2 border-t border-[#8B7355]/40 pt-3">
              <legend className="sr-only">{t('cookieBanner.customize')}</legend>
              {/* The checkboxes stay 14 px (the site-wide 44 px minimum for inputs,
                  index.css, made them 44 px squares here); the whole line is the
                  label, so the tap area is the line. */}
              <label className="flex items-start gap-2 opacity-80">
                <input type="checkbox" checked disabled className="mt-0.5 h-3.5 w-3.5 min-h-0 min-w-0 shrink-0 accent-[#725638]" />
                <span className="text-[12px] leading-snug text-[#1A1A18]">
                  {t('cookieBanner.categoryEssential')} <span className="text-[12px] text-[#34322E]">· {t('cookieBanner.categoryEssentialNote')}</span>
                </span>
              </label>
              {option('analytics', t('cookieBanner.categoryAnalytics'), t('cookieBanner.categoryAnalyticsNote'))}
              {option('marketing', t('cookieBanner.categoryMarketing'), t('cookieBanner.categoryMarketingNote'))}
            </fieldset>
          )}

          <div className="mt-3 flex gap-2">
            {customizing ? (
              <>
                {/* "Guardar" takes the spot of "Personalizar": a second tap in
                    the same place saves, it never refuses everything. */}
                <button type="button" onClick={handleSave} className={primary}>
                  {t('cookieBanner.save')}
                </button>
                <button type="button" onClick={handleEssentialOnly} className={secondary}>
                  {t('cookieBanner.essentialOnly')}
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={handleCustomize} aria-expanded={false} className={secondary}>
                  {t('cookieBanner.customize')}
                </button>
                <button type="button" onClick={handleAcceptAll} className={primary}>
                  {t('cookieBanner.acceptAll')}
                </button>
              </>
            )}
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

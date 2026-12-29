import PreviewNotice from "./components/PreviewNotice";
import { NewsletterVisualPreviewProvider } from "./components/marketing/NewsletterVisualPreview";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Redirect, Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import LocaleRouter from "./components/LocaleRouter";
import { ThemeProvider } from "./contexts/ThemeContext";
import { ItineraryProvider } from "./contexts/ItineraryContext";
import { RISE_ABOVE_COOKIE_BANNER } from "./lib/fixedBottom";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { WifiOff, ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { detectAiReferrer } from "./lib/datalayer";
import { useMeasurementConsent } from "./hooks/useMeasurementConsent";
import LanguageSuggestion from "./components/layout/LanguageSuggestion";
import { managementUrl } from "./lib/siteLinks";

const ItineraryDrawer = lazy(() => import("./components/itinerary/ItineraryDrawer"));
const CookieBanner = lazy(() => import("./components/layout/CookieBanner"));

const Home = lazy(() => import("./pages/Home"));
const Homes = lazy(() => import("./pages/Homes"));
const PropertyDetail = lazy(() => import("./pages/PropertyDetail"));
const Destinations = lazy(() => import("./pages/Destinations"));
const Collection = lazy(() => import("@/pages/Collection"));
const DestinationDetail = lazy(() => import("./pages/DestinationDetail"));
const Services = lazy(() => import("./pages/Services"));
const Experiences = lazy(() => import("./pages/Adventures"));
const CorporateRetreats = lazy(() => import("./pages/CorporateRetreats"));
const Events = lazy(() => import("./pages/Events"));
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const Cookies = lazy(() => import("./pages/Cookies"));
const CancellationPolicy = lazy(() => import("./pages/CancellationPolicy"));
const BestRateGuarantee = lazy(() => import("./pages/BestRateGuarantee"));
const ServiceDetail = lazy(() => import("./pages/ServiceDetail"));
const ExperienceDetail = lazy(() => import("./pages/ExperienceDetail"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogArticle = lazy(() => import("./pages/BlogArticle"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Careers = lazy(() => import("./pages/Careers"));
const BookingConfirmationPage = lazy(() => import("./pages/booking/BookingConfirmationPage"));
const CheckoutPage = lazy(() => import("./pages/checkout/CheckoutPage"));
const PaymentThankYouPage = lazy(() => import("./pages/booking/PaymentThankYouPage"));
const PayPalReturnPage = lazy(() => import("./pages/booking/PayPalReturnPage"));
const KlarnaReturnPage = lazy(() => import("./pages/booking/KlarnaReturnPage"));
const BalancePage = lazy(() => import("./pages/booking/BalancePage"));
const AdminRouter = lazy(() => import("./pages/admin/index"));
const Login = lazy(() => import("./pages/Login"));
const Account = lazy(() => import("./pages/Account"));

/* /owners and /owners-portal → the owner site in the visitor's language
   (pt → /management/, fr/es/de/it/nl → /management/<lang>/, else English).
   The server already answers /{lang}/owners with a 301; this covers a
   client-side navigation. It used to send every language to /management/en/. */
function OwnersRedirect() {
  const { i18n } = useTranslation();
  if (typeof window !== 'undefined') {
    window.location.replace(managementUrl(i18n.language));
  }
  return null;
}

/* One concierge hub: the server 301s /{lang}/services to /{lang}/concierge
   (the browser keeps the #section across a 301). A client-side visit keeps
   the #section in the URL too: /services#wellness → /concierge#wellness. */
function ServicesRedirect() {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  return <Redirect to={`/concierge${hash}`} replace />;
}

function PageLoader() {
  return (
    <div className="min-h-screen bg-[#FAFAF7]">
      <div className="container py-16">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="skeleton-shimmer w-full rounded" style={{ aspectRatio: '16/7' }} />
          <div className="skeleton-shimmer h-8 w-64 rounded" />
          <div className="skeleton-shimmer h-4 w-96 rounded" />
          <div className="space-y-2 pt-4">
            <div className="skeleton-shimmer h-3 w-full rounded" />
            <div className="skeleton-shimmer h-3 w-full rounded" />
            <div className="skeleton-shimmer h-3 w-3/4 rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}

function PageTransition({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [visible, setVisible] = useState(true);
  const [displayChildren, setDisplayChildren] = useState(children);
  const prevLocation = useRef(location);
  const prevPath = useRef(location.split('?')[0]);
  const isPopstate = useRef(false);
  const pendingSwapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Take scroll control away from the browser. With the default 'auto',
    // Chrome restores the previous entry's scroll offset onto the newly
    // swapped page (worsened by the 50ms fade delay below), so navigating
    // could land you partway down / at the bottom of the new page.
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    const onPop = () => { isPopstate.current = true; };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Scroll-to-top runs in its OWN effect, keyed only by location.
  // Previously this was coupled to the fade timer and the [location, children]
  // dep array, which created a race: if App re-rendered during the 50ms fade
  // window (Suspense resolving, context updates, etc.), the effect re-ran
  // with the same location, cleared the pending timer, and skipped the scroll.
  // Result: intermittent "page opens scrolled down" bug. Now decoupled.
  useEffect(() => {
    const currentPath = location.split('?')[0];
    const pathChanged = currentPath !== prevPath.current;
    const wasPop = isPopstate.current;
    prevPath.current = currentPath;
    if (pathChanged && !wasPop) {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, 0);
      requestAnimationFrame(() => { document.documentElement.style.scrollBehavior = ''; });
    }
    // popstate flag is cleared by the fade effect below (single source of truth)
  }, [location]);

  // Fade transition — independent of scroll. Keyed by [location, children] so
  // it still handles new children references when the route actually changes.
  useEffect(() => {
    const pathChanged = location.split('?')[0] !== prevLocation.current.split('?')[0];
    const wasPop = isPopstate.current;
    isPopstate.current = false;
    prevLocation.current = location;

    if (pathChanged && !wasPop) {
      setVisible(false);
      if (pendingSwapTimer.current) clearTimeout(pendingSwapTimer.current);
      pendingSwapTimer.current = setTimeout(() => {
        setDisplayChildren(children);
        setVisible(true);
        pendingSwapTimer.current = null;
        // Reset scroll again as the new page is committed — the earlier
        // location-keyed reset ran against the outgoing page; this guarantees
        // the freshly-mounted page starts at the top.
        window.scrollTo(0, 0);
      }, 50);
      return;
    }
    // Same path (e.g. query-only change) or popstate: swap children without fade
    setDisplayChildren(children);
  }, [location, children]);

  return (
    <div
      style={{
        opacity: visible ? 1 : 0,
        transition: visible ? 'opacity 200ms ease-out' : 'opacity 50ms ease-in',
      }}
    >
      {displayChildren}
    </div>
  );
}

function Router() {
  // make sure to consider if you need authentication for certain routes
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/" component={Home} />
        <Route path="/homes" component={Homes} />
        <Route path="/homes/:slug" component={PropertyDetail} />
        <Route path="/destinations" component={Destinations} />
        <Route path="/collections/:slug" component={Collection} />
        <Route path="/destinations/:slug" component={DestinationDetail} />
        <Route path="/concierge" component={Services} />
        <Route path="/services" component={ServicesRedirect} />
        <Route path="/services/:slug" component={ServiceDetail} />
        <Route path="/experiences" component={Experiences} />
        <Route path="/experiences/:slug" component={ExperienceDetail} />
        <Route path="/activities/:slug" component={ExperienceDetail} />
        <Route path="/adventures" component={Experiences} />
        <Route path="/events" component={Events} />
        <Route path="/corporate-retreats" component={CorporateRetreats} />
        <Route path="/about" component={About} />
        <Route path="/contact" component={Contact} />
        <Route path="/blog" component={Blog} />
        <Route path="/blog/:slug" component={BlogArticle} />
        <Route path="/faq" component={FAQ} />
        <Route path="/careers" component={Careers} />
        <Route path="/owners" component={OwnersRedirect} />
        <Route path="/checkout/:intentId" component={CheckoutPage} />
        <Route path="/booking/confirmation/:id" component={BookingConfirmationPage} />
        <Route path="/booking/thank-you/:id" component={PaymentThankYouPage} />
        <Route path="/booking/paypal-return" component={PayPalReturnPage} />
        <Route path="/booking/klarna-return" component={KlarnaReturnPage} />
        <Route path="/booking/balance/:intentId" component={BalancePage} />
        <Route path="/login" component={Login} />
        <Route path="/account" component={Account} />
        <Route path="/owners-portal" component={OwnersRedirect} />
        <Route path="/legal/privacy" component={Privacy} />
        <Route path="/legal/terms" component={Terms} />
        <Route path="/legal/cookies" component={Cookies} />
        <Route path="/legal/cancellation-policy" component={CancellationPolicy} />
        <Route path="/best-rate-guarantee" component={BestRateGuarantee} />
        <Route path="/admin" nest component={AdminRouter} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function BackToTop() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        setShow(window.scrollY > window.innerHeight * 2);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!show) return null;

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      // .back-to-top (index.css, lib/fixedBottom.ts): its `bottom`, right on
      // top of the WhatsApp button below lg; and where it steps aside — on a
      // phone while the language card sits above a booking bar, on its place;
      // on a computer while a home's booking card reaches under its column;
      // everywhere while a dialog, drawer or sheet holds the page.
      className="back-to-top fixed z-[89] right-4 sm:right-6 md:right-7 w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shadow-lg transition-[opacity,transform] duration-300"
      style={{
        // Above the cookie banner while it is open, like the bars and the
        // WhatsApp button under it (lib/fixedBottom.ts). On a computer it then
        // also clears the booking card's RESERVE (PR #179).
        transform: RISE_ABOVE_COOKIE_BANNER,
        backgroundColor: '#8B7355',
        opacity: show ? 1 : 0,
        minHeight: 'auto',
        minWidth: 'auto',
      }}
      aria-label="Back to top"
      data-back-to-top=""
    >
      <ArrowUp className="w-4 h-4 text-white" />
    </button>
  );
}

function OfflineBanner() {
  const { t } = useTranslation();
  // Always start `false` — the server has no `navigator` and renders nothing,
  // so the client's first render must match (no hydration mismatch). The real
  // online state is read in the effect below, right after mount.
  const [offline, setOffline] = useState(false);
  const handleOnline = useCallback(() => setOffline(false), []);
  const handleOffline = useCallback(() => setOffline(true), []);

  useEffect(() => {
    setOffline(!navigator.onLine);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [handleOnline, handleOffline]);

  if (!offline) return null;

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[9999] flex items-center justify-center gap-2 px-4 py-2.5"
      style={{ backgroundColor: '#F5E6C8', color: '#7A5C2E', fontFamily: 'var(--font-body)', fontSize: '13px', fontWeight: 400 }}
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{t('common.offline')}</span>
    </div>
  );
}

function App({ ssrLocation }: { ssrLocation?: string }) {
  const { t } = useTranslation();
  const measurementAllowed = useMeasurementConsent();
  const referralReported = useRef(false);
  const landingLocation = useRef(typeof window === 'undefined' ? null : {
    pathname: window.location.pathname, search: window.location.search,
  });
  useEffect(() => {
    if (!measurementAllowed || referralReported.current) return;
    referralReported.current = true;
    detectAiReferrer(landingLocation.current ?? undefined);
  }, [measurementAllowed]);

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <LocaleRouter ssrPath={ssrLocation}>
          <NewsletterVisualPreviewProvider>
          <ItineraryProvider>
            <TooltipProvider>
              <Toaster />
              {/* Skip to content link for keyboard navigation */}
              <a
                href="#main-content"
                onClick={event => {
                  const content = document.getElementById('main-content');
                  const target = content?.querySelector<HTMLElement>('h1') || content;
                  if (!target) return;
                  event.preventDefault();
                  target.tabIndex = -1;
                  target.focus();
                }}
                className="absolute top-0 left-0 z-[9998] px-4 py-2 bg-[#806A48] text-white text-sm font-medium rounded-b-lg transform -translate-y-full focus:translate-y-0 transition-transform"
              >
                {t('header.skipToContent')}
              </a>
              <PreviewNotice />
              <OfflineBanner />
              <BackToTop />
              <LanguageSuggestion />
              <Suspense fallback={null}><ItineraryDrawer /></Suspense>
              <Suspense fallback={null}><CookieBanner /></Suspense>
              <main id="main-content" role="main" tabIndex={-1}>
                <PageTransition><Router /></PageTransition>
              </main>
            </TooltipProvider>
          </ItineraryProvider>
          </NewsletterVisualPreviewProvider>
        </LocaleRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;

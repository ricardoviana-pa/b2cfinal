/* ==========================================================================
   HOMES — V1.6 Redesign
   Property catalogue with filters, tiers, and modal
   ========================================================================== */

import { useState, useMemo, useEffect, useRef, lazy, Suspense } from 'react';
import { formatBookingDate, getDisplayName, keepSeparators } from '@/lib/format';
import { propertyTripHref } from '@shared/editorialTripContext';
import { Link, useSearch, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { usePageMeta } from '@/hooks/usePageMeta';
import { HOME_COUNT_LABEL } from '@shared/brandFacts';
import { useMeasurementConsent } from '@/hooks/useMeasurementConsent';
import { IMAGES } from '@/lib/images';
import { Search, ChevronDown, ArrowRight, Users, Minus, Plus, AlertTriangle, MessageCircle } from 'lucide-react';

const HomesMap = lazy(() => import('@/components/property/HomesMap'));
import collectionsData from '@/data/collections.json';
import { matchesCollection } from '@/lib/collectionFilters';
import heatedPoolData from '@/data/heatedPool.json';
const HEATED_POOL_SLUGS = new Set<string>((heatedPoolData as any).slugs || []);
import { trpc } from '@/lib/trpc';
import type { Property, SortOption } from '@/lib/types';
import { filterProperties } from '@/lib/utils';
import { isChildUnit } from '@/config/propertyGroups';
import { groupSearchQuotes } from '@/lib/groupQuotes';
import { hasConfirmedQuote, listingQuoteGuests, listingQuotesKey, searchGuestsParam, sortSearchResults } from '@/lib/homeSearch';
import { localityLabel, matchesSearchRegion, parseSearchRegion } from '@/lib/destinationSearch';
import DestinationOptions, { regionLabel, useDestinationOptions } from '@/components/marketing/DestinationOptions';
import ListingWhatsApp, { trackAttributes, type TrackContext } from '@/components/homes/ListingWhatsApp';
import ListingReassurance from '@/components/homes/ListingReassurance';
import { canPromiseFreeCancellation } from '@/lib/listingReassurance';
import { conciergeWhatsAppHref, listingWhatsAppMessage } from '@/lib/whatsappMessage';
import { parseHomeFacets, matchesFacets, matchesBudget, nightlyRate, countFacetOptions, activeFacetCount, FACET_PARAM_KEYS, FEATURE_KEYS, type FeatureKey } from '@/lib/homeFacets';
import HomesFilterRail, { type CatalogueView, type FilterToken } from '@/components/homes/HomesFilterRail';
import { useDateRangePicker } from '@/components/booking/useDateRangePicker';
import SearchDatesPicker, { SearchDateCell, useSearchDatesReady } from '@/components/booking/SearchDatesPicker';
import { propertyCatalogId, pushDL, pushEcommerce } from '@/lib/datalayer';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import PropertyCard from '@/components/property/PropertyCard';
import { cardPriority } from '@/lib/listingImagePriority';
import { useFromPrices } from '@/hooks/useFromPrices';
import { buildHomesGraph, homesGraphJson, homesSeoContent } from '@shared/homesSeo';
import { withEditorialTrip } from '@shared/editorialTripContext';
import { parseDestinationSelection } from '@/lib/homeSearch';
import { usePartnerPrices } from '@/hooks/usePartnerPrices';
import StayCollections from '@/components/property/StayCollections';
import { isPartnerHome } from '@shared/partnerHome';
import { useBlackFriday2026, BLACK_FRIDAY_HERO_CODE } from '@/hooks/useBlackFriday2026';
import { isBlackFridayListingEligible } from '@/lib/blackFridayListing';

interface LiveQuote {
  total: number;
  nightlyRate: number;
  cleaningFee: number;
  nights: number;
  source?: string;
  fallbackMessage?: string;
  available?: boolean;
  feesKnown?: boolean;
}

/** Cards added to the grid by each "show more". */
const HOMES_PAGE_SIZE = 12;

export default function Homes() {
  const measurementAllowed = useMeasurementConsent();
  const { t, i18n } = useTranslation();
  const blackFridayActive = useBlackFriday2026();
  const blackFridayBadge = {
    label: 'Black Friday',
    description: `${t('home.blackFriday.description')} ${t('home.blackFriday.codeLabel')}: ${BLACK_FRIDAY_HERO_CODE}. ${t('home.blackFriday.terms')}`,
  };
  usePageMeta({ title: t('homes.metaTitle'), description: t('homes.metaDescription', { homes: HOME_COUNT_LABEL }), image: IMAGES.heroHomes, url: '/homes' });
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const searchParams = useMemo(() => new URLSearchParams(searchString), [searchString]);
  const facets = useMemo(() => parseHomeFacets(searchParams), [searchParams]);
  const collection = collectionsData.find(c => c.slug === searchParams.get('collection'));
  const updateFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchString);
    if (!value || value === 'all' || (key === 'sort' && value === 'recommended')) params.delete(key);
    else params.set(key, value);
    navigate(`/homes${params.size ? `?${params}` : ''}`, { replace: true });
  };

  const { data: propsData, isLoading, isError, refetch } = trpc.properties.catalogForSite.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const allProperties = (propsData ?? []) as Property[];

  // ── PLP facets (kind · space · price · features) + list/map view ──
  const [view, setView] = useState<CatalogueView>('list');
  const showMap = view === 'map';
  // The same destination choices as the homepage hero (regions first, with
  // their number of homes; then municipalities under their region).
  const { model: destinationModel, localities } = useDestinationOptions(propsData as Property[] | undefined);
  // "From €X" per card (lowest real bookable nightly), when no dates are picked.
  const fromListingIds = useMemo(
    () => allProperties.filter(p => p.guestyId).map(p => p.guestyId!),
    [allProperties],
  );
  // Starts from the prices the server put into the page (useFromPrices).
  const { data: guestyFromPrices } = useFromPrices(fromListingIds);

  const SORT_OPTIONS = useMemo(
    (): { label: string; value: SortOption }[] => [
      { label: t('filters.recommended'), value: 'recommended' },
      { label: t('filters.sortPriceAsc'), value: 'price-asc' },
      { label: t('filters.sortPriceDesc'), value: 'price-desc' },
      { label: t('filters.sortNewest'), value: 'newest' },
    ],
    [t]
  );
  const searchCheckin = searchParams.get('checkin') || '';
  const searchCheckout = searchParams.get('checkout') || '';
  const searchGuests = searchParams.get('guests') || '';
  const searchDestinationFromUrl = searchParams.get('destination') || '';
  const searchLocationFromUrl = searchParams.get('location') || '';
  const searchNights = useMemo(() => {
    if (!searchCheckin || !searchCheckout) return 0;
    const diff = new Date(searchCheckout).getTime() - new Date(searchCheckin).getTime();
    return diff > 0 ? Math.ceil(diff / 86400000) : 0;
  }, [searchCheckin, searchCheckout]);
  const searchGuestsCount = useMemo(() => {
    const parsed = Number(searchGuests);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [searchGuests]);

  // Every region the pickers offer (douro and silver-coast included; they used
  // to fall back to "all"). A region also covers its spokes, so "Porto and
  // Douro" lists the Douro homes too — as the destination page does.
  const destination = parseSearchRegion(searchDestinationFromUrl) ?? 'all';
  const location = searchLocationFromUrl || 'all';
  const sort = facets.sort;
  const setSort = (v: SortOption) => updateFilter('sort', v);
  const [bookingDestination, setBookingDestination] = useState(searchDestinationFromUrl);
  const [bookingLocation, setBookingLocation] = useState(searchLocationFromUrl);
  // The picker's lines: the regions, plus the municipality of an older link when one is active.
  const cityOptions = <DestinationOptions model={destinationModel} current={bookingLocation} localities={localities} />;
  const [bookingCheckin, setBookingCheckin] = useState(searchCheckin);
  const [bookingCheckout, setBookingCheckout] = useState(searchCheckout);
  const [bookingGuests, setBookingGuests] = useState(searchGuests ? Number(searchGuests) : 2);
  // The picker shows 2 by default; only a party size the guest set (here or in
  // the URL) is written back — a default "2" turned into a "2+ guests" filter.
  const [guestsChosen, setGuestsChosen] = useState(!!searchGuests);
  const changeGuests = (update: (g: number) => number) => { setBookingGuests(update); setGuestsChosen(true); };
  const [guestyQuotes, setQuotes] = useState<Record<string, LiveQuote | null>>({});
  const [quotesLoading, setQuotesLoading] = useState(false);
  // Which search (dates + party) the quotes in state answer. Until it matches
  // the URL — on the server render, on the first client render and in the
  // render between a date change and the fetch starting — counts would read
  // "0 com disponibilidade confirmada" (auditoria set/2026).
  const [quotesFor, setQuotesFor] = useState('');
  // Twelve homes at a time, every one with its photo (decisão E11 do Ricardo,
  // 20 nov 2026): the grid showed twelve cards and then the other 76 as a
  // list of names. "Show more" adds twelve; the list of names of the homes
  // not yet on screen moved to the end of the page, where it keeps every home
  // one link away from the catalogue in the served HTML.
  const [visibleCount, setVisibleCount] = useState(HOMES_PAGE_SIZE);
  const utils = trpc.useUtils();
  // Quotes, partner prices and the search hint answer the submitted search
  // (the URL), or 2 guests when it names none. The stepper above is picker
  // state until Search: a tap must not re-run the Guesty search (R1).
  const effectiveGuests = listingQuoteGuests(searchGuestsCount);
  // Why an empty dated search came back empty (season rules, party size, length)
  // — so we can answer with the rule and the nearest dates instead of a dead end.
  /** "2027-07-03" → "3 Jul" in the active language. Raw ISO in a call to
   *  action reads like a system error, not an invitation. */
  const fmtHintDate = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', timeZone: 'UTC' })
      .format(new Date(iso + 'T00:00:00Z'));
  // Dead-end capture: a guest whose dates we genuinely can't serve used to
  // leave with no trace. WhatsApp alone filters out anyone not on WhatsApp or
  // on desktop, so offer a two-field form as well — the enquiry is the lead.
  const createLead = trpc.leads.create.useMutation();
  const [leadEmail, setLeadEmail] = useState('');
  const [leadName, setLeadName] = useState('');
  const [leadSent, setLeadSent] = useState(false);
  const [leadError, setLeadError] = useState('');
  const submitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadEmail) return;
    setLeadError('');
    try {
      await createLead.mutateAsync({
        email: leadEmail,
        name: leadName || undefined,
        source: 'search-no-availability',
        message: `Looking for ${searchCheckin} → ${searchCheckout}, ${effectiveGuests} guests. Nothing matched on the site.`,
        metadata: {
          checkin: searchCheckin,
          checkout: searchCheckout,
          guests: String(effectiveGuests),
          nights: String(searchNights),
          locale: i18n.language,
        },
      });
      setLeadSent(true);
      pushDL({ event: 'generate_lead', lead_source: 'search-no-availability', lead_type: 'availability_request' });
    } catch {
      setLeadError(t('homes.leadError', 'Could not send — please try WhatsApp below.'));
    }
  };

  const { data: searchHint } = trpc.booking.searchHint.useQuery(
    { checkIn: searchCheckin, checkOut: searchCheckout, guests: effectiveGuests },
    { enabled: !!searchCheckin && !!searchCheckout, staleTime: 60 * 60 * 1000 },
  );
  const checkInRef = useRef<HTMLInputElement>(null);
  const checkOutRef = useRef<HTMLInputElement>(null);
  /* The same calendar as on a home's page and on the homepage search
     (SearchDatesPicker). The bar exists twice in the page (computer and
     phone layouts), so each layout has its own open/close state. */
  const calendarReady = useSearchDatesReady();
  const desktopDates = useDateRangePicker(!!bookingCheckin);
  const mobileDates = useDateRangePicker(!!bookingCheckin);
  const desktopBarRef = useRef<HTMLDivElement>(null);
  const mobileBarRef = useRef<HTMLDivElement>(null);
  const setNativeCheckin = (value: string) => {
    setBookingCheckin(value);
    if (bookingCheckout && bookingCheckout <= value) setBookingCheckout('');
  };
  const setSearchDates = (next: { checkIn: string; checkOut: string }) => {
    setBookingCheckin(next.checkIn);
    setBookingCheckout(next.checkOut);
  };
  const shownDate = (iso: string) => (iso ? formatBookingDate(iso, i18n.language, true) : '');
  // The computer's one-line bar shows day and month ("22 Sept"): with the
  // year a date at 15 px did not fit its cell in any language and was cut to
  // "22 Sept 2…". The year is in the calendar that opens and in the accessible name.
  const shownDateShort = (iso: string) => (iso ? formatBookingDate(iso, i18n.language) : '');

  const today = useMemo(() => new Date().toISOString().split('T')[0], []);
  const minCheckOut = useMemo(() => {
    if (!bookingCheckin) return today;
    const d = new Date(bookingCheckin);
    d.setDate(d.getDate() + 1);
    return d.toISOString().split('T')[0];
  }, [bookingCheckin, today]);

  useEffect(() => {
    setBookingDestination(searchDestinationFromUrl);
    setBookingLocation(searchLocationFromUrl);
    setBookingCheckin(searchCheckin);
    setBookingCheckout(searchCheckout);
    setBookingGuests(searchGuests ? Math.max(1, Number(searchGuests) || 2) : 2);
    setGuestsChosen(!!searchGuests);
  }, [searchDestinationFromUrl, searchLocationFromUrl, searchCheckin, searchCheckout, searchGuests]);

  const baseProperties = useMemo(() => {
    const f = filterProperties(allProperties, 'all', 'all', undefined, undefined, undefined, 'all', location)
      .filter((p) => location !== 'all' || destination === 'all' || matchesSearchRegion(p.destination, destination));
    // Hide listings that are child units of a multi-unit group — they show up
    // inside the parent's PDP, not as standalone PLP cards. The parent listing
    // stays in the list and renders with "X units" treatment.
    return f.filter((p) => !isChildUnit(p.guestyId) && (!collection || matchesCollection(p, collection)));
  }, [allProperties, destination, location, collection]);
  const facetCtx = useMemo(() => ({ heatedSlugs: HEATED_POOL_SLUGS }), []);
  const candidateProperties = useMemo(
    () => baseProperties.filter((p) => matchesFacets(p, facets, searchGuestsCount, facetCtx)),
    [baseProperties, facets, searchGuestsCount, facetCtx],
  );

  const partner = usePartnerPrices(candidateProperties, { checkIn: searchCheckin, checkOut: searchCheckout, guests: effectiveGuests });
  const fromPrices = useMemo(() => ({ ...guestyFromPrices, ...partner.prices }), [guestyFromPrices, partner.prices]);
  // A multi-unit card stands on its cheapest free unit when the whole
  // property is taken for the dates (lib/groupQuotes.ts).
  const { quotes, freeOptions: groupFreeOptions } = useMemo(
    () => groupSearchQuotes<LiveQuote>({ ...guestyQuotes, ...partner.quotes }, allProperties, searchGuestsCount),
    [guestyQuotes, partner.quotes, allProperties, searchGuestsCount],
  );
  const priceCtx = useMemo(() => ({ quotes, fromPrices, nights: searchNights }), [quotes, fromPrices, searchNights]);
  const filtered = useMemo(() => {
    const facetted = candidateProperties.filter((p) => matchesBudget(nightlyRate(p, priceCtx), facets.budget));
    return sortSearchResults(facetted, sort, quotes, fromPrices, searchNights);
  }, [candidateProperties, facets.budget, sort, quotes, fromPrices, searchNights, priceCtx]);
  // What each option in the rail would leave, given everything else that is set.
  const facetCounts = useMemo(
    () => countFacetOptions(baseProperties, facets, searchGuestsCount, { heatedSlugs: HEATED_POOL_SLUGS, prices: priceCtx }),
    [baseProperties, facets, searchGuestsCount, priceCtx],
  );

  // GA4: view_item_list — fires only for cards that enter the viewport
  useEffect(() => {
    observerRef.current?.disconnect();
    pendingItemsRef.current.clear();

    if (!measurementAllowed) return;

    observerRef.current = new IntersectionObserver((entries) => {
      let hasNew = false;
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const slug = elementToSlugRef.current.get(entry.target);
          if (slug) {
            const data = cardDataRef.current.get(slug);
            if (data) {
              pendingItemsRef.current.set(slug, data);
              hasNew = true;
            }
          }
        }
      }
      if (!hasNew) return;
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      flushTimerRef.current = setTimeout(() => {
        if (pendingItemsRef.current.size === 0) return;
        const { location, destination, searchNights } = observerContextRef.current;
        const listName = location !== 'all'
          ? `Search Results – ${location}`
          : destination !== 'all'
            ? `Search Results – ${destination}`
            : 'All Properties';
        const items = Array.from(pendingItemsRef.current.values())
          .sort((a, b) => a.index - b.index)
          .map(({ property, index }) => ({
            item_id: `PROP-${propertyCatalogId(property)}`,
            item_name: property.name,
            item_category: 'villa',
            item_category2: property.locality || property.destination || '',
            item_category3: 'Portugal',
            item_variant: property.tier || '',
            price: property.priceFrom || 0,
            quantity: searchNights || 1,
            index,
          }));
        pushEcommerce({
          event: 'view_item_list',
          ecommerce: { item_list_id: 'search_results', item_list_name: listName, items },
        });
        pendingItemsRef.current.clear();
      }, 200);
    }, { threshold: 0.5 });

    // Observe all currently registered card elements
    slugToElementRef.current.forEach((el) => observerRef.current!.observe(el));

    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      pendingItemsRef.current.clear();
    };
  }, [filtered, measurementAllowed]);

  // When dates are set, split into available (with live pricing) and unavailable properties
  const hasDates = searchNights > 0;
  const quotesKey = listingQuotesKey(searchCheckin, searchCheckout, effectiveGuests);
  const quotesPending = hasDates && (quotesLoading || quotesFor !== quotesKey);
  const { availableProperties, unavailableProperties } = useMemo(() => {
    if (!hasDates || Object.keys(quotes).length === 0) {
      return { availableProperties: filtered, unavailableProperties: [] as Property[] };
    }
    const available: Property[] = [];
    const unavailable: Property[] = [];
    for (const p of filtered) {
      const q = quotes[p.slug];
      if (q && q.available !== false && (q.source === 'live' || q.source === 'cached')) {
        available.push(p);
      } else if (q && q.available === false) {
        unavailable.push(p);
      } else {
        // Base price or no quote — show in available section with estimate
        available.push(p);
      }
    }
    return { availableProperties: available, unavailableProperties: unavailable };
  }, [filtered, quotes, hasDates, searchNights, sort]);

  // The unfiltered catalogue and its search results use the same visible
  // regional guides and FAQ. Collection queries keep their existing heading.
  const seoCopy = homesSeoContent(key => t(key));
  const homesGraph = useMemo(() => collection ? null : homesGraphJson(buildHomesGraph(
    i18n.language, key => t(key),
    availableProperties.map(p => ({ slug: p.slug, name: getDisplayName(p) })),
  )), [collection, availableProperties, t, i18n.language]);

  const clearFilters = () => {
    const params = new URLSearchParams(searchString);
    for (const key of ['collection', 'destination', 'location', ...FACET_PARAM_KEYS]) params.delete(key);
    setBookingLocation('');
    setBookingDestination('');
    navigate(`/homes${params.size ? `?${params}` : ''}`, { replace: true });
  };
  const activeFilterCount = activeFacetCount(facets, searchGuestsCount) + [!!collection, destination !== 'all', location !== 'all'].filter(Boolean).length;
  const confirmedCount = availableProperties.filter(p => hasConfirmedQuote(quotes[p.slug])).length;
  const unconfirmedCount = availableProperties.length - confirmedCount;

  // PLP pricing: fetch LIVE Guesty quotes via batch endpoint when dates are set.
  // Provides real availability + pricing for every property in the catalogue.
  const [batchFailed, setBatchFailed] = useState(false);
  const batchAbortRef = useRef<AbortController | null>(null);

  // Viewport tracking refs for view_item_list
  const cardDataRef = useRef<Map<string, { property: Property; index: number }>>(new Map());
  const slugToElementRef = useRef<Map<string, Element>>(new Map());
  const elementToSlugRef = useRef<Map<Element, string>>(new Map());
  const pendingItemsRef = useRef<Map<string, { property: Property; index: number }>>(new Map());
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const observerContextRef = useRef({ location: 'all', destination: 'all', searchNights: 0 });
  // Keep context ref fresh for use inside the IntersectionObserver callback
  observerContextRef.current = { location, destination, searchNights };

  useEffect(() => {
    if (!searchCheckin || !searchCheckout || searchNights <= 0 || allProperties.length === 0) {
      setQuotes({});
      setQuotesLoading(false);
      setBatchFailed(false);
      return;
    }

    // Build listing map from all active properties (not just filtered — we need quotes for sorting/splitting)
    const listings = allProperties
      .filter(p => p.isActive && p.guestyId)
      .map(p => ({ listingId: p.guestyId!, slug: p.slug }));

    const key = listingQuotesKey(searchCheckin, searchCheckout, effectiveGuests);
    if (listings.length === 0) {
      setQuotes({});
      setQuotesLoading(false);
      setQuotesFor(key);
      return;
    }

    // Abort previous in-flight batch if dates changed
    if (batchAbortRef.current) batchAbortRef.current.abort();
    const controller = new AbortController();
    batchAbortRef.current = controller;

    setQuotesLoading(true);
    setBatchFailed(false);

    utils.booking.getBatchQuotes
      .fetch(
        { listings, checkIn: searchCheckin, checkOut: searchCheckout, guests: effectiveGuests },
      )
      .then((data) => {
        if (controller.signal.aborted) return;
        const mapped: Record<string, LiveQuote | null> = {};
        for (const [slug, q] of Object.entries(data)) {
          mapped[slug] = {
            total: q.pricing.total,
            nightlyRate: q.pricing.nightlyRate,
            cleaningFee: q.pricing.cleaningFee,
            nights: q.nights,
            source: q.source,
            fallbackMessage: q.fallbackMessage,
            available: q.available,
          };
        }
        setQuotes(mapped);
        setQuotesLoading(false);
        setQuotesFor(key);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('[PLP] Batch quotes failed:', err);
        // Fallback: use catalogue base prices so cards aren't empty
        const computed: Record<string, LiveQuote | null> = {};
        for (const property of allProperties) {
          if (isPartnerHome(property)) continue;
          const nightlyRate = property.pricePerNight ?? property.priceFrom ?? 0;
          const cleaningFee = property.cleaningFee ?? 0;
          if (nightlyRate > 0) {
            computed[property.slug] = {
              total: nightlyRate * searchNights + cleaningFee,
              nightlyRate,
              cleaningFee,
              nights: searchNights,
              source: 'base',
              available: true,
            };
          }
        }
        setQuotes(computed);
        setQuotesLoading(false);
        setQuotesFor(key);
        setBatchFailed(true);
      });

    return () => { controller.abort(); };
  }, [searchCheckin, searchCheckout, searchNights, allProperties, effectiveGuests, utils]);

  const applyBookingSearch = () => {
    const params = new URLSearchParams(searchString);
    if (bookingLocation) { params.set('location', bookingLocation); params.delete('destination'); }
    else if (bookingDestination) { params.set('destination', bookingDestination); params.delete('location'); }
    else { params.delete('destination'); params.delete('location'); }
    if (bookingCheckin) params.set('checkin', bookingCheckin);
    else params.delete('checkin');
    if (bookingCheckout) params.set('checkout', bookingCheckout);
    else params.delete('checkout');
    // A chosen party of 1 too: the quotes follow the URL (2 when it has none).
    const party = searchGuestsParam(bookingGuests, guestsChosen);
    if (party) params.set('guests', party);
    else params.delete('guests');

    // GA4: search
    const nights = bookingCheckin && bookingCheckout
      ? Math.round((new Date(bookingCheckout).getTime() - new Date(bookingCheckin).getTime()) / 86400000)
      : null;
    pushDL({
      event: 'search',
      search_location: bookingLocation || bookingDestination || 'All Destinations',
      search_location_type: bookingLocation ? 'city' : bookingDestination ? 'region' : 'all',
      search_checkin: bookingCheckin || null,
      search_checkout: bookingCheckout || null,
      search_nights: nights,
      search_adults: bookingGuests,
      search_children: 0,
      search_source: 'listing_page',
    });
    const qs = params.toString();
    navigate(`/homes${qs ? `?${qs}` : ''}`);
  };

  const catalogueIntro = (
      <section className="container pt-24 md:pt-28 pb-4 md:pb-5">
        {/* Title and search bar side by side only from 1280 px: between 1024
            and 1280 the bar did not fit beside the intro and its SEARCH button
            ran off the screen (auditoria de formatação, 20 nov 2026). The bar
            is 760 px wide at every computer width, as it was a fixed 648 px
            before: as wide as its contents, it narrowed when a date replaced
            "Check-in", slid to the right and took the open calendar with it,
            under the pointer. The destination takes what the dates leave.
            A collection's title is long ("Together, 12+ guests · Portugal"):
            it keeps the bar under it at every width. */}
        <div className={`flex flex-col gap-5 ${collection ? '' : 'xl:flex-row xl:items-end xl:justify-between xl:gap-10'}`}>
          <div className="min-w-0 xl:flex-1">
            {/* Beside the 760 px bar the title column has 400 px: from 1280 px
                the title keeps the 44.8 px it has at 1280 (at 48 px "Os nossos
                alojamentos." broke in two at 1440). */}
            <h1 className={`headline-lg text-pa-dark break-words ${collection ? '' : 'xl:text-[2.8rem]'}`}>{keepSeparators(collection ? ((collection as any)[i18n.language]?.title ?? collection.en.title) : t('homes.title'))}</h1>
            <p className="body-sm text-pa-stone mt-1.5 max-w-lg">{collection ? t('conversion.homesIntro') : seoCopy.intro}</p>
          </div>
          {/* Desktop — pill (same as homepage) */}
          <div className="hidden lg:block w-full lg:max-w-[760px] xl:w-[760px] xl:shrink-0">
            <div
              ref={desktopBarRef}
              className="flex items-center w-full max-w-[780px] rounded-xl bg-white shadow-[0_6px_32px_rgba(0,0,0,0.08)] overflow-hidden border border-pa-sand/60"
              style={{ height: '52px' }}
            >
              <div className="flex-1 relative h-full min-w-0">
                <select
                  aria-label={t('home.searchDestination')}
                  value={bookingLocation || (bookingDestination ? `region:${bookingDestination}` : '')}
                  onChange={e => {
                    const next = parseDestinationSelection(e.target.value);
                    setBookingLocation(next.location);
                    setBookingDestination(next.destination);
                  }}
                  className="w-full h-full pl-6 pr-8 bg-transparent text-pa-dark body-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pa-gold cursor-pointer appearance-none truncate"

                >
                  <option value="">{t('home.searchDestination')}</option>
                  {cityOptions}
                </select>
                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-pa-stone pointer-events-none" />
              </div>
              <div className="w-px h-6 bg-pa-sand shrink-0" />
              <div ref={desktopDates.containerRef} className="contents">
                {/* As wide as their text: the arrow sits at the same distance
                    from "Check-in" and from "Check-out", and a chosen date is
                    never cut. The destination takes the rest of the bar. */}
                <SearchDateCell
                  className="flex-none h-full"
                  textClassName="px-3.5"
                  label={t('home.searchCheckin')}
                  value={bookingCheckin}
                  shown={shownDateShort(bookingCheckin)}
                  spoken={shownDate(bookingCheckin)}
                  min={today}
                  ready={calendarReady}
                  expanded={desktopDates.open && desktopDates.phase === 'check-in'}
                  onOpen={() => desktopDates.openField('check-in')}
                  onNativeChange={setNativeCheckin}
                  inputRef={checkInRef}
                />
                <ArrowRight className="w-3.5 h-3.5 text-pa-stone flex-shrink-0" aria-hidden />
                <SearchDateCell
                  className="flex-none h-full"
                  textClassName="px-3.5"
                  label={t('home.searchCheckout')}
                  value={bookingCheckout}
                  shown={shownDateShort(bookingCheckout)}
                  spoken={shownDate(bookingCheckout)}
                  min={minCheckOut}
                  ready={calendarReady}
                  expanded={desktopDates.open && desktopDates.phase === 'check-out'}
                  onOpen={() => desktopDates.openField('check-out')}
                  onNativeChange={setBookingCheckout}
                  inputRef={checkOutRef}
                />
              </div>
              <div className="w-px h-6 bg-pa-sand shrink-0" />
              <div className="flex items-center h-full px-3 gap-2 shrink-0">
                <Users className="w-3.5 h-3.5 text-pa-stone flex-shrink-0" aria-hidden />
                <button
                  type="button"
                  onClick={() => changeGuests(g => Math.max(1, g - 1))}
                  disabled={bookingGuests <= 1}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-pa-sand text-pa-stone transition-colors hover:border-pa-gold hover:text-pa-gold-aa disabled:opacity-30"
                  aria-label={t('home.decreaseGuests', 'Decrease guests')}
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="body-sm text-pa-dark tabular-nums whitespace-nowrap font-body font-normal" >
                  {bookingGuests} <span className="text-pa-stone lowercase">{t('home.searchGuests')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => changeGuests(g => Math.min(30, g + 1))}
                  disabled={bookingGuests >= 30}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-pa-sand text-pa-stone transition-colors hover:border-pa-gold hover:text-pa-gold-aa disabled:opacity-30"
                  aria-label={t('home.increaseGuests', 'Increase guests')}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={applyBookingSearch}
                className="pa-action flex-shrink-0 h-[44px] mr-1.5 px-6 rounded-full bg-pa-dark text-white caption font-semibold hover:bg-[#333330] transition-colors flex items-center gap-2"
                style={{ letterSpacing: '1.5px' }}
              >
                {t('home.searchButton')}
              </button>
            </div>
          </div>

        </div>
          {/* Mobile — card stack (homepage style), then filter row */}
          <div className="lg:hidden mt-5">
            <div ref={mobileBarRef} className="bg-white rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.06)] border border-pa-sand/80 p-4 space-y-3">
              <div className="relative">
                <select
                  aria-label={t('home.searchDestination')}
                  value={bookingLocation || (bookingDestination ? `region:${bookingDestination}` : '')}
                  onChange={e => {
                    const next = parseDestinationSelection(e.target.value);
                    setBookingLocation(next.location);
                    setBookingDestination(next.destination);
                  }}
                  className="w-full h-[48px] rounded-lg border border-pa-sand bg-white pl-3 pr-9 body-sm text-pa-dark focus:ring-2 focus:ring-pa-gold focus:outline-none cursor-pointer appearance-none"

                >
                  <option value="">{t('home.searchDestination')}</option>
                  {cityOptions}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-pa-stone pointer-events-none" />
              </div>
              <div ref={mobileDates.containerRef} className="grid grid-cols-2 gap-2">
                <SearchDateCell
                  className="h-[48px] rounded-lg border border-pa-sand bg-white"
                  textClassName="px-3 text-base"
                  label={t('home.searchCheckin')}
                  value={bookingCheckin}
                  shown={shownDate(bookingCheckin)}
                  min={today}
                  ready={calendarReady}
                  expanded={mobileDates.open && mobileDates.phase === 'check-in'}
                  onOpen={() => mobileDates.openField('check-in')}
                  onNativeChange={setNativeCheckin}
                />
                <SearchDateCell
                  className="h-[48px] rounded-lg border border-pa-sand bg-white"
                  textClassName="px-3 text-base"
                  label={t('home.searchCheckout')}
                  value={bookingCheckout}
                  shown={shownDate(bookingCheckout)}
                  min={minCheckOut}
                  ready={calendarReady}
                  expanded={mobileDates.open && mobileDates.phase === 'check-out'}
                  onOpen={() => mobileDates.openField('check-out')}
                  onNativeChange={setBookingCheckout}
                />
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 flex-1 min-w-0 h-[48px] rounded-lg border border-pa-sand bg-white px-3">
                  <Users className="w-4 h-4 text-pa-stone shrink-0" aria-hidden />
                  <button
                    type="button"
                    onClick={() => changeGuests(g => Math.max(1, g - 1))}
                    disabled={bookingGuests <= 1}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-pa-sand text-pa-stone disabled:opacity-30"
                    aria-label={t('home.decreaseGuests', 'Decrease guests')}
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  {/* The word shows only where it fits between the two round
                      buttons, in whatever language (the people icon says what
                      the number counts): the label is one line tall and the
                      word, when it has no room beside the number, wraps to a
                      second line that is not shown. A fixed breakpoint was
                      right for English and 8 px short for "Voyageurs". */}
                  <span className="body-sm text-base leading-6 text-pa-dark tabular-nums flex h-6 min-w-0 flex-1 flex-wrap justify-center gap-x-1 overflow-hidden px-1"><span>{bookingGuests}</span><span>{t('home.searchGuests')}</span></span>
                  <button
                    type="button"
                    onClick={() => changeGuests(g => Math.min(30, g + 1))}
                    disabled={bookingGuests >= 30}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-pa-sand text-pa-stone disabled:opacity-30"
                    aria-label={t('home.increaseGuests', 'Increase guests')}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={applyBookingSearch}
                  className="pa-action shrink-0 h-[48px] px-5 rounded-full bg-pa-dark text-white caption font-semibold hover:bg-[#333330] transition-colors flex items-center justify-center"
                  style={{ letterSpacing: '1.5px' }}
                >
                  {t('home.searchButton')}
                </button>
              </div>
            </div>
          </div>
          <SearchDatesPicker picker={desktopDates} anchorRef={desktopBarRef} checkIn={bookingCheckin} checkOut={bookingCheckout} onChange={setSearchDates} />
          <SearchDatesPicker picker={mobileDates} anchorRef={mobileBarRef} checkIn={bookingCheckin} checkOut={bookingCheckout} onChange={setSearchDates} />

      </section>
  );

  // The count on the rail: a short head ("63 available" / "85 homes") that
  // fits a phone row, and the rest of a dated search as a detail ("including
  // 27 to confirm · 12 unavailable") — the phone shows it on its own line, so
  // the Filters badge and the Map switch keep their place (ux-home-plp-09).
  // "To confirm" is part of "available", hence "including": 63 + 12 is the
  // whole search, not 63 + 27 + 12.
  const datedStatus = hasDates && !quotesPending;
  const resultLabel = datedStatus
    ? t('listingRail.available', { count: availableProperties.length })
    : t('listingRail.homes', { count: filtered.length });
  const toConfirmLabel = datedStatus && unconfirmedCount > 0 ? t('listingRail.toConfirm', { count: unconfirmedCount }) : '';
  const unavailableLabel = datedStatus && unavailableProperties.length > 0 ? t('listingRail.unavailable', { count: unavailableProperties.length }) : '';
  const resultDetail = [toConfirmLabel, unavailableLabel].filter(Boolean).join(' · ');
  const resultFull = `${resultLabel}${toConfirmLabel ? `, ${toConfirmLabel}` : ''}${unavailableLabel ? ` · ${unavailableLabel}` : ''}`;

  const featureLabel: Record<FeatureKey, string> = {
    pool: t('homes.filters.pool', 'Pool'),
    heatedPool: t('homes.filters.heatedPool', 'Heated pool'),
    jacuzzi: t('homes.filters.jacuzzi', 'Jacuzzi'),
    seaView: t('homes.filters.seaView', 'Sea view'),
    pets: t('property.petFriendly', 'Pet-friendly'),
  };
  const filterTokens: FilterToken[] = [
    collection && { key: 'collection', label: (collection as any)[i18n.language]?.title ?? collection.en.title, onRemove: () => updateFilter('collection', '') },
    location !== 'all' && { key: 'location', label: localityLabel(localities, location), onRemove: () => { setBookingLocation(''); updateFilter('location', ''); } },
    location === 'all' && destination !== 'all' && { key: 'destination', label: regionLabel(t, destination), onRemove: () => { setBookingDestination(''); updateFilter('destination', ''); } },
    facets.kind !== 'all' && { key: 'kind', label: facets.kind === 'apartments' ? t('homes.filters.apartments', 'Apartments') : t('homes.filters.housesVillas', 'Houses & villas'), onRemove: () => updateFilter('type', '') },
    facets.bedrooms !== 'all' && { key: 'bedrooms', label: t('homes.filters.bedroomsCount', { range: facets.bedrooms.replace('-', '–'), defaultValue: '{{range}} bedrooms' }), onRemove: () => updateFilter('bedrooms', '') },
    searchGuestsCount > 0 && { key: 'sleeps', label: t('homes.filters.sleepsAtLeast', { count: searchGuestsCount, defaultValue: '{{count}}+ guests' }), onRemove: () => updateFilter('guests', '') },
    facets.budget !== 'all' && { key: 'budget', label: t(`homes.filters.${facets.budget}`), onRemove: () => updateFilter('budget', '') },
    ...FEATURE_KEYS.map((k) => facets.features[k] && { key: k, label: featureLabel[k], onRemove: () => updateFilter(k, '') }),
  ].filter((x): x is FilterToken => !!x);

  // What the guest is looking at, for the concierge: place, collection, dates
  // and party, in the page language (ux-home-plp-06). The same context goes to
  // whatsapp_click as data-track-* attributes.
  const collectionTitle = collection ? ((collection as any)[i18n.language]?.title ?? collection.en.title) as string : '';
  const searchPlace = location !== 'all' ? localityLabel(localities, location) : destination !== 'all' ? regionLabel(t, destination) : '';
  const conciergeContext = {
    place: searchPlace || undefined,
    collection: collectionTitle || undefined,
    checkin: searchCheckin,
    checkout: searchCheckout,
    guests: searchGuestsCount || undefined,
  };
  const listingWhatsAppHref = conciergeWhatsAppHref(listingWhatsAppMessage(t, i18n.language, conciergeContext));
  const trackContext: TrackContext = {
    'item-list-id': collection ? `collection_${collection.slug}` : 'search_results',
    'search-location': location !== 'all' ? location : destination !== 'all' ? destination : undefined,
    'search-checkin': searchCheckin || undefined,
    'search-checkout': searchCheckout || undefined,
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-pa-cream">
        <Header />
        {catalogueIntro}
        <div className="container py-6" aria-busy="true">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <div className="skeleton-shimmer" style={{ aspectRatio: '4/3' }} />
                <div className="pt-3.5 space-y-2">
                  <div className="skeleton-shimmer h-3 w-24 rounded" />
                  <div className="skeleton-shimmer h-5 w-48 rounded" />
                  <div className="skeleton-shimmer h-3 w-36 rounded" />
                  <div className="skeleton-shimmer h-4 w-28 rounded mt-3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-pa-cream">
        <Header />
        <section className="section-padding">
          <div className="container max-w-lg text-center">
            <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-pa-warm">
              <AlertTriangle className="w-6 h-6 text-pa-stone" />
            </div>
            <h2 className="headline-md text-pa-dark mb-3">{t('homes.loadErrorTitle', 'Something went wrong')}</h2>
            <p className="body-md mb-8">{t('homes.loadErrorBody', 'We couldn\'t load the properties. Please try again.')}</p>
            <button onClick={() => refetch()} className="btn-primary">{t('homes.retry', 'RETRY')}</button>
          </div>
        </section>
        <StayCollections extended />
      <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-pa-cream">
      {homesGraph && <script id="sd-homes-graph" type="application/ld+json" dangerouslySetInnerHTML={{ __html: homesGraph }} />}
      <Header />

      {catalogueIntro}

      {/* One rule with the whole catalogue on it: kind · space · price · features · count · sort · list/map */}
      <div className="sticky top-16 md:top-20 z-30 bg-pa-cream/95 backdrop-blur-md">
        <div className="container">
          <HomesFilterRail
            facets={facets}
            guests={searchGuestsCount}
            counts={facetCounts}
            resultLabel={resultLabel}
            resultDetail={resultDetail}
            resultFull={resultFull}
            pending={quotesPending}
            activeCount={activeFilterCount}
            view={view}
            onView={setView}
            sortOptions={SORT_OPTIONS}
            onKind={(k) => updateFilter('type', k)}
            onBedrooms={(b) => updateFilter('bedrooms', b)}
            onBudget={(b) => updateFilter('budget', b)}
            onFeature={(k, on) => updateFilter(k, on ? '1' : '')}
            onSleeps={(n) => updateFilter('guests', n > 0 ? String(n) : '')}
            onSort={(v) => updateFilter('sort', v)}
            onClearAll={clearFilters}
            tokens={filterTokens}
          />
        </div>
      </div>

      {/* Results */}
      <section className="pt-5 pb-12 md:pt-6 md:pb-16 lg:pb-20">
        <div className={`container ${showMap ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,40%)] lg:gap-8 lg:items-start' : ''}`}>
          {showMap && (
            <div className="lg:hidden">
              <Suspense fallback={<div className="h-[340px] rounded-xl bg-pa-warm animate-pulse mb-8" />}>
                <HomesMap
                  properties={hasDates && !quotesPending ? availableProperties : filtered}
                  fromPrices={fromPrices}
                  quotes={quotes}
                  checkin={searchCheckin}
                  checkout={searchCheckout}
                  guests={searchGuestsCount || undefined}
                  lang={i18n.language}
                />
              </Suspense>
            </div>
          )}
          {/* data-listing-results: the WhatsApp float waits until its first card has scrolled away. */}
          <div className="min-w-0" data-listing-results="">
          <ListingReassurance
            whatsappHref={listingWhatsAppHref}
            context={trackContext}
            showCancellation={canPromiseFreeCancellation({ homes: filtered, checkin: searchCheckin })}
          />
          {/* All unavailable — nudge user */}
          {hasDates && !quotesPending && availableProperties.length === 0 && unavailableProperties.length > 0 && (
            <div className="text-center py-8 mb-8 bg-pa-warm rounded-lg">
              <p className="body-sm font-display text-pa-dark mb-2">
                {t('homes.noneAvailable', 'No homes available for these dates')}
              </p>
              {/* Say WHY, and offer the nearest dates that satisfy the rule —
                  "no availability" alone sent a real enquiry to a competitor. */}
              {searchHint?.reason === 'tooLong' ? (
                <p className="body-sm text-pa-stone mb-4">
                  {t('homes.hintTooLong', {
                    count: searchHint.nights,
                    defaultValue: 'That search covers {{count}} nights. Here are the stays available in that period:',
                  })}
                </p>
              ) : searchHint?.reason === 'arrivalRestricted' ? (
                <p className="body-sm text-pa-stone mb-4">
                  {t('homes.hintArrival', {
                    days: (searchHint.arrivalWeekdays ?? [])
                      .map(w => new Intl.DateTimeFormat(i18n.language, { weekday: 'long', timeZone: 'UTC' })
                        .format(new Date(Date.UTC(2024, 0, 7 + w))))
                      .join(', '),
                    count: searchHint.minNights ?? 0,
                    defaultValue: 'In this season stays start on {{days}} and run at least {{count}} nights.',
                  })}
                </p>
              ) : searchHint?.reason === 'minStay' ? (
                <p className="body-sm text-pa-stone mb-4">
                  {t('homes.hintMinStay', {
                    count: searchHint.minNights ?? 0,
                    defaultValue: 'These dates need a minimum stay of {{count}} nights.',
                  })}
                </p>
              ) : (
                <p className="body-sm text-pa-stone mb-4">
                  {t('homes.noneAvailableHint', 'Try adjusting your dates or speak with our concierge')}
                </p>
              )}

              {(() => {
                const opts = searchHint?.options?.length
                  ? searchHint.options
                  : searchHint?.suggestion
                    ? [searchHint.suggestion]
                    : [];
                if (!opts.length) return null;
                const goTo = (w: { checkIn: string; checkOut: string }) => {
                  const p = new URLSearchParams(searchString);
                  p.set('checkin', w.checkIn);
                  p.set('checkout', w.checkOut);
                  navigate(`/homes?${p.toString()}`);
                };
                const label = (w: { checkIn: string; checkOut: string }) =>
                  `${fmtHintDate(w.checkIn)} → ${fmtHintDate(w.checkOut)}`;
                return (
                  <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
                    {/* First option is the primary action; the rest are equal
                        alternatives, so a guest who meant "sometime that month"
                        picks a week instead of re-typing dates. */}
                    <button
                      type="button"
                      onClick={() => goTo(opts[0])}
                      className="btn-primary inline-flex items-center gap-2 min-h-[44px]"
                    >
                      {t('homes.hintTryDates', {
                        from: fmtHintDate(opts[0].checkIn),
                        to: fmtHintDate(opts[0].checkOut),
                        defaultValue: 'Try {{from}} → {{to}}',
                      })}
                    </button>
                    {opts.slice(1).map(w => (
                      <button
                        key={w.checkIn}
                        type="button"
                        onClick={() => goTo(w)}
                        className="pa-action min-h-[44px] px-4 border border-pa-sand bg-white body-sm text-pa-dark hover:border-pa-gold transition-colors"
                      >
                        {label(w)}
                      </button>
                    ))}
                  </div>
                );
              })()}
              {/* Even when no dates work, the enquiry is worth having. */}
              {leadSent ? (
                <p className="body-sm text-pa-dark mb-4 max-w-md mx-auto">
                  {t('homes.leadThanks', "Thank you — we'll come back to you with options for these dates.")}
                </p>
              ) : (
                <form id="lead-availability" onSubmit={submitLead} className="max-w-md mx-auto mb-4" noValidate>
                  <p className="caption text-pa-stone mb-2">
                    {t('homes.leadPrompt', 'Want us to check these exact dates for you?')}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={leadName}
                      onChange={e => setLeadName(e.target.value)}
                      placeholder={t('homes.leadName', 'Name')}
                      autoComplete="name"
                      className="h-[44px] px-3 border border-pa-sand bg-white body-sm text-inherit sm:w-1/3 focus:outline-none focus:border-pa-gold"
                    />
                    <input
                      type="email"
                      required
                      value={leadEmail}
                      onChange={e => { setLeadEmail(e.target.value); setLeadError(''); }}
                      placeholder={t('homes.leadEmail', 'Email')}
                      autoComplete="email"
                      inputMode="email"
                      className="h-[44px] px-3 border border-pa-sand bg-white body-sm text-inherit flex-1 focus:outline-none focus:border-pa-gold"
                    />
                    <button
                      type="submit"
                      disabled={createLead.isPending}
                      className="btn-primary h-[44px] px-5 whitespace-nowrap disabled:opacity-50"
                    >
                      {createLead.isPending ? '…' : t('homes.leadSend', 'Send')}
                    </button>
                  </div>
                  {leadError && <p className="caption text-inherit text-red-600 mt-1.5" role="alert">{leadError}</p>}
                </form>
              )}

              <a
                href={conciergeWhatsAppHref(listingWhatsAppMessage(t, i18n.language, { ...conciergeContext, guests: effectiveGuests, reason: 'noAvailability' }))}
                target="_blank"
                rel="noopener noreferrer"
                {...trackAttributes('listing_no_availability', trackContext)}
                className="btn-ghost inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                {t('homes.talkConcierge', 'Talk to concierge')}
              </a>
            </div>
          )}

          {/* Batch error banner */}
          {batchFailed && hasDates && (
            <div className="flex items-center gap-3 bg-[#FEF3C7] border border-[#F59E0B]/30 rounded-lg px-4 py-3 mb-6">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
              <p className="body-sm text-[#92400E]">
                {t('homes.batchError', 'Live pricing is temporarily unavailable. See each property page for final pricing.')}
              </p>
            </div>
          )}

          {/* SECTION 1: Available properties (with confirmed or estimated pricing) */}
          {availableProperties.length > 0 && (
            <>
              <div className={`grid grid-cols-1 gap-6 md:grid-cols-2 ${showMap ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} md:gap-x-6 md:gap-y-10`}>
                {availableProperties.slice(0, visibleCount).map((property, index) => (
                  <div
                    key={property.id}
                    className="w-full"
                    ref={(el) => {
                      const slug = property.slug;
                      if (el) {
                        cardDataRef.current.set(slug, { property, index: index + 1 });
                        elementToSlugRef.current.set(el, slug);
                        slugToElementRef.current.set(slug, el);
                        observerRef.current?.observe(el);
                      } else {
                        const existing = slugToElementRef.current.get(slug);
                        if (existing) {
                          observerRef.current?.unobserve(existing);
                          elementToSlugRef.current.delete(existing);
                          slugToElementRef.current.delete(slug);
                        }
                        cardDataRef.current.delete(slug);
                      }
                    }}
                  >
                    <PropertyCard
                      property={property}
                      promotionBadge={blackFridayActive && isBlackFridayListingEligible(property) ? blackFridayBadge : undefined}
                      nights={searchNights}
                      checkin={searchCheckin}
                      checkout={searchCheckout}
                      guests={searchGuestsCount || undefined}
                      liveQuote={quotes[property.slug] || undefined}
                      groupContextLabel={!quotesPending && groupFreeOptions[property.slug] ? t('property.unitsAvailable', { count: groupFreeOptions[property.slug] }) : undefined}
                      quoteLoading={isPartnerHome(property) ? partner.isFetching : quotesPending}
                      batchFailed={batchFailed}
                      fromPrice={fromPrices?.[property.guestyId ?? property.supplierUid ?? '']}
                      listId="search_results"
                      listName="Search Results"
                      itemIndex={index + 1}
                      {...cardPriority('homes', index)}
                    />
                  </div>
                ))}
              </div>
              {availableProperties.length > visibleCount && (
                <div className="flex flex-col items-center gap-2 mt-10">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + HOMES_PAGE_SIZE)}
                    className="btn-ghost"
                  >
                    {t('homes.showMore', 'Show more')}
                  </button>
                  <p className="caption text-pa-stone tabular-nums" aria-live="polite">
                    {Math.min(visibleCount, availableProperties.length)} / {availableProperties.length}
                  </p>
                </div>
              )}
            </>
          )}

          {/* SECTION 2: Unavailable properties (portfolio visibility — "try other dates") */}
          {hasDates && !quotesPending && unavailableProperties.length > 0 && (
            <div className="mt-12 md:mt-16">
              <div className="border-t border-pa-sand pt-8 mb-6">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-2 h-2 rounded-full bg-pa-stone" />
                  <h2 className="body-sm font-semibold tracking-[0.06em] uppercase text-pa-stone">
                    {t('homes.unavailableSection', 'Unavailable for selected dates')}
                  </h2>
                </div>
                <p className="caption text-pa-stone ml-4">
                  {t('homes.unavailableHint', 'These homes may be available for different dates. Contact our concierge for alternatives.')}
                </p>
              </div>
              <div className={`grid grid-cols-1 gap-6 md:grid-cols-2 ${showMap ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} md:gap-x-6 md:gap-y-10 opacity-75`}>
                {unavailableProperties.map((property, idx) => (
                  <div
                    key={property.id}
                    className="w-full"
                    ref={(el) => {
                      const slug = property.slug;
                      const itemIndex = availableProperties.length + idx + 1;
                      if (el) {
                        cardDataRef.current.set(slug, { property, index: itemIndex });
                        elementToSlugRef.current.set(el, slug);
                        slugToElementRef.current.set(slug, el);
                        observerRef.current?.observe(el);
                      } else {
                        const existing = slugToElementRef.current.get(slug);
                        if (existing) {
                          observerRef.current?.unobserve(existing);
                          elementToSlugRef.current.delete(existing);
                          slugToElementRef.current.delete(slug);
                        }
                        cardDataRef.current.delete(slug);
                      }
                    }}
                  >
                    <PropertyCard
                      property={property}
                      promotionBadge={blackFridayActive && isBlackFridayListingEligible(property) ? blackFridayBadge : undefined}
                      nights={searchNights}
                      checkin={searchCheckin}
                      checkout={searchCheckout}
                      guests={searchGuestsCount || undefined}
                      liveQuote={quotes[property.slug] || undefined}
                      // Nothing of the group is free for this search: the card
                      // must not say "N units available" beside it.
                      groupContextLabel={groupFreeOptions[property.slug] === 0 ? '' : undefined}
                      quoteLoading={false}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* No results */}
          {filtered.length === 0 && (
            <div className="text-center py-16 md:py-24 max-w-md mx-auto">
              <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-pa-warm">
                <Search className="w-5 h-5 text-pa-stone" />
              </div>
              <h3 className="headline-sm text-pa-dark mb-2">{t('homes.noMatch', 'No homes match your criteria')}</h3>
              <p className="body-md mb-8">{t('homes.noMatchHint', 'Try adjusting your filters or contact our team for help.')}</p>
              <div className="flex items-center justify-center gap-4 flex-wrap">
                <button onClick={clearFilters} className="btn-primary">{t('filters.clearAll')}</button>
                <a
                  href={conciergeWhatsAppHref(listingWhatsAppMessage(t, i18n.language, { ...conciergeContext, reason: 'noMatch' }))}
                  target="_blank"
                  rel="noopener noreferrer"
                  {...trackAttributes('listing_no_match', trackContext)}
                  className="btn-ghost inline-flex items-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  {t('homes.talkConcierge', 'Talk to concierge')}
                </a>
              </div>
            </div>
          )}

          </div>
          {showMap && (
            <div className="hidden lg:block lg:sticky lg:top-[calc(5rem+96px+1.25rem)] lg:h-[calc(100dvh-5rem-96px-2.5rem)] xl:top-[calc(5rem+52px+1.25rem)] xl:h-[calc(100dvh-5rem-52px-2.5rem)]">
              <Suspense fallback={<div className="h-full rounded-xl bg-pa-warm animate-pulse" />}>
                <HomesMap
                  properties={hasDates && !quotesPending ? availableProperties : filtered}
                  fromPrices={fromPrices}
                  quotes={quotes}
                  checkin={searchCheckin}
                  checkout={searchCheckout}
                  guests={searchGuestsCount || undefined}
                  lang={i18n.language}
                  className="h-full"
                />
              </Suspense>
            </div>
          )}
        </div>
      </section>

      <section className="py-10 bg-pa-cream">
        <div className="container max-w-3xl text-center">
          <h2 className="headline-sm text-pa-dark mb-3">{t('conversion.helpTitle')}</h2>
          <p className="body-md text-pa-earth mb-5">{t('conversion.helpBody')}</p>
          <Link href="/contact" className="btn-ghost">{t('homes.talkConcierge')}</Link>
        </div>
      </section>

      <StayCollections extended />
      {/* The homes not yet shown as cards, by name, at the end of the page:
          every home keeps a crawlable path from the catalogue in the served
          HTML (only 12 of 93 had one, auditoria set/2026). It shrinks as
          "show more" brings them into the grid. */}
      {availableProperties.length > visibleCount && (
        <section className="bg-white border-t border-pa-sand py-10">
          <nav aria-labelledby="more-homes-index" className="container">
            <h2 id="more-homes-index" className="eyebrow text-pa-stone mb-4">
              {t('homes.moreHomesIndex', 'More homes')}
            </h2>
            <ul className="columns-1 sm:columns-2 lg:columns-3 gap-x-8 body-sm text-sm">
              {availableProperties.slice(visibleCount).map((property) => (
                <li key={property.id} className="break-inside-avoid py-1 leading-snug text-balance">
                  <Link
                    href={propertyTripHref(property.slug, { checkin: searchCheckin, checkout: searchCheckout, guests: searchGuestsCount || undefined })}
                    className="text-pa-dark underline-offset-4 hover:underline"
                  >
                    {getDisplayName(property)}
                  </Link>
                  {/* The place stays whole and stays with the last word of the
                      name: a second line never starts with the dot and never
                      splits "Viana do / Castelo". */}
                  {property.locality && <>{'\u00A0'}<span className="text-pa-stone whitespace-nowrap">· {property.locality}</span></>}
                </li>
              ))}
            </ul>
          </nav>
        </section>
      )}
      {!collection && (
        <section className="bg-white border-t border-pa-sand py-10 md:py-14">
          <div className="container">
            <nav aria-labelledby="homes-regions-title" className="mb-10">
              <h2 id="homes-regions-title" className="headline-md text-pa-dark mb-5">{seoCopy.regionsTitle}</h2>
              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {seoCopy.regions.map(region => (
                  <li key={region.slug}>
                    <Link href={withEditorialTrip(`/destinations/${region.slug}`, searchString)} className="group flex items-center justify-between gap-2 min-h-12 rounded-xl border border-pa-sand px-4 py-3 body-sm text-pa-dark hover:border-pa-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-pa-gold">
                      <span>{region.name}</span><ArrowRight size={16} aria-hidden="true" className="shrink-0 text-pa-gold-aa" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="max-w-3xl" id="homes-faq">
              <h2 className="headline-md text-pa-dark mb-4">{seoCopy.faqTitle}</h2>
              {seoCopy.faqs.map(({ question, answer }) => (
                <details key={question} className="group border-b border-pa-sand first-of-type:border-t">
                  <summary className="flex items-center justify-between gap-4 py-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden body-md font-medium text-pa-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-pa-gold">
                    {question}<ChevronDown size={18} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
                  </summary>
                  <p className="body-sm text-pa-earth pb-5 leading-relaxed">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}
      <Footer />
      <ListingWhatsApp href={listingWhatsAppHref} context={trackContext} />
    </div>
  );
}

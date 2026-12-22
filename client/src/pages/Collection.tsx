/* ==========================================================================
   COLLECTION — programmatic SEO landing pages built from live catalogue data
   ("Villas with private pool", "Sea-view villas", …). One config entry in
   collections.json = one indexable page: real listings, localized intro,
   ItemList JSON-LD, and cross-links between collections. The acquisition
   channel this site can grow without buying a single click.
   ========================================================================== */
import { ArrowRight } from 'lucide-react';
import { CollectionEditorialHero, CollectionEditorialPlanning, collectionIntroParts } from '@/components/collections/CollectionEditorial';
import { revealFocusedLink } from '@/lib/revealFocusedLink';
import { usePartnerPrices } from '@/hooks/usePartnerPrices';
import type { CollectionFilter } from '@/lib/collectionFilters';
import { COLLECTION_EDITORIAL_SLUGS } from '@shared/collectionSearchSlugs';
import { collectionUnitOptionCount, selectCollectionHomes } from '@/lib/collectionHomes';
import { getDisplayName } from '@/lib/format';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearch } from 'wouter';
import { editorialTripContext, propertyTripHref, withEditorialTrip } from '@shared/editorialTripContext';
import { collectionPlanning, collectionUnitOptionsLabel, collectionCapacityCopy } from '@/data/collectionPlanning';
import FaqItem from '@/components/ui/FaqItem';
import { useTranslation } from 'react-i18next';
import { trpc } from '@/lib/trpc';
import { usePageMeta } from '@/hooks/usePageMeta';
import type { Property } from '@/lib/types';
import collectionsData from '@/data/collections.json';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import PropertyCard from '@/components/property/PropertyCard';
import { cardPriority } from '@/lib/listingImagePriority';
import { useFromPrices } from '@/hooks/useFromPrices';
import { StructuredData, buildBreadcrumbSchema, buildFaqPageSchema } from '@/components/seo/StructuredData';
import NotFound from '@/pages/NotFound';
import ListingWhatsApp from '@/components/homes/ListingWhatsApp';
import { conciergeWhatsAppHref, listingWhatsAppMessage } from '@/lib/whatsappMessage';

interface CollectionDef extends CollectionFilter {
  en: { title: string; metaDescription: string; intro: string };
  pt: { title: string; metaDescription: string; intro: string };
}
const COLLECTIONS = collectionsData as CollectionDef[];

/** Cards added to the grid by each "show more". */
const COLLECTION_PAGE_SIZE = 12;

import SeasonalCollection from '@/pages/SeasonalCollection';
import { isSeasonalSlug } from '@shared/seasonalCollections';

export default function Collection() {
  const { slug } = useParams<{ slug: string }>();
  return isSeasonalSlug(slug) ? <SeasonalCollection key={slug} slug={slug} /> : <CatalogueCollection />;
}

function CatalogueCollection() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const search = useSearch();
  const trip = editorialTripContext(search);
  const def = COLLECTIONS.find(c => c.slug === slug);
  // Twelve homes at a time, as in the catalogue (auditoria de design, 14 nov
  // 2026: "Villas with pools" was 35 phone screens of cards). The names of
  // the homes not yet in the grid are listed at the end of the page, so each
  // keeps a link in the served HTML.
  const [visibleCount, setVisibleCount] = useState(COLLECTION_PAGE_SIZE);
  useEffect(() => { setVisibleCount(COLLECTION_PAGE_SIZE); }, [slug]);

  const { data: propsData, isLoading } = trpc.properties.catalogForSite.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const lang = (i18n.language || 'en').split('-')[0];
  const copy = def ? ((def as any)[lang] ?? def.en) : null;
  const planning = def ? collectionPlanning(def.slug, lang) : null;
  const isEditorialCollection = !!def && (COLLECTION_EDITORIAL_SLUGS as readonly string[]).includes(def.slug);
  const minimumGuests = def?.filter.min ?? 12;
  const capacityContext = def?.slug === 'large-group-villas' && trip.guests && trip.guests > minimumGuests
    ? collectionCapacityCopy(lang, trip.guests, minimumGuests) : null;
  // Rebuild from validated dates only: resetting capacity must not carry the
  // old guest count or arbitrary query parameters into the collection.
  const resetDates = new URLSearchParams();
  if (trip.checkin && trip.checkout) {
    resetDates.set('checkin', trip.checkin);
    resetDates.set('checkout', trip.checkout);
  }
  const capacityResetHref = `/collections/${def?.slug}${resetDates.size ? `?${resetDates}` : ''}`;

  const homes = useMemo(() => {
    if (!def || !propsData) return [] as Property[];
    return selectCollectionHomes(propsData as Property[], def, trip.guests);
  }, [propsData, def, trip.guests]);

  const fromIds = useMemo(() => homes.filter(h => h.guestyId).map(h => h.guestyId!), [homes]);
  // Starts from the prices the server put into the page (useFromPrices).
  const { data: fromPrices } = useFromPrices(fromIds);

  const partner = usePartnerPrices(homes);

  usePageMeta({
    title: copy ? `${copy.title} | Portugal Active` : 'Collection | Portugal Active',
    description: copy?.metaDescription ?? '',
    url: `/collections/${slug}`,
    // Unknown slug: a 404 on the server (NotFound below), noindex here too,
    // no alternates — its effect ran after NotFound's and wrote them back (P7).
    noindex: !def || !copy,
  });

  const graph = useMemo(() => {
    if (!def || !copy) return null;
    if (!homes.length && !isEditorialCollection) return null;
    return [
      ...(homes.length ? [{
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: copy.title,
        numberOfItems: homes.length,
        itemListElement: homes.slice(0, 30).map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: getDisplayName(p),
          url: `https://www.portugalactive.com/${lang}/homes/${p.slug}`,
        })),
      }] : []),
      ...(isEditorialCollection && planning ? [buildFaqPageSchema(planning.questions.map(q => ({ question: q.q, answer: q.a })))] : []),
      buildBreadcrumbSchema([
        { name: t('propertyDetail.breadcrumbHome', 'Home'), item: 'https://www.portugalactive.com/' + lang },
        { name: t('nav.properties', 'Homes'), item: 'https://www.portugalactive.com/' + lang + '/homes' },
        { name: copy.title, ...(isEditorialCollection ? { item: 'https://www.portugalactive.com/' + lang + '/collections/' + slug } : {}) },
      ]),
    ];
  }, [def, copy, homes, lang, isEditorialCollection, planning, t]);

  if (!def || !copy) return <NotFound />;

  const others = COLLECTIONS.filter(c => c.slug !== slug);
  const introParts = copy.planningIntro
    ? { lead: copy.intro, rest: copy.planningIntro }
    : collectionIntroParts(copy.intro);
  const contactHref = withEditorialTrip(`/contact?subject=plan-my-stay&collection=${encodeURIComponent(def.slug)}`, search);
  const availabilityHref = withEditorialTrip(`/homes?collection=${encodeURIComponent(def.slug)}`, search);
  // Phone shortcut to the concierge, with the collection and any trip dates
  // already in the message (ux-home-plp-06).
  const whatsappHref = conciergeWhatsAppHref(listingWhatsAppMessage(t, lang, {
    collection: copy.title, checkin: trip.checkin, checkout: trip.checkout, guests: trip.guests,
  }));

  return (
    <div className="min-h-screen bg-[#FAFAF7]">
      {graph && (isEditorialCollection
        ? <script id={`sd-collection-${slug}`} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              { '@type': 'CollectionPage', name: copy.title, description: copy.metaDescription, url: `https://www.portugalactive.com/${lang}/collections/${slug}`, inLanguage: lang },
              ...graph.map(({ '@context': _context, ...node }) => node),
            ],
          }).replace(/</g, '\\u003c') }} />
        : <StructuredData id={`collection-${slug}`} data={graph} />)}
      <Header />
      <div className={isEditorialCollection ? 'minho-editorial collection-editorial' : undefined}>
      {isEditorialCollection ? <>
        <CollectionEditorialHero slug={def.slug} homes={homes} title={copy.title} lead={introParts.lead}
          kicker={t('collections.eyebrow')} browseLabel={t('header.allProperties')} homesLabel={t('destinationStrip.title')}
          contactLabel={planning?.contact ?? t('nav.contact')} contactHref={contactHref} search={search} />
        <nav className="minho-chapters collection-chapters" aria-label={t('collections.eyebrow')}>
          <div className="container" onFocus={revealFocusedLink}>
            <a href="#collection-homes">{t('destinationGrowth.homes')}</a>
            {planning && <a href="#collection-planning">{planning.title}</a>}
            {planning && <a href="#collection-faq">{planning.questionsTitle}</a>}
            <a href="#collection-related">{t('collections.more')}</a>
          </div>
        </nav>
      </> : <section className="page-intro"><div className="container">
        <p className="text-[12px] font-medium tracking-[0.14em] uppercase text-[#806A48] mb-3">
          {t('collections.eyebrow', 'Curated collection')}
        </p>
        <h1 className="font-display text-[clamp(1.8rem,4vw,2.6rem)] font-light text-[#1A1A18] mb-3" style={{ textWrap: 'balance' as any }}>
          {copy.title}
        </h1>
        <p className="text-[16px] text-pa-stone max-w-[62ch] leading-relaxed" style={{ fontWeight: 400 }}>
          {copy.intro}
        </p>
        {homes.length > 0 && (
          <p className="text-[15px] text-pa-stone mt-3">
            {t('collections.count', '{{count}} homes in this collection', { count: homes.length })}
          </p>
        )}
        {capacityContext && <div className="mt-3 text-[15px] text-pa-stone">
          <p>{capacityContext.context}</p>
          <Link href={capacityResetHref} className="inline-flex min-h-11 items-center text-pa-gold-aa underline underline-offset-4">
            {capacityContext.reset}
          </Link>
        </div>}
      </div></section>}

      <section id={isEditorialCollection ? 'collection-homes' : undefined} className={isEditorialCollection ? 'collection-homes' : 'container pt-8 pb-12 md:pb-16'}>
        <div className={isEditorialCollection ? 'container' : undefined}>
        {isEditorialCollection ? <div className="collection-homes-head">
          <div>
            <h2>{t('destinationStrip.title')}</h2>
            {homes.length > 0 && <p>{t('collections.count', { count: homes.length })}</p>}
          </div>
          <Link href={availabilityHref} className="minho-text-link shrink-0" style={{ textTransform: 'none' }}>{t('collections.checkAvailability')}<ArrowRight size={17} aria-hidden="true" /></Link>
        </div> : <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 mb-8 border-b border-pa-sand pb-8">
          {planning && <div className="max-w-xl">
            <h2 className="text-xl font-display text-pa-dark mb-2">{planning.title}</h2>
            <p className="body-sm text-pa-earth">{planning.help}</p>
          </div>}
          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <Link href={withEditorialTrip(`/homes?collection=${encodeURIComponent(def.slug)}`, search)} className="btn-primary text-center" style={{ textTransform: 'none' }}>{t('collections.checkAvailability')}</Link>
            {planning && <Link href={withEditorialTrip(`/contact?subject=plan-my-stay&collection=${encodeURIComponent(def.slug)}`, search)} className="btn-ghost text-center" style={{ textTransform: 'none' }}>{planning.contact}</Link>}
          </div>
        </div>}
        {isEditorialCollection && capacityContext && <div className="collection-capacity-context mb-6 text-[15px] text-pa-stone">
          <p>{capacityContext.context}</p>
          <Link href={capacityResetHref} className="inline-flex min-h-11 items-center text-pa-gold-aa underline underline-offset-4">
            {capacityContext.reset}
          </Link>
        </div>}
        {isLoading && <p className="body-sm text-pa-earth" role="status">{t('bookingWidget.loadingCalendar')}</p>}
        {!isLoading && homes.length === 0 && <p className="body-sm text-pa-earth mb-6">{t('homes.noMatch')}</p>}

        {/* data-listing-results: the WhatsApp float waits until its first card has scrolled away. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8" data-listing-results="">
          {homes.slice(0, visibleCount).map((property, idx) => (
            <PropertyCard
              key={property.id}
              property={property}
              listId={`collection_${slug}`}
              listName={copy.title}
              itemIndex={idx}
              checkin={trip.checkin}
              checkout={trip.checkout}
              guests={trip.guests}
              groupContextLabel={def.slug === 'large-group-villas' ? collectionUnitOptionsLabel(lang, collectionUnitOptionCount(property)) : undefined}
              fromPrice={property.supplierUid ? partner.prices[property.supplierUid] : fromPrices?.[property.guestyId ?? '']}
              {...cardPriority('collection', idx)}
            />
          ))}
        </div>
        {homes.length > visibleCount && (
          <div className="flex flex-col items-center gap-2 mt-10">
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + COLLECTION_PAGE_SIZE)}
              className="btn-ghost"
            >
              {t('homes.showMore', 'Show more')}
            </button>
            <p className="caption text-pa-stone tabular-nums" aria-live="polite">{visibleCount} / {homes.length}</p>
          </div>
        )}
        </div>
      </section>

      {isEditorialCollection && planning && <CollectionEditorialPlanning slug={def.slug} homes={homes}
        title={planning.title} intro={introParts.rest} help={planning.help} contactLabel={planning.contact}
        contactHref={contactHref} search={search} />}
      {planning && <section id={isEditorialCollection ? 'collection-faq' : undefined}
        className={isEditorialCollection ? 'collection-faq' : 'container max-w-4xl pb-12 md:pb-16'}>
        <div className={isEditorialCollection ? 'container max-w-4xl' : undefined}>
        <h2 className="headline-md text-pa-dark mb-6">{planning.questionsTitle}</h2>
        {planning.questions.map(item => <FaqItem key={item.q} item={{ ...item, ...(item.link ? { link: { ...item.link, href: withEditorialTrip(item.link.href, search) } } : {}) }} />)}
        </div>
      </section>}

      {/* Cross-links — internal linking is the point of a programmatic set */}
      <section id={isEditorialCollection ? 'collection-related' : undefined} className={isEditorialCollection ? 'collection-related' : 'container pb-16'}>
        <div className={isEditorialCollection ? 'container' : undefined}>
        {isEditorialCollection ? <h2>{t('collections.more')}</h2> : <p className="text-[12px] font-medium tracking-[0.14em] uppercase text-[#806A48] mb-4">
          {t('collections.more', 'More collections')}
        </p>}
        <div className={isEditorialCollection ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'flex flex-wrap gap-2'}>
          {others.map(c => (
            <Link
              key={c.slug}
              href={withEditorialTrip(`/collections/${c.slug}`, search)}
              className={isEditorialCollection ? "collection-related-link" : "pa-action min-h-[40px] inline-flex items-center px-4 py-2 tracking-normal! text-left! border border-[#E8E4DC] bg-white text-[15px] text-[#1A1A18] hover:border-[#8B7355] transition-colors"}
            >
              {((c as any)[lang] ?? c.en).title}{isEditorialCollection && <ArrowRight size={16} aria-hidden="true" />}
            </Link>
          ))}
        </div>
        </div>
      </section>
      {homes.length > visibleCount && (
        <section className="bg-white border-t border-pa-sand py-10">
          <nav aria-labelledby="more-homes-index" className="container">
            <h2 id="more-homes-index" className="eyebrow text-pa-stone mb-4">{t('homes.moreHomesIndex', 'More homes')}</h2>
            <ul className="columns-1 sm:columns-2 lg:columns-3 gap-x-8 body-sm text-sm">
              {homes.slice(visibleCount).map((property) => (
                <li key={property.id} className="break-inside-avoid py-1 leading-snug text-balance">
                  <Link href={propertyTripHref(property.slug, { checkin: trip.checkin, checkout: trip.checkout, guests: trip.guests })} className="text-pa-dark underline-offset-4 hover:underline">
                    {getDisplayName(property)}
                  </Link>
                  {property.locality && <>{'\u00A0'}<span className="text-pa-stone whitespace-nowrap">· {property.locality}</span></>}
                </li>
              ))}
            </ul>
          </nav>
        </section>
      )}
      </div>
      <Footer />
      <ListingWhatsApp
        href={whatsappHref}
        context={{ 'item-list-id': `collection_${slug}`, 'search-checkin': trip.checkin, 'search-checkout': trip.checkout }}
      />
    </div>
  );
}

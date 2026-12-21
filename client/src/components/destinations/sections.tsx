import { RealEstateLocalCTA } from './RealEstateLocalCTA';
import { discoveryText, featuredDestinationHomes } from '@/data/destination-discovery';
import { visibleDestinationHomes } from '@/lib/destinationHomes';
/* ==========================================================================
   DESTINATION — 11-SECTION TEMPLATE COMPONENTS
   ========================================================================

   Implements the 12-section template defined by the destinations strategy
   doc (May 2026, hub-and-spoke editorial) plus the Cowork editorial
   deliverable that adds `primaryAccolade`, intro paragraphs per section,
   a standalone `Events` block, and richer per-mode transport / seasonal
   copy. Each component renders its own slice of the Destination object
   and returns null when its data slice is missing — so the Viana pilot
   shows all twelve, while scaffolded spokes display only what has been
   written.

   The template is meant to read like Aman Journal / Six Senses Stories /
   Mr & Mrs Smith — editorial first, conversion second. Section 12 carries
   the dual funnel (guest CTA + owners CTA) per strategy doc §7.
   ========================================================================== */

import { destinationHomesHref } from '@shared/destinationNavigation';
import { destinationSearchCopy } from '@shared/destinationSearchCopy';
import { useMemo } from 'react';
import { usePartnerPrices } from '@/hooks/usePartnerPrices';
import { useFromPrices } from '@/hooks/useFromPrices';
import BookingCTA from '@/components/property/BookingCTA';
import { Link, useSearch } from 'wouter';
import { editorialTripContext, withEditorialTrip } from '@shared/editorialTripContext';
import { pushDL } from '@/lib/datalayer';
import { useTranslation, Trans } from 'react-i18next';
import { placeVars } from '@shared/regionPhrases';
import { localizeDuration } from '@/lib/duration';
import { ArrowRight, Plane, Train, Car, Globe, Plus, Calendar, Bike } from 'lucide-react';
import type { Destination, Property, Product } from '@/lib/types';
import { formatEurEditorial, frenchSpacing } from '@/lib/format';
import { cdnResize, cdnSrcSet } from '@/lib/images';
import PropertyCard from '@/components/property/PropertyCard';
import { GuideBody, GuideHeading, GuideSection } from './GuideSection';

/* ── 1. HERO EDITORIAL ────────────────────────────────────────────────── */

/** Values for strings that put the destination in a sentence —
 *  {{inPlace}} "no Algarve", {{toPlace}} "ao Algarve", {{thePlace}} "o Algarve" —
 *  around the name the page shows (auditoria out/2026, i18n-copy-08). */
function destVars(d: Destination, lang: string) {
  return { name: d.name, ...placeVars(d.slug, lang, d.name) };
}

interface HeroEditorialProps {
  destination: Destination;
}

export function HeroEditorial({ destination: d }: HeroEditorialProps) {
  const { t, i18n } = useTranslation();
  const heroImage = d.regionImage || d.coverImage;
  return <section className="page-hero">
    {heroImage ? <img src={cdnResize(heroImage, 1600)} srcSet={cdnSrcSet(heroImage, [768,1280,1920])} sizes="100vw" alt={`${d.name}, Portugal`} className="absolute inset-0 w-full h-full object-cover" width={1600} height={900} fetchPriority="high" /> : <div className="absolute inset-0 placeholder-image" />}
    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-black/10" />
    <div className="relative container z-10">
      <Link href="/destinations" className="inline-flex min-h-11 items-center text-sm text-white/80 mb-2">← {t('destinationsPage.backToDestinations')}</Link>
      <h1 className="headline-xl text-white mb-4">{d.name}</h1>
      {(d.heroSubtitle || d.tagline) && <p className="body-lg max-w-xl !text-white/90">{d.heroSubtitle || d.tagline}</p>}
      <a href="#destination-homes" className="btn-white mt-6">{t(d.slug === 'esposende' ? 'planning.alternativeHomes' : 'destinationDetail.homesIn', destVars(d, i18n.language))} <ArrowRight className="w-4 h-4" /></a>
      {d.primaryAccolade && <p className="text-xs text-white/80 mt-5 max-w-xl">{d.primaryAccolade.text}{'\u00A0· '}{d.primaryAccolade.source}</p>}
    </div>
  </section>;
}

/* ── 2. WHY THIS PLACE ────────────────────────────────────────────────── */

export function WhyThisPlace({ destination: d }: { destination: Destination }) {
  const { t, i18n } = useTranslation();
  if (!d.whyDescription) return null;
  return (
    <section className="section-padding bg-white">
      <div className="container max-w-3xl mx-auto">
        {d.whyOverline && (
          <p className="text-[13px] font-medium text-pa-gold-aa mb-4 tracking-[0.08em]">
            {d.whyOverline}
          </p>
        )}
        <h2 className="headline-lg text-[#1A1A18] mb-8">
          {t('destinationDetail.whyTitle', destVars(d, i18n.language))}
        </h2>
        {d.whyDescription.split('\n\n').map((para, i) => (
          <p key={i} className="body-lg mb-5 last:mb-0">{para}</p>
        ))}
        {d.pullQuote && (
          <blockquote className="mt-10 pl-5 border-l-2 border-[#8B7355] max-w-xl">
            <p
              className="text-[#3A3A35] italic"
              style={{ fontFamily: 'var(--font-display)', fontSize: '19px', lineHeight: 1.45 }}
            >
              “{d.pullQuote.text}”
            </p>
            <footer className="text-[13px] text-pa-earth mt-3 tracking-[0.04em]">
              — {d.pullQuote.source}
              {d.pullQuote.year ? `, ${d.pullQuote.year}` : ''}
            </footer>
          </blockquote>
        )}
      </div>
    </section>
  );
}

/* ── 3. WHERE TO STAY ─────────────────────────────────────────────────── */

interface WhereToStayProps {
  destination: Destination;
  properties: Property[];
  heading?: string;
  intro?: string;
  sectionId?: string;
  viewAllHref?: string;
  featured?: boolean;
}

export function WhereToStay({ destination: d, properties, heading, intro, sectionId = 'destination-homes', viewAllHref, featured = false }: WhereToStayProps) {
  const { t, i18n } = useTranslation();
  const search = useSearch();
  const trip = editorialTripContext(search);
  const regionalAlternatives = d.slug === 'esposende' && !properties.some(p => p.locality?.toLowerCase() === 'esposende');
  // Preserve the city-only Porto and regional alternatives labels: do not
  // present a nearby villa as if it were in the city, or imply Esposende
  // has local inventory when only regional alternatives are available.
  const searchCopy = sectionId === 'destination-homes' && !regionalAlternatives && d.status === 'active' && !d.comingSoon
    ? destinationSearchCopy(d.slug, i18n.language) : undefined;
  const searchHeading = d.slug === 'porto' && heading ? heading : searchCopy?.heading;
  // Same selection as the early strip (DestinationHomesStrip): one price query for both.
  const visibleHomes = useMemo(() => visibleDestinationHomes(properties, { slug: d.slug, featured }), [properties, featured, d.slug]);
  const listingIds = useMemo(() => visibleHomes.filter(p => p.guestyId).map(p => p.guestyId!), [visibleHomes]);
  // Starts from the prices the server put into the page (useFromPrices).
  const { data: fromPrices } = useFromPrices(listingIds);
  const partner = usePartnerPrices(visibleHomes);
  const hasNotes = featured && visibleHomes.some(p => featuredDestinationHomes[d.slug]?.some(pick => pick.id === p.guestyId));
  if (properties.length === 0) {
    if (d.comingSoon) return null;
    return (
      <section id={sectionId} className="section-padding bg-white scroll-mt-24">
        <div className="container max-w-xl text-center">
          <h2 className="headline-lg text-[#1A1A18] mb-4">
            {t('destinationDetail.newHomesComingSoon', destVars(d, i18n.language))}
          </h2>
          <p className="body-lg">
            {t('destinationDetail.newHomesComingSoonSubtitle', destVars(d, i18n.language))}
          </p>
        </div>
      </section>
    );
  }
  return (
    <section id={sectionId} className="section-padding bg-white scroll-mt-24">
      <div className="container">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
          <div className="max-w-2xl">
            <h2 className="headline-lg text-[#1A1A18]">
              {searchHeading || heading || t(regionalAlternatives ? 'planning.alternativeHomes' : 'destinationDetail.homesIn', destVars(d, i18n.language))}
            </h2>
            <p className="body-md mt-3">{searchCopy?.description || intro || t(regionalAlternatives ? 'planning.noLocalHomes' : 'conversion.homesIntro')}</p>
            {searchCopy && intro && intro !== searchCopy.description && <p className="body-md mt-2">{intro}</p>}
            {trip.checkin && trip.checkout && <p className="text-sm leading-relaxed mt-3 text-pa-stone-aa">{t('planning.datesKept')} <time dateTime={trip.checkin}>{new Date(trip.checkin+'T12:00:00Z').toLocaleDateString(i18n.language,{timeZone:'UTC'})}</time> – <time dateTime={trip.checkout}>{new Date(trip.checkout+'T12:00:00Z').toLocaleDateString(i18n.language,{timeZone:'UTC'})}</time>. {t('planning.checkPrice')}</p>}
          </div>
          <Link
            href={withEditorialTrip(viewAllHref || destinationHomesHref(d), search)}
            onClick={() => pushDL({event:'destination_planning',destination:d.slug,language:i18n.language.split('-')[0],section:'homes',action:'homes'})}
            className="btn-ghost shrink-0 self-start"
          >
            {t('destinationDetail.viewAllHomes')} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleHomes.map((p, index) => {
            const recommendation = featured ? featuredDestinationHomes[d.slug]?.find(pick => pick.id === p.guestyId) : undefined;
            return <div key={p.id}>
              {/* With notes under the cards, each card keeps its own height
                  (as before the price line was pinned to the card's foot):
                  a card as tall as its cell pushed its note out of the cell,
                  under the next row's photo, and a card with no note grew to
                  its neighbour's note. */}
              <PropertyCard key={p.id} property={p} checkin={trip.checkin} checkout={trip.checkout} guests={trip.guests} hidePrice={!!trip.checkin} listId={`destination_${d.slug}`} listName={d.name} itemIndex={index} fromPrice={p.supplierUid ? partner.prices[p.supplierUid] : fromPrices?.[p.guestyId ?? '']} fillCell={!hasNotes} />
              {recommendation && <p className="mt-4 pl-4 border-l-2 border-pa-gold-aa text-[15px] leading-relaxed text-pa-stone-aa">{discoveryText(recommendation.reason, i18n.language)}</p>}
            </div>;
          })}
        </div>
      </div>
    </section>
  );
}

/* ── 4. THE JOURNAL ───────────────────────────────────────────────────── */

interface JournalArticle {
  slug: string;
  title: string;
  excerpt?: string;
  coverImage?: string;
  publishedAt?: string;
}

interface TheJournalProps {
  destination: Destination;
  articles: JournalArticle[];
}

export function TheJournal({ destination: d, articles }: TheJournalProps) {
  const { t, i18n } = useTranslation();
  const search = useSearch();
  if (articles.length === 0) return null;
  const heading = t('destinationGrowth.journalTitle', destVars(d, i18n.language));
  return (
    <section className="section-padding bg-[#FAFAF7]">
      <div className="container">
        <h2 className="headline-lg text-[#1A1A18] mb-3">{heading}</h2>
        <p className="body-lg text-pa-earth mb-8">
          {t('destinationGrowth.journalIntro')}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {articles.slice(0, 3).map((a, index) => (
            <Link key={a.slug} href={withEditorialTrip(`/blog/${a.slug}`, search)} className="group flex items-start gap-4 border-t border-pa-sand pt-5 pb-3">
              <div
                className="relative shrink-0 self-stretch overflow-hidden rounded-xl bg-pa-sand/40 w-24 min-h-28 flex items-center justify-center"
              >
                {a.coverImage ? (
                  <img
                    src={cdnResize(a.coverImage, 320)}
                    srcSet={cdnSrcSet(a.coverImage, [160, 240, 320])}
                    sizes="96px"
                    alt=""
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    loading="lazy"
                    width={96}
                    height={112}
                  />
                ) : <span aria-hidden="true" className="font-display text-4xl text-pa-brown">0{index + 1}</span>}
              </div>
              <div className="min-w-0 flex-1">
              {/* Not balanced: balancing put a French ":" at the start of a line
                  and split hyphenated words; the French spaces are kept. */}
              <h3
                className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-1.5 group-hover:text-pa-gold-aa transition-colors"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {frenchSpacing(a.title, i18n.language)}
              </h3>
              {a.excerpt && (
                <p className="text-[15px] text-pa-earth leading-relaxed line-clamp-2" style={{ fontWeight: 400 }}>
                  {a.excerpt}
                </p>
              )}
              <ArrowRight aria-hidden="true" className="w-4 h-4 text-pa-brown mt-3 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 5. WHAT TO SEE AND DO ────────────────────────────────────────────── */

export function WhatToSeeAndDo({ destination: d }: { destination: Destination }) {
  const { t, i18n } = useTranslation();
  const intro = d.thingsToDoIntro;
  if (!d.thingsToDo || d.thingsToDo.length === 0) {
    if (d.insiderRecommendations && d.insiderRecommendations.length > 0) {
      return (
        <section className="section-padding bg-[#F5F1EB]">
          <div className="container">
            <h2 className="headline-lg text-[#1A1A18] mb-3">{t('destinationDetail.guide.seeAndDoTitle')}</h2>
            <p className="body-lg text-pa-earth mb-8">{t('destinationDetail.guide.conciergePicks', destVars(d, i18n.language))}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-4xl mx-auto">
              {d.insiderRecommendations.map((rec, i) => (
                <div key={i} className="bg-white border border-[#E8E4DC] rounded-xl p-6">
                  {rec.category && (
                    <span className="text-[13px] font-medium tracking-[0.02em] text-pa-stone mb-2 block">
                      {rec.category.replace('-', ' ')}
                    </span>
                  )}
                  <h3 className="font-display text-lg text-[#1A1A18] mb-2">{rec.name}</h3>
                  <p className="text-[15px] text-pa-earth leading-relaxed" style={{ fontWeight: 400 }}>
                    {rec.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      );
    }
    return null;
  }
  return (
    <section className="section-padding bg-[#F5F1EB]">
      <div className="container">
        <h2 className="headline-lg text-[#1A1A18] mb-3">{t('destinationDetail.guide.seeAndDoTitleNamed', destVars(d, i18n.language))}</h2>
        <p
          className="body-lg text-[#3A3A35] mb-10 max-w-3xl leading-relaxed"
          style={{ fontWeight: 400 }}
        >
          {intro ?? t('destinationDetail.guide.seeAndDoIntroFallback')}
        </p>
        <div className="space-y-12">
          {d.thingsToDo.map(group => (
            <div key={group.heading}>
              <h3
                className="text-[22px] leading-snug font-medium text-[#1A1A18] mb-5 tracking-[0.01em]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {group.heading}
              </h3>
              {/* Each card is three rows of the grid (a subgrid): the titles of
                  a row share a height, so when one takes two lines at 19 px the
                  texts of that row still start level. */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-y-0 md:-mb-4">
                {group.items.map(item => (
                  <div key={item.name} className="bg-white border border-[#E8E4DC] rounded-xl p-5 md:grid md:grid-rows-subgrid md:row-span-3 md:mb-4">
                    {item.category ? (
                      <span className="text-[12px] font-medium tracking-[0.04em] text-pa-stone mb-2 block uppercase">
                        {item.category}
                      </span>
                    ) : <span aria-hidden className="hidden md:block" />}
                    <h4
                      className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-2 text-balance"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {item.name}
                    </h4>
                    <p className="text-[15px] text-pa-earth leading-relaxed" style={{ fontWeight: 400 }}>
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 6. WHEN TO VISIT ─────────────────────────────────────────────────── */

const SEASON_LABEL_KEY: Record<string, string> = {
  spring: 'seasonSpring',
  summer: 'seasonSummer',
  autumn: 'seasonAutumn',
  winter: 'seasonWinter',
};

/** `anchor`: the id of the element around this section that the chapter row
 *  links to. A link to it opens the section on a phone (GuideSection). */
export function WhenToVisit({ destination: d, anchor }: { destination: Destination; anchor?: string }) {
  const { t, i18n } = useTranslation();
  // No structured seasons → fall back to the single-line bestTimeToVisit.
  if (!d.seasons) {
    if (!d.bestTimeToVisit) return null;
    return (
      <section className="py-12 bg-white">
        <div className="container max-w-3xl mx-auto">
          <h2 className="headline-lg text-[#1A1A18] mb-6">{t('destinationDetail.guide.whenToVisitTitle')}</h2>
          <p className="body-lg">{d.bestTimeToVisit}</p>
        </div>
      </section>
    );
  }
  const seasons: Array<{ key: string; label: string; text: string }> = [];
  for (const key of ['spring', 'summer', 'autumn', 'winter'] as const) {
    const text = d.seasons[key];
    if (text) seasons.push({ key, label: t('destinationDetail.guide.' + SEASON_LABEL_KEY[key]), text });
  }
  if (seasons.length === 0 && !d.seasons.bestForFirstTime) return null;

  // The gap under the intro line belongs to the body (mt-10, as the mb-10 the
  // line had): closed on a phone, the section ends at the line.
  return (
    <GuideSection className="section-padding bg-white" anchors={anchor ? [anchor] : undefined}>
      <div className="container max-w-5xl mx-auto">
        <GuideHeading className="headline-lg text-[#1A1A18] mb-3">{t('destinationDetail.guide.whenToVisitTitleNamed', destVars(d, i18n.language))}</GuideHeading>
        {d.bestTimeToVisit && (
          <p className="body-lg text-pa-earth max-w-2xl">{d.bestTimeToVisit}</p>
        )}
        <GuideBody className={d.bestTimeToVisit ? 'mt-10' : undefined}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {seasons.map(s => (
              <div key={s.key} className="border-l-2 border-[#8B7355] pl-5 py-1">
                <h3
                  className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-2 tracking-[0.02em]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {s.label}
                </h3>
                <p className="text-[15px] text-[#3A3A35] leading-relaxed" style={{ fontWeight: 400 }}>
                  {s.text}
                </p>
              </div>
            ))}
          </div>
          {d.seasons.bestForFirstTime && (
            <div className="mt-10 max-w-3xl mx-auto bg-[#FAFAF7] border border-[#E8E4DC] rounded-xl p-6">
              <p className="text-[12px] font-medium tracking-[0.14em] uppercase text-pa-gold-aa mb-3">
                {t('destinationDetail.guide.bestForFirstTime')}
              </p>
              <p className="text-[15px] text-[#1A1A18] leading-relaxed" style={{ fontWeight: 400 }}>
                {d.seasons.bestForFirstTime}
              </p>
            </div>
          )}
        </GuideBody>
      </div>
    </GuideSection>
  );
}

/* ── 7. HOW TO GET HERE ───────────────────────────────────────────────── */

const TRANSPORT_META: Array<{ key: 'byAir' | 'byTrain' | 'byCar' | 'fromSpain' | 'gettingAround'; Icon: typeof Plane }> = [
  { key: 'byAir', Icon: Plane },
  { key: 'byTrain', Icon: Train },
  { key: 'byCar', Icon: Car },
  { key: 'fromSpain', Icon: Globe },
  { key: 'gettingAround', Icon: Bike },
];

export function HowToGetHere({ destination: d }: { destination: Destination }) {
  const { t, i18n } = useTranslation();
  if (!d.transport) {
    if (!d.howToGetHere) return null;
    return (
      <section className="py-12 bg-[#FAFAF7]">
        <div className="container max-w-3xl mx-auto">
          <h2 className="headline-lg text-[#1A1A18] mb-6">{t('destinationDetail.guide.getHereTitleNamed', destVars(d, i18n.language))}</h2>
          <p className="body-lg">{d.howToGetHere}</p>
        </div>
      </section>
    );
  }
  const populated = TRANSPORT_META.filter(({ key }) => !!d.transport![key]);
  if (populated.length === 0) return null;

  return (
    <section className="section-padding bg-[#FAFAF7]">
      <div className="container max-w-4xl mx-auto">
        <h2 className="headline-lg text-[#1A1A18] mb-8">{t('destinationDetail.guide.getHereTitleNamed', destVars(d, i18n.language))}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {populated.map(({ key, Icon }) => (
            <div
              key={key}
              className="flex items-start gap-4 p-5 bg-white border border-[#E8E4DC] rounded-xl"
            >
              <Icon className="w-5 h-5 text-pa-gold-aa mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-[15px] font-medium text-[#1A1A18] mb-1.5">{t('destinationDetail.guide.' + key)}</p>
                <p
                  className="text-[15px] text-pa-earth leading-relaxed"
                  style={{ fontWeight: 400 }}
                >
                  {d.transport![key]}
                </p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-8 text-[15px] text-pa-earth text-center" style={{ fontWeight: 400 }}>
          {t('destinationDetail.guide.transferNote')}
        </p>
      </div>
    </section>
  );
}

/* ── 8. EAT, DRINK, EXPERIENCE ────────────────────────────────────────── */

interface EatDrinkExperienceProps {
  destination: Destination;
  /** Optional dynamic adventures pulled from products.json. */
  adventures?: Product[];
  onAddToItinerary?: (product: Product) => void;
  /** The id of the element around this section that the chapter row links
   *  to. A link to it opens the section on a phone (GuideSection). */
  anchor?: string;
}

export function EatDrinkExperience({
  destination: d,
  adventures = [],
  onAddToItinerary,
  anchor,
}: EatDrinkExperienceProps) {
  const { t } = useTranslation();
  const hasRestaurants = (d.restaurants?.length ?? 0) > 0;
  const hasSpecialties = (d.specialties?.length ?? 0) > 0;
  const hasExperiences = (d.experiences?.length ?? 0) > 0;
  if (!hasRestaurants && !hasSpecialties && !hasExperiences && adventures.length === 0)
    return null;
  // The gap under the intro line belongs to the body (mt-10, as the mb-10 the
  // line had): closed on a phone, the section ends at the line.
  return (
    <GuideSection className="section-padding bg-white" anchors={anchor ? [anchor] : undefined}>
      <div className="container max-w-6xl mx-auto">
        <GuideHeading className="headline-lg text-[#1A1A18] mb-3">{t('destinationDetail.guide.eatDrinkTitle')}</GuideHeading>
        <p
          className="body-lg text-[#3A3A35] max-w-3xl leading-relaxed"
          style={{ fontWeight: 400 }}
        >
          {d.eatDrinkIntro ?? t('destinationDetail.guide.eatDrinkIntroFallback')}
        </p>
        <GuideBody className="mt-10">

          {hasRestaurants && (
            <div className="mb-12">
              <h3
                className="text-[22px] leading-snug font-medium text-[#1A1A18] mb-5"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('destinationDetail.guide.whereToEat')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-y-0 md:-mb-4">
                {d.restaurants!.map(r => (
                  <div key={r.name} className="bg-[#FAFAF7] border border-[#E8E4DC] rounded-xl p-5 md:grid md:grid-rows-subgrid md:row-span-3 md:mb-4">
                    {r.category ? (
                      <span className="text-[12px] font-medium tracking-[0.04em] text-pa-stone mb-2 block uppercase">
                        {r.category}
                      </span>
                    ) : <span aria-hidden className="hidden md:block" />}
                    <h4
                      className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-2 text-balance"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {r.name}
                    </h4>
                    <p className="text-[15px] text-pa-earth leading-relaxed" style={{ fontWeight: 400 }}>
                      {r.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasSpecialties && (
            <div className="mb-12">
              <h3
                className="text-[22px] leading-snug font-medium text-[#1A1A18] mb-5"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('destinationDetail.guide.localSpecialties')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-y-0 md:-mb-4">
                {d.specialties!.map(s => (
                  <div key={s.name} className="border-l-2 border-[#8B7355] pl-5 py-2 md:grid md:grid-rows-subgrid md:row-span-3 md:mb-4">
                    {s.category ? (
                      <span className="text-[12px] font-medium tracking-[0.04em] text-pa-stone mb-1.5 block uppercase">
                        {s.category}
                      </span>
                    ) : <span aria-hidden className="hidden md:block" />}
                    <h4
                      className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-1.5 text-balance"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {s.name}
                    </h4>
                    <p className="text-[15px] text-[#3A3A35] leading-relaxed" style={{ fontWeight: 400 }}>
                      {s.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasExperiences && (
            <div>
              <h3
                className="text-[22px] leading-snug font-medium text-[#1A1A18] mb-3"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('destinationDetail.guide.whatToDo')}
              </h3>
              {d.experiencesIntro && (
                <p
                  className="text-[15px] text-[#3A3A35] mb-6 max-w-3xl leading-relaxed"
                  style={{ fontWeight: 400 }}
                >
                  {d.experiencesIntro}
                </p>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-y-0 md:-mb-4">
                {d.experiences!.map(e => (
                  <div key={e.name} className="bg-[#FAFAF7] border border-[#E8E4DC] rounded-xl p-5 md:grid md:grid-rows-subgrid md:row-span-3 md:mb-4">
                    <h4
                      className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-2 text-balance"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {e.name}
                    </h4>
                    <p
                      className="text-[15px] text-pa-earth leading-relaxed mb-3"
                      style={{ fontWeight: 400 }}
                    >
                      {e.description}
                    </p>
                    {(e.duration || e.season) ? (
                      /* A dot list: "· Toute l'année…" no longer starts a line of
                         its own, and the dot sits at the usual 12 px. */
                      <div className="pa-dots gap-y-1 self-start text-[13px] text-pa-gold-aa tracking-[0.02em]">
                        {e.duration && <span className="whitespace-nowrap">{localizeDuration(e.duration, t)}</span>}
                        {e.season && <span>{e.season}</span>}
                      </div>
                    ) : <span aria-hidden className="hidden md:block" />}
                  </div>
                ))}
              </div>
            </div>
          )}

          {adventures.length > 0 && (
            <div className="mt-12">
              <h3
                className="text-[22px] leading-snug font-medium text-[#1A1A18] mb-5"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t('destinationDetail.guide.bookOnline')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {adventures.map(adv => (
                  <div key={adv.id} className="group">
                    <div
                      className="relative overflow-hidden rounded-xl bg-[#E8E4DC] mb-3"
                      style={{ aspectRatio: '3/2' }}
                    >
                      {adv.image ? (
                        <img
                          src={adv.image}
                          alt={`${adv.name} — ${d.name}, Portugal`}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          loading="lazy"
                          width={800}
                          height={600}
                        />
                      ) : (
                        <div className="w-full h-full placeholder-image" />
                      )}
                    </div>
                    <h4
                      className="text-[17px] leading-snug font-medium text-[#1A1A18] mb-1"
                      style={{ fontFamily: 'var(--font-body)' }}
                    >
                      {adv.name}
                    </h4>
                    <p
                      className="text-[15px] text-pa-earth mb-2 leading-relaxed line-clamp-2"
                      style={{ fontWeight: 400 }}
                    >
                      {adv.description}
                    </p>
                    <div className="flex items-center justify-between">
                      {(adv.priceFrom ?? 0) > 0 && (
                        <p className="text-[15px] text-pa-gold-aa">
                          {t('common.from')} {formatEurEditorial(adv.priceFrom ?? 0)}
                        </p>
                      )}
                      {onAddToItinerary && (
                        <button
                          onClick={() => onAddToItinerary(adv)}
                          className="flex items-center gap-1.5 text-[13px] font-medium text-[#1A1A18] hover:text-pa-gold-aa transition-colors"
                          style={{ minHeight: 'auto', minWidth: 'auto' }}
                        >
                          <Plus className="w-3.5 h-3.5" /> {t('destinationDetail.guide.addToItinerary')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </GuideBody>
      </div>
    </GuideSection>
  );
}

/* ── 9. EVENTS WORTH PLANNING AROUND (added in Cowork editorial pass) ── */

export function EventsAndPlanning({ destination: d, compact = false }: { destination: Destination; compact?: boolean }) {
  const { t } = useTranslation();
  if (!d.events || d.events.length === 0) return null;
  return (
    <section className={compact ? 'pb-8' : 'section-padding bg-[#FAFAF7]'}>
      <div className={compact ? '' : 'container max-w-5xl mx-auto'}>
        {!compact && <h2 className="headline-lg text-[#1A1A18] mb-3">{t('destinationDetail.guide.eventsTitle')}</h2>}
        <p className="text-sm text-pa-charcoal/70 mb-5">{t('destinationGrowth.eventsNote')}</p>
        {d.eventsIntro && (
          <p
            className="body-lg text-[#3A3A35] mb-10 max-w-3xl leading-relaxed"
            style={{ fontWeight: 400 }}
          >
            {d.eventsIntro}
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {d.events.map(ev => (
            <div
              key={ev.name}
              className="flex items-start gap-4 p-5 bg-white border border-[#E8E4DC] rounded-xl"
            >
              <Calendar className="w-5 h-5 text-pa-gold-aa mt-0.5 flex-shrink-0" />
              <div className="flex-1">
                <h3
                  className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-1"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {ev.url ? (
                    <a href={ev.url} target="_blank" rel="noopener noreferrer" className="hover:text-pa-gold-aa">
                      {ev.name}
                    </a>
                  ) : (
                    ev.name
                  )}
                </h3>
                <p className="text-[12px] font-medium tracking-[0.04em] uppercase text-pa-gold-aa mb-2">
                  {ev.dates}
                </p>
                <p className="text-[15px] text-pa-earth leading-relaxed" style={{ fontWeight: 400 }}>
                  {ev.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 10. PRESS & ACCOLADES ────────────────────────────────────────────── */

export function PressAccolades({ destination: d, compact = false }: { destination: Destination; compact?: boolean }) {
  const { t } = useTranslation();
  if (!d.pressQuotes || d.pressQuotes.length === 0) return null;
  return (
    <section className={`${compact ? 'py-8 mb-6 rounded-xl' : 'py-16'} bg-[#1A1A18] text-white`}>
      <div className="container max-w-5xl mx-auto">
        <h2 className="text-[12px] font-medium tracking-[0.14em] uppercase text-white/60 mb-3 text-center">
          {t('destinationDetail.guide.pressTitle')}
        </h2>
        {d.pressIntro && (
          <p
            className="text-[15px] text-white/70 max-w-2xl mx-auto mb-10 text-center leading-relaxed"
            style={{ fontWeight: 400 }}
          >
            {d.pressIntro}
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {d.pressQuotes.map((q, i) => (
            <blockquote key={`${q.source}-${i}`} className="text-center">
              <p
                className="text-white/90 italic mb-3 leading-relaxed"
                style={{ fontFamily: 'var(--font-display)', fontSize: '17px' }}
              >
                “{q.quote}”
              </p>
              <footer className="text-[12px] tracking-[0.08em] uppercase text-white/50 text-wrap">
                {q.url ? (
                  <a href={q.url} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                    {q.source}
                  </a>
                ) : (
                  q.source
                )}
                {q.year ? `\u00A0· ${q.year}` : ''}
              </footer>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── 11. FAQ SECTION (FAQPage schema is emitted by DestinationPage) ──── */

export function FAQSection({ destination: d }: { destination: Destination }) {
  const { t } = useTranslation();
  if (!d.faqs || d.faqs.length === 0) return null;
  // The gap under the heading belongs to the body (mt-8, as the mb-8 the
  // heading had): closed on a phone, the section ends at the heading.
  return (
    <GuideSection className="section-padding bg-white">
      <div className="container max-w-3xl mx-auto">
        <GuideHeading className="headline-lg text-[#1A1A18]">{t('destinationDetail.guide.faqsTitle')}</GuideHeading>
        <GuideBody className="mt-8">
          <dl className="space-y-6">
            {d.faqs.map((f, i) => (
              <div key={i} className="border-b border-[#E8E4DC] pb-6 last:border-b-0">
                <dt
                  className="text-[19px] leading-snug font-medium text-[#1A1A18] mb-3 text-balance"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {f.question}
                </dt>
                <dd className="text-[15px] text-[#3A3A35] leading-relaxed" style={{ fontWeight: 400 }}>
                  {f.answer}
                </dd>
              </div>
            ))}
          </dl>
        </GuideBody>
      </div>
    </GuideSection>
  );
}

/* ── 12. RELATED DESTINATIONS + BOOKING CTA ──────────────── */

interface RelatedDestinationsAndOwnersCTAProps {
  destination: Destination;
  related: Destination[];
}

export function RelatedDestinationsAndOwnersCTA({
  destination: d,
  related,
}: RelatedDestinationsAndOwnersCTAProps) {
  const { t } = useTranslation();
  const search = useSearch();
  return (
    <>
      {related.length > 0 && (
        <section className="section-padding bg-[#FAFAF7]">
          <div className="container max-w-5xl mx-auto">
            <h2 className="headline-lg text-[#1A1A18] mb-8">{t('destinationDetail.guide.relatedTitle')}</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {related.slice(0, 3).map(r => (
                <Link
                  key={r.slug}
                  href={withEditorialTrip(`/destinations/${r.slug}`, search)}
                  className="group block relative overflow-hidden rounded-xl"
                  style={{ aspectRatio: '4/3' }}
                >
                  {(r.regionImage || r.coverImage) ? (
                    <img
                      src={cdnResize(r.regionImage || r.coverImage, 768)}
                      srcSet={cdnSrcSet(r.regionImage || r.coverImage, [400, 640, 768])}
                      sizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 90vw"
                      alt={r.name}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                      loading="lazy"
                    />
                  ) : (
                    <div className="absolute inset-0 placeholder-image" />
                  )}
                  {/* The text stays at the foot of the photo, over its shade. Three
                      lines on a phone (one card per row: the whole sentence), two
                      where three cards share a row, so their titles differ by one
                      line at most, as on the live site, at its 12 px from 768 px
                      (at 13 px two lines cut sentences the live site shows whole).
                      Reserving three lines lifted the titles into the bright part
                      of the photos. */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-5">
                    <h3 className="text-white text-[18px] font-medium" style={{ fontFamily: 'var(--font-display)' }}>
                      {r.name}
                    </h3>
                    {r.tagline && (
                      <p className="text-[13px] md:text-[12px] text-white/70 line-clamp-3 md:line-clamp-2" style={{ fontWeight: 400 }}>
                        {r.tagline}
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <BookingCTA href={withEditorialTrip(destinationHomesHref(d), search)} />
      <RealEstateLocalCTA slug={d.slug} />
    </>
  );
}

export { buildDestinationGraph } from '@shared/destinationSchema';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { editorialTripContext, withEditorialTrip } from '@shared/editorialTripContext';
import { ArrowRight } from 'lucide-react';
import { SEASONAL_COLLECTIONS, type SeasonalSlug } from '@shared/seasonalCollections';
import { trpc } from '@/lib/trpc';
import type { Property } from '@/lib/types';
import { isChildUnit } from '@/config/propertyGroups';
import { usePageMeta } from '@/hooks/usePageMeta';
import { useFromPrices } from '@/hooks/useFromPrices';
import { usePartnerPrices } from '@/hooks/usePartnerPrices';
import { propertyCatalogId, pushDL, pushEcommerce } from '@/lib/datalayer';
import { IMAGES, cdnResize, cdnSrcSet } from '@/lib/images';
import { addSearchDays } from '@/lib/homeSearch';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import HeroSearch from '@/components/marketing/HeroSearch';
import DestinationOptions, { useDestinationOptions } from '@/components/marketing/DestinationOptions';
import PropertyCard from '@/components/property/PropertyCard';
import GuestFeedback from '@/components/property/GuestFeedback';
import EditorialHero from '@/components/marketing/EditorialHero';
import SeasonalExperiences from '@/components/marketing/SeasonalExperiences';
import SeasonalDestinations, { SeasonalDestinationNav } from '@/components/marketing/SeasonalDestinations';
import FaqItem from '@/components/ui/FaqItem';

export default function SeasonalCollection({ slug }: { slug: SeasonalSlug }) {
  const copy = SEASONAL_COLLECTIONS[slug];
  const listId = 'seasonal_' + slug;
  // English-only first review; no search engine exposure until copy and
  // localization are signed off.
  usePageMeta({ title: copy.title, description: copy.description, url: '/collections/' + slug, image: copy.hero, noindex: true });
  const catalogue = trpc.properties.catalogForSite.useQuery(undefined, { staleTime: 5 * 60_000 });
  const properties = catalogue.data as Property[] | undefined;
  const homes = useMemo(() => {
    const indexed = new Map((properties ?? []).filter(p =>
      p.isActive !== false && !p.isPortfolio && !isChildUnit(p.guestyId) && p.images?.length
    ).map(p => [p.slug, p]));
    return copy.featured.flatMap(id => indexed.get(id) ? [indexed.get(id)!] : []);
  }, [properties, copy]);
  const ids = useMemo(() => homes.flatMap(h => h.guestyId ? [h.guestyId] : []), [homes]);
  const { data: prices } = useFromPrices(ids);
  const partner = usePartnerPrices(homes);
  const { model } = useDestinationOptions(properties);
  const search = useSearch();
  const initialTrip = editorialTripContext(search);
  const [destination, setDestination] = useState('');
  const [checkin, setCheckin] = useState(initialTrip.checkin ?? '');
  const [checkout, setCheckout] = useState(initialTrip.checkout ?? '');
  const [guests, setGuests] = useState(initialTrip.guests && initialTrip.guests <= 30 ? initialTrip.guests : 2);
  const [guestsChosen, setGuestsChosen] = useState(Boolean(initialTrip.guests && initialTrip.guests <= 30));
  const onCheckin = (next: string) => {
    setCheckin(next);
    if (next && checkout && checkout <= next) setCheckout(addSearchDays(next, 1));
  };
  const tracked = useRef('');
  useEffect(() => {
    if (!homes.length || tracked.current === listId) return;
    tracked.current = listId;
    pushEcommerce({ event: 'view_item_list', ecommerce: {
      item_list_id: listId, item_list_name: copy.title,
      items: homes.map((p, index) => ({
        item_id: 'PROP-' + propertyCatalogId(p), item_name: p.name,
        item_category: 'villa', item_category2: p.locality || p.destination,
        quantity: 1, index: index + 1
      }))
    }});
  }, [homes, copy.title, listId]);
  const [videoRequested, setVideoRequested] = useState(false);
  const styleTrip = new URLSearchParams();
  if (checkin) styleTrip.set('checkin', checkin);
  if (checkout) styleTrip.set('checkout', checkout);
  if (guestsChosen) styleTrip.set('guests', String(guests));

  return (
    <div className="min-h-screen bg-pa-cream">
      <Header />
      <main>
        <EditorialHero image={copy.hero} mobileImage={copy.mobileHero} alt={copy.heroAlt}
          eyebrow={copy.title} title={copy.headline} description={copy.lead}>
          <a className="btn-white" href="#seasonal-search">{copy.cta}</a>
          <a className="btn-ghost-light" href="#seasonal-homes">Explore the collection</a>
        </EditorialHero>

        <section id="seasonal-search" className="container pt-8 pb-10 scroll-mt-24">
          <h2 className="headline-md text-pa-dark text-center mb-5">Find your holiday home</h2>
          {slug === 'easter-escapes' && <p className="body-sm text-pa-earth text-center mb-4">Easter Sunday · 28 March 2027</p>}
          <HeroSearch options={<DestinationOptions model={model} />} destination={destination} checkin={checkin} checkout={checkout}
            guests={guests} guestsChosen={guestsChosen} onDestination={setDestination} onCheckin={onCheckin}
            onCheckout={setCheckout} onGuests={n => {setGuests(n); setGuestsChosen(true);}} searchSource={listId} />
          <p className="caption text-pa-stone text-center mt-4">Choose your dates and guests to check current availability and prices.</p>
        </section>

        <section className="border-y border-pa-sand bg-white py-5">
          <div className="container flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
            <p className="body-sm text-pa-dark">The privacy of a home. The service of a hotel.</p>
            <div className="flex items-center gap-3"><span className="caption">Featured in</span><img src={IMAGES.pressForbes} alt="Forbes" className="h-6 w-auto" /></div>
          </div>
        </section>

        <SeasonalDestinationNav slug={slug} />

        <section className="container section-padding grid md:grid-cols-2 items-center gap-10 lg:gap-16">
          <div>
            <h2 className="headline-lg text-pa-dark mb-5">{copy.storyHeading}</h2>
            <p className="body-lg text-pa-earth max-w-xl">{copy.story}</p>
            <a className="btn-ghost mt-7" href="#seasonal-homes">Explore our homes</a>
          </div>
          <img src={copy.storyImage} alt={copy.storyAlt} loading="lazy" className="w-full aspect-[4/3] rounded-xl object-cover" width={960} height={720} />
        </section>

        <section id="seasonal-styles" className="container pb-16 md:pb-24 scroll-mt-24" aria-labelledby="seasonal-styles-heading">
          <div className="mb-7 md:mb-10">
            <h2 id="seasonal-styles-heading" className="headline-lg text-pa-dark mb-3">{copy.styleHeading}</h2>
            <p className="body-md text-pa-earth">Choose how you would like to spend your time and explore the homes that fit.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:gap-6">
            {copy.styles.map(style => (
              <Link key={style.id} href={withEditorialTrip(style.href, styleTrip.toString())}
                className="group min-w-0 flex flex-col rounded-xl overflow-hidden border border-pa-sand bg-white hover:border-pa-gold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pa-gold"
                onClick={() => pushDL({ event: 'select_content', content_type: 'seasonal_travel_style', item_id: style.id, seasonal_collection: slug })}>
                <span className="block overflow-hidden aspect-[4/3] lg:aspect-[16/10]">
                  <img src={cdnResize(style.image, 900)} srcSet={cdnSrcSet(style.image, [360, 540, 720, 1080]) || undefined}
                    sizes="(max-width: 767px) 48vw, 46vw" alt={style.alt} width={1080} height={720} loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.025]" />
                </span>
                <span className="flex flex-1 items-center justify-between gap-2 p-3 md:p-5">
                  <span className="font-display font-normal text-xl md:text-2xl leading-tight text-pa-dark">{style.label}</span>
                  <ArrowRight size={18} aria-hidden="true" className="shrink-0 text-pa-gold-aa" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section id="seasonal-homes" className="bg-white section-padding scroll-mt-24 border-y border-pa-sand">
          <div className="container">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-9">
              <div><h2 className="headline-lg text-pa-dark mb-3">{copy.edit}</h2><p className="body-md text-pa-earth">{copy.editIntro}</p></div>
              <a href="#seasonal-search" className="btn-ghost shrink-0">Check availability <ArrowRight size={16}/></a>
            </div>
            {catalogue.isLoading && <p role="status" className="body-sm">Loading our homes…</p>}
            {catalogue.isError && <p role="alert" className="body-sm">We couldn't load the collection. <Link href="/homes" className="underline">Browse all homes</Link>.</p>}
            {!catalogue.isLoading && !catalogue.isError && !homes.length && <p className="body-sm">No homes in this collection at the moment. <Link href="/homes" className="underline">Browse all homes</Link>.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8" data-listing-results="">
              {homes.map((p, i) => <PropertyCard key={p.id} property={p} listId={listId} listName={copy.title} itemIndex={i}
                checkin={checkin && checkout && checkout > checkin ? checkin : undefined} checkout={checkin && checkout && checkout > checkin ? checkout : undefined} guests={guestsChosen ? guests : undefined}
                hidePrice={!!(checkin && checkout && checkout > checkin)} fromPrice={p.supplierUid ? partner.prices[p.supplierUid] : prices?.[p.guestyId ?? '']} />)}
            </div>
            <div className="flex justify-center mt-9"><Link className="btn-primary" href="/homes">Explore all homes</Link></div>
          </div>
        </section>

        <section id="seasonal-concierge" className="bg-pa-warm section-padding scroll-mt-24">
          <div className="container">
            <div className="grid md:grid-cols-2 items-center gap-10 lg:gap-16">
              <div className="relative">
                {videoRequested ? <video src="/videos/private-chef.mp4" poster="/videos/private-chef-poster.webp" controls autoPlay playsInline className="w-full aspect-[4/3] rounded-xl bg-pa-dark object-cover" aria-label="Portugal Active private chef"/> :
                  <button type="button" className="block w-full text-left relative" onClick={() => setVideoRequested(true)} aria-label="Play Portugal Active private chef video">
                    <img className="w-full aspect-[4/3] object-cover rounded-xl" src="/videos/private-chef-poster.webp" alt="Private chef experience" loading="lazy" width={960} height={720}/>
                    <span className="absolute bottom-5 left-5 btn-white">Play video</span>
                  </button>}
              </div>
              <div>
                <p className="eyebrow text-pa-gold-aa mb-3">Private hospitality</p>
                <h2 className="headline-lg text-pa-dark mb-5">{copy.serviceHeading}</h2>
                <p className="body-lg text-pa-earth mb-7">{copy.serviceIntro}</p>
                <div className="flex flex-wrap gap-3"><Link href="/concierge" className="btn-primary">Explore concierge</Link><Link href="/experiences" className="btn-ghost">Discover experiences</Link></div>
              </div>
            </div>
            <SeasonalExperiences slug={slug} trip={styleTrip.toString()} />
          </div>
        </section>

        <SeasonalDestinations slug={slug} properties={properties} trip={styleTrip.toString()} isLoading={catalogue.isLoading} isError={catalogue.isError} />

        <GuestFeedback />
        <section className="container max-w-4xl section-padding">
          <h2 className="headline-md text-pa-dark mb-6">Planning your {slug === 'summer-villas' ? 'summer' : 'Easter'} escape</h2>
          {copy.questions.map(q => <FaqItem key={q.q} item={q} />)}
        </section>
        <section className="bg-pa-dark section-padding text-center">
          <div className="container">
            <h2 className="headline-lg text-white mb-5">{copy.reserveHeading}</h2>
            <p className="body-lg text-white mb-7">{copy.lead}</p>
            <div className="flex flex-wrap justify-center gap-3"><a href="#seasonal-search" className="btn-white">{copy.cta}</a><Link href="/contact?subject=plan-my-stay" className="btn-ghost-light">Talk to concierge</Link></div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'wouter';
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import type { SeasonalSlug } from '@shared/seasonalCollections';
import { withEditorialTrip, editorialTripContext } from '@shared/editorialTripContext';
import { matchesSearchRegion, type SearchRegion } from '@/lib/destinationSearch';
import { sortProperties } from '@/lib/utils';
import { isChildUnit } from '@/config/propertyGroups';
import type { Property } from '@/lib/types';
import destinations from '@/data/destinations.json';
import { cdnResize, cdnSrcSet } from '@/lib/images';
import { useFromPrices } from '@/hooks/useFromPrices';
import { usePartnerPrices } from '@/hooks/usePartnerPrices';
import { propertyCatalogId, pushDL, pushEcommerce } from '@/lib/datalayer';
import PropertyCard from '@/components/property/PropertyCard';

type RegionCopy = {
  id: SearchRegion;
  name: string;
  heading: string;
  image: string;
  alt: string;
  guide?: string;
  summer: { intro: string; ideas: string[]; picks: string[] };
  easter: { intro: string; ideas: string[]; picks: string[] };
};

// Use the same landscape photography as PA's published destination guides;
// Silver Coast has inventory but no guide yet, so use an authentic listing
// photograph of its Atlantic coastline instead of creating a fictitious guide.
const regionImage = (slug: string) => destinations.find(d => d.slug === slug)?.regionImage ?? '';
export const SEASONAL_REGIONS: RegionCopy[] = [
  {
    id: 'minho', name: 'Viana do Castelo & Minho', heading: 'Things to do in Viana do Castelo and Minho',
    image: regionImage('viana-do-castelo'), alt: 'Historic Viana do Castelo with Santa Luzia hill above the city',
    guide: '/destinations/viana-do-castelo',
    summer: {
      intro: 'Atlantic beach days, hidden river valleys and long evenings in the north of Portugal, where our story began.',
      ideas: ['Explore Praia do Cabedelo and the Atlantic coast', 'Watch the Lima estuary from Santa Luzia', 'Discover Ponte de Lima and the Vinho Verde countryside'],
      picks: ['villa-aura-sauna-gym-5min-beach-city-738c68', 'moledo-front-beach-w-sunset-views-and-pool-eaa850'],
    },
    easter: {
      intro: 'Explore the green north as the days grow longer, from historic squares to peaceful riverside retreats.',
      ideas: ['Discover Viana’s historic centre and Santa Luzia', 'Stroll through Ponte de Lima', 'Explore the trails and villages of Peneda-Gerês'],
      picks: ['luxury-and-nature-retreat-w-pool-jacuzzi-bbq-5cfd96', 'historic-riverfront-watermill-private-beach-access-47452c'],
    },
  },
  {
    id: 'porto', name: 'Porto & surroundings', heading: 'Things to do in Porto',
    image: regionImage('porto'), alt: 'Colourful buildings along Porto’s Ribeira waterfront',
    guide: '/destinations/porto',
    summer: {
      intro: 'Start in the historic city, then retreat to a private home with space to unwind beyond the centre.',
      ideas: ['Wander the Ribeira waterfront', 'Visit the port wine cellars in Vila Nova de Gaia', 'Enjoy the Atlantic promenades of Foz do Douro'],
      picks: ['douro-garden-by-portugal-active-f12b80', 'blue-tile-hideaway-by-portugal-active-24acf6'],
    },
    easter: {
      intro: 'A spring city break with time for art, food and family, paired with the privacy of your own retreat.',
      ideas: ['Discover the tiled São Bento station and old town', 'Visit the Serralves Museum and gardens', 'Taste port wine across the river in Gaia'],
      picks: ['invictus-escape-jacuzzi-charm-in-the-city-24abad', 'canopy-house-by-portgual-active-i-heated-pool-2415e0'],
    },
  },
  {
    id: 'douro', name: 'Douro Valley', heading: 'Things to do in the Douro Valley',
    image: regionImage('douro'), alt: 'Vineyards terraced above a bend in the Douro River',
    guide: '/destinations/douro',
    summer: {
      intro: 'Slow mornings above the river, tasting local wines and returning to a pool overlooking the vines.',
      ideas: ['Book a wine tasting at a local quinta', 'Explore Pinhão and the river by boat', 'Enjoy the valley views from Casal de Loivos'],
      picks: ['douro-8-bedroom-riverbank-villa-private-dock', 'pinhao-6-bedroom-vineyard-villa-spa'],
    },
    easter: {
      intro: 'The vineyards come back to life in spring, with scenic drives and intimate wine country gatherings.',
      ideas: ['Visit the wine estates around Pinhão', 'Discover Lamego’s historic centre', 'Take in the views from São Leonardo de Galafura'],
      picks: ['douro-9-bedroom-farmhouse-indoor-pool', 'douro-7-bedroom-villa-sleeps-18-spa'],
    },
  },
  {
    id: 'silver-coast', name: 'Silver Coast', heading: 'Things to do on the Silver Coast',
    image: 'https://assets.guesty.com/image/upload/v1781621464/production/6957de4388cba42d9e7a905e/eqbadt1s9hkoaueev36m.jpg',
    alt: 'Atlantic coastline near Sunset Cliffs in Pataias',
    summer: {
      intro: 'Escape to the quieter Atlantic coastline around Pataias, with wild beaches and traditional fishing towns.',
      ideas: ['Discover Nazaré’s waterfront and Sítio viewpoint', 'Spend time at the coast around Pataias', 'Explore the historic town of Alcobaça'],
      picks: ['sunset-cliffs-with-ocean-view-by-portugal-active-27708c'],
    },
    easter: {
      intro: 'A coastal retreat for breezy walks, seafood lunches and day trips into Portugal’s historic heartland.',
      ideas: ['Visit Nazaré and its historic fishing district', 'Discover the Monastery of Alcobaça', 'Take a walk along the Atlantic coastline'],
      picks: ['sunset-cliffs-with-ocean-view-by-portugal-active-27708c'],
    },
  },
  {
    id: 'lisbon', name: 'Lisbon & Cascais', heading: 'Things to do in Lisbon, Cascais and Sintra',
    image: regionImage('lisbon'), alt: 'Traditional yellow tram in Lisbon’s historic streets',
    guide: '/destinations/lisbon',
    summer: {
      intro: 'Combine the energy of the capital with the long Atlantic days of Cascais and the Sintra coast.',
      ideas: ['Explore Lisbon’s Alfama and Belém neighbourhoods', 'Spend a day on the Cascais coast', 'Discover the sea views at Cabo da Roca'],
      picks: ['cascais-guincho-6-bedroom-villa-ocean-view', 'sintra-8-bedroom-villa-tennis-ocean-view'],
    },
    easter: {
      intro: 'Spring is an invitation to explore the capital at a gentler pace, from historic streets to Sintra’s gardens.',
      ideas: ['Wander Alfama and the riverside in Belém', 'Explore the palaces and gardens of Sintra', 'Take a seaside walk in Cascais'],
      picks: ['lisbon-3-bedroom-villa-heated-pool-garden', 'sintra-5-bedroom-villa-heated-pool-sauna'],
    },
  },
  {
    id: 'alentejo', name: 'Alentejo & Comporta', heading: 'Things to do in Alentejo and Comporta',
    image: regionImage('alentejo'), alt: 'Open Alentejo countryside with golden fields and cork oaks',
    guide: '/destinations/alentejo',
    summer: {
      intro: 'Barefoot luxury between Atlantic dunes, pine forests and the wide-open landscapes of the Alentejo.',
      ideas: ['Spend a beach day in Comporta or Carvalhal', 'Discover the landscapes around the Sado estuary', 'Explore local wines and Alentejo cuisine'],
      picks: ['comporta-5-bedroom-beach-house-brejos', 'comporta-3-bedroom-cabana-beach-club'],
    },
    easter: {
      intro: 'Quiet country roads, spring greenery and long lunches make the Alentejo ideal for time together.',
      ideas: ['Explore the countryside and cork oak landscapes', 'Visit the historic centre of Évora', 'Walk the beaches and dunes around Comporta'],
      picks: ['alentejo-rural-farmhouse-with-pool-and-total-privacy-9a3c37', 'comporta-5-bedroom-villa-heated-pool-pines'],
    },
  },
  {
    id: 'algarve', name: 'Algarve', heading: 'Things to do in the Algarve',
    image: regionImage('algarve'), alt: 'Golden sea cliffs and rock formations on the Algarve coast',
    guide: '/destinations/algarve',
    summer: {
      intro: 'Discover the Algarve through private villas, golden cliffs and days spent between the coast and the sea.',
      ideas: ['Explore Lagos and Ponta da Piedade', 'Discover Praia da Marinha and the surrounding coast', 'Visit the lagoons and island landscapes of Ria Formosa'],
      picks: ['porches-8-bedroom-oceanfront-villa', 'tavira-4-bedroom-villa-heated-pool-sea-view'],
    },
    easter: {
      intro: 'A spring escape to coastal walks, historic towns and sunny afternoons in your own private villa.',
      ideas: ['Walk the Seven Hanging Valleys trail when conditions allow', 'Explore the old town of Tavira', 'Discover the historic castle town of Silves'],
      picks: ['quinta-do-lago-8-bedroom-golf-villa-indoor-pool', 'tavira-4-bedroom-villa-heated-pool-sea-view'],
    },
  },
];

const anchor = (id: SearchRegion) => 'seasonal-destination-' + id;

export function seasonalRegionMatches(p: Pick<Property, 'destination'>, id: SearchRegion) {
  // The general Porto search includes the Douro subregion. Here the editorial
  // groups must not duplicate it: Douro has its own dedicated block.
  return matchesSearchRegion(p.destination, id) && !(id === 'porto' && matchesSearchRegion(p.destination, 'douro'));
}

export function seasonalRegionHomes(properties: Property[], region: RegionCopy, slug: SeasonalSlug) {
  const valid = properties.filter(p => p.isActive !== false && !p.isPortfolio && !isChildUnit(p.guestyId) &&
    p.images?.length && seasonalRegionMatches(p, region.id));
  const picks = (slug === 'summer-villas' ? region.summer : region.easter).picks;
  const preferred = picks.flatMap(id => valid.find(p => p.slug === id) ?? []);
  const rest = sortProperties(valid.filter(p => !picks.includes(p.slug)), 'recommended');
  return [...preferred, ...rest].slice(0, 2);
}

const track = (slug: SeasonalSlug, region: SearchRegion, action: string) =>
  pushDL({ event: 'select_content', content_type: 'seasonal_destination', item_id: region, seasonal_collection: slug, action });

export function SeasonalDestinationNav({ slug }: { slug: SeasonalSlug }) {
  return (
    <section id="seasonal-destinations" className="container pt-10 md:pt-14 pb-2 scroll-mt-24" aria-labelledby="seasonal-destinations-heading">
      <h2 id="seasonal-destinations-heading" className="headline-lg text-pa-dark mb-3">Discover Portugal, region by region.</h2>
      <p className="body-md text-pa-earth mb-6">Find the places you want to explore, the things to do and the homes to make your own.</p>
      <nav aria-label="Explore Portuguese destinations" className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory -mx-1 px-1 py-2 xl:grid xl:grid-cols-7 xl:overflow-visible">
        {SEASONAL_REGIONS.map(region => (
          <a key={region.id} href={'#'+anchor(region.id)} onClick={() => track(slug, region.id, 'jump')}
            className="group flex flex-col shrink-0 basis-[45%] sm:basis-[29%] lg:basis-[19%] min-w-0 snap-start rounded-xl overflow-hidden border border-pa-sand bg-white hover:border-pa-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pa-gold">
            <span className="block overflow-hidden aspect-[4/3] bg-pa-sand">
              <img src={cdnResize(region.image, 640)} srcSet={cdnSrcSet(region.image, [360, 540, 720]) || undefined}
                sizes="(min-width: 1280px) 14vw, (min-width: 1024px) 19vw, (min-width: 640px) 29vw, 45vw"
                alt={region.alt} loading="lazy" decoding="async" width={640} height={480}
                className="w-full h-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.035]" />
            </span>
            <span className="flex flex-1 items-center justify-between gap-2 p-3">
              <span className="font-display text-xl leading-tight text-pa-dark">{region.name}</span>
              <ArrowDown size={16} aria-hidden="true" className="shrink-0 text-pa-gold-aa" />
            </span>
          </a>
        ))}
      </nav>
      <a href="/destinations/photography.html" className="caption text-pa-stone underline underline-offset-2">Destination photography credits</a>
    </section>
  );
}

export default function SeasonalDestinations({ slug, properties, trip, isLoading, isError }: {
  slug: SeasonalSlug; properties?: Property[]; trip: string; isLoading: boolean; isError: boolean;
}) {
  const groups = useMemo(() => SEASONAL_REGIONS.map(region => ({
    region, copy: slug === 'summer-villas' ? region.summer : region.easter,
    homes: seasonalRegionHomes(properties ?? [], region, slug),
  })), [properties, slug]);
  const all = useMemo(() => groups.flatMap(g => g.homes), [groups]);
  const ids = useMemo(() => all.flatMap(p => p.guestyId ? [p.guestyId] : []), [all]);
  const { data: prices } = useFromPrices(ids);
  const partner = usePartnerPrices(all);
  const selected = editorialTripContext(trip);
  const root = useRef<HTMLElement>(null);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    if (!root.current || typeof IntersectionObserver === 'undefined') return;
    const elements = root.current.querySelectorAll<HTMLElement>('[data-regional-home-list]');
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const id = (entry.target as HTMLElement).dataset.regionalHomeList;
        const group = groups.find(g => g.region.id === id);
        const listId = 'seasonal_' + slug + '_destination_' + id;
        if (!group?.homes.length || seen.current.has(listId)) continue;
        seen.current.add(listId);
        pushEcommerce({ event: 'view_item_list', ecommerce: {
          item_list_id: listId, item_list_name: group.region.name,
          items: group.homes.map((p, index) => ({
            item_id: 'PROP-' + propertyCatalogId(p), item_name: p.name,
            item_category: 'villa', item_category2: p.locality || p.destination, quantity: 1, index: index + 1,
          })),
        } });
      }
    }, { threshold: 0.1 });
    elements.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [groups, slug]);

  return (
    <section ref={root} id="seasonal-destination-guides" className="section-padding bg-pa-cream scroll-mt-24" aria-labelledby="seasonal-destination-guides-heading">
      <div className="container">
        <h2 id="seasonal-destination-guides-heading" className="headline-lg text-pa-dark mb-3">Where will your {slug === 'summer-villas' ? 'summer' : 'Easter escape'} take you?</h2>
        <p className="body-md text-pa-earth mb-9">Local discoveries, thoughtful stays and a team to help you make the most of each region.</p>
        <div className="divide-y divide-pa-sand">
          {groups.map(({ region, copy, homes }) => (
            <article key={region.id} id={anchor(region.id)} data-seasonal-region={region.id} aria-labelledby={anchor(region.id)+'-heading'}
              className="scroll-mt-24 first:pt-0 py-10 md:py-12 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-7 lg:gap-10">
              <div>
                <h3 id={anchor(region.id)+'-heading'} className="headline-md text-pa-dark mb-3">{region.heading}</h3>
                <p className="body-md text-pa-earth mb-5">{copy.intro}</p>
                <ul className="space-y-3 mb-5">
                  {copy.ideas.map(idea => (
                    <li key={idea} className="flex items-start gap-2 body-sm text-pa-dark">
                      <span className="shrink-0 mt-[7px] w-1.5 h-1.5 rounded-full bg-pa-gold-aa" aria-hidden="true"/>
                      <span>{idea}</span>
                    </li>
                  ))}
                </ul>
                {region.guide && <Link href={withEditorialTrip(region.guide, trip)} onClick={() => track(slug, region.id, 'guide')}
                  className="inline-flex items-center gap-2 body-sm text-pa-gold-aa underline underline-offset-4 min-h-11">Explore the {region.id === 'minho' ? 'Viana do Castelo' : region.name} guide <ArrowRight size={16} aria-hidden="true"/></Link>}
                <a href="#seasonal-destinations" className="inline-flex items-center gap-1 caption text-pa-stone underline underline-offset-4 min-h-11 lg:flex"><ArrowUp size={14} aria-hidden="true"/> Back to destinations</a>
              </div>
              <div className="min-w-0">
                <h4 className="font-display text-2xl text-pa-dark mb-4">Stay in {region.name}</h4>
                {isLoading ? <p className="body-sm" role="status">Loading homes…</p> :
                  isError ? <p className="body-sm">Explore the full catalogue to find your home.</p> :
                    !homes.length ? <p className="body-sm">Ask our team about stays in this region.</p> : null}
                <div data-regional-home-list={region.id} className="flex gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-1 px-1 py-1 md:grid md:grid-cols-2 md:overflow-visible">
                  {homes.map((p,index) => (
                    <div className="shrink-0 min-w-0 snap-start basis-[82%] sm:basis-[48%]" key={p.slug} data-regional-home={p.slug}>
                      <PropertyCard property={p} listId={'seasonal_'+slug+'_destination_'+region.id} listName={region.name} itemIndex={index}
                        checkin={selected.checkin} checkout={selected.checkout} guests={selected.guests} hidePrice={!!selected.checkin}
                        imageSizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 82vw"
                        fromPrice={p.supplierUid ? partner.prices[p.supplierUid] : prices?.[p.guestyId ?? '']}/>
                    </div>
                  ))}
                </div>
                <Link href={withEditorialTrip('/homes?destination='+region.id, trip)} className="btn-ghost mt-5" onClick={() => track(slug, region.id, 'homes')}>
                  {region.id === 'porto' ? 'Browse Porto & Douro homes' : 'Explore all homes in '+region.name} <ArrowRight size={16} aria-hidden="true"/>
                </Link>
              </div>
            </article>
          ))}
        </div>
        <p className="caption text-pa-stone">These are selected homes; choose your dates to check availability. Local outings depend on weather, opening times and your home’s location.</p>
      </div>
    </section>
  );
}

import { ArrowRight } from 'lucide-react';
import { Link } from 'wouter';
import { cdnResize, cdnSrcSet } from '@/lib/images';
import { getDisplayName } from '@/lib/format';
import type { Property } from '@/lib/types';
import { withEditorialTrip } from '@shared/editorialTripContext';
import '../destinations/MinhoVisualGuide.css';
import './CollectionEditorial.css';

type Photo = { slug: string; src: string };
const editorialPhotos: Record<string, { hero: Photo; planning: Photo }> = {
  'villas-with-jacuzzi': {
    hero: { slug: 'beach-farm-pool-and-jacuzzi-with-sea-view-83ef5f', src: 'https://assets.guesty.com/image/upload/v1775836147/production/6957de4388cba42d9e7a905e/uhl1t2lsc8ceixciyeg1.jpg' },
    planning: { slug: 'villa-aura-sauna-gym-5min-beach-city-738c68', src: 'https://assets.guesty.com/image/upload/v1786517298/production/6957de4388cba42d9e7a905e/jbjiosovjtuxi7wqw09p.jpg' },
  },
  'beach-villas': {
    hero: { slug: 'sunset-cliffs-with-ocean-view-by-portugal-active-27708c', src: 'https://assets.guesty.com/image/upload/v1781621464/production/6957de4388cba42d9e7a905e/eqbadt1s9hkoaueev36m.jpg' },
    planning: { slug: 'estoril-8-bedroom-beachfront-villa', src: '/homes/photos/estoril-8-bedroom-beachfront-villa/04.webp' },
  },
  'villas-with-private-pool': {
    hero: { slug: 'porches-5-bedroom-contemporary-villa-sea-view', src: '/homes/photos/porches-5-bedroom-contemporary-villa-sea-view/01.webp' },
    planning: { slug: 'stars-view-by-portugal-active-026fa9', src: 'https://assets.guesty.com/image/upload/listing_images_s3/production/property-photos/37fa8987056cd492c04e218f5de336d16b8597815897dd91/696533abf142270014026fa9/5062e675-496e-4c-92Est' },
  },
  'large-group-villas': {
    hero: { slug: 'luxury-and-nature-retreat-w-pool-jacuzzi-bbq-5cfd96', src: 'https://assets.guesty.com/image/upload/v1794823696/production/6957de4388cba42d9e7a905e/ddvurlqh6xxxsdlqguv5.jpg' },
    planning: { slug: 'carcavelos-house-by-portugal-active-badaef', src: 'https://assets.guesty.com/image/upload/v1781277542/production/6957de4388cba42d9e7a905e/kvmleh28p0dxjt6lcj5a.jpg' },
  },
  'pet-friendly-villas': {
    hero: { slug: 'alentejo-rural-farmhouse-with-pool-and-total-privacy-9a3c37', src: 'https://assets.guesty.com/image/upload/v1774956497/production/6957de4388cba42d9e7a905e/vixfweth8ksrygzxxjeb.jpg' },
    planning: { slug: 'montaria-lodge-by-portugal-active-742da8', src: 'https://assets.guesty.com/image/upload/listing_images_s3/production/property-photos/37fa8987056cd492c04e218f5de336d16b8597815897dd91/6965334abf04fe0013742da8/5a0ceebe-50aa-4a-sNYbm' },
  },
  'sea-view-villas': {
    hero: { slug: 'burgau-5-bedroom-clifftop-villa-sea-view', src: '/homes/photos/burgau-5-bedroom-clifftop-villa-sea-view/02.webp' },
    planning: { slug: 'moledo-front-beach-w-sunset-views-and-pool-eaa850', src: 'https://assets.guesty.com/image/upload/listing_images_s3/production/property-photos/37fa8987056cd492c04e218f5de336d16b8597815897dd91/6970af61638a8a0015eaa850/046eb65d-ffba-43-OtBBM' },
  },
  'villas-with-private-tennis-court': {
    hero: { slug: 'abreu-retreat-palace-luxury-elegance-leisure-e914e2', src: 'https://assets.guesty.com/image/upload/v1786010157/production/6957de4388cba42d9e7a905e/xtabl4eyucasb3wmiuxm.jpg' },
    planning: { slug: 'comporta-5-bedroom-villa-tennis-court', src: '/homes/photos/comporta-5-bedroom-villa-tennis-court/02.webp' },
  },
  'villas-with-private-gym-and-pool': {
    hero: { slug: 'villa-aura-sauna-gym-5min-beach-city-738c68', src: 'https://assets.guesty.com/image/upload/v1786517309/production/6957de4388cba42d9e7a905e/imeuarsy6wylz6wqib8r.jpg' },
    planning: { slug: 'villa-aura-sauna-gym-5min-beach-city-738c68', src: 'https://assets.guesty.com/image/upload/v1786517376/production/6957de4388cba42d9e7a905e/kmvxi46htoljecgn0kcy.jpg' },
  },
  'six-bedroom-villas': {
    hero: { slug: 'douro-6-bedroom-riverfront-villa-vineyard', src: '/homes/photos/douro-6-bedroom-riverfront-villa-vineyard/01.webp' },
    planning: { slug: 'comporta-possanco-6-bedroom-villa', src: '/homes/photos/comporta-possanco-6-bedroom-villa/01.webp' },
  },
  'eight-bedroom-estates': {
    hero: { slug: 'quinta-do-lago-8-bedroom-golf-villa-indoor-pool', src: '/homes/photos/quinta-do-lago-8-bedroom-golf-villa-indoor-pool/00.webp' },
    planning: { slug: 'fountain-retreat-i-pool-sports-escape-743e2d', src: 'https://assets.guesty.com/image/upload/v1794849300/production/6957de4388cba42d9e7a905e/hvuoiki0naxq7mgspam9.jpg' },
  },
};

function resolvePhoto(slug: string, key: 'hero' | 'planning', homes: Property[]) {
  const preferred = editorialPhotos[slug]?.[key];
  const home = homes.find(p => p.slug === preferred?.slug);
  if (home && preferred) return { src: preferred.src, home };
  // Do not continue advertising a property removed from a collection.
  if (key === 'hero') {
    const fallback = homes.find(p => p.images?.[0]);
    if (fallback) return { src: fallback.images[0], home: fallback };
  }
  return null;
}

export function collectionIntroParts(intro: string) {
  const parts = intro.match(/^(.+?[.!?])\s+([\s\S]+)$/);
  return parts ? { lead: parts[1], rest: parts[2] } : { lead: intro, rest: '' };
}

export function CollectionEditorialHero({ slug, homes, title, lead, kicker, browseLabel, homesLabel, contactLabel, contactHref, search }: {
  slug: string; homes: Property[]; title: string; lead: string; kicker: string;
  browseLabel: string; homesLabel: string; contactLabel: string; contactHref: string; search: string;
}) {
  const photo = resolvePhoto(slug, 'hero', homes);
  return (
    <section className="minho-hero collection-hero" aria-labelledby="collection-title">
      {photo && <img src={cdnResize(photo.src, 1600)} srcSet={cdnSrcSet(photo.src, [480, 800, 1200, 1600])}
        sizes="100vw" alt={getDisplayName(photo.home)} width={1600} height={1067}
        loading="eager" fetchPriority="high" decoding="async" />}
      <div className="minho-hero-shade" />
      <div className="container minho-hero-content">
        <Link className="minho-back" href={withEditorialTrip('/homes', search)}>← {browseLabel}</Link>
        <div className="minho-hero-copy">
          <p className="minho-kicker">Portugal Active · {kicker}</p>
          <h1 id="collection-title">{title}</h1>
          <p className="minho-hero-intro">{lead}</p>
          <div className="collection-hero-actions">
            <a className="collection-hero-primary" href="#collection-homes">{homesLabel}<ArrowRight size={17} aria-hidden="true" /></a>
            <Link href={contactHref} className="minho-hero-link" style={{ textTransform: 'none' }}>{contactLabel}<ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          {photo && <Link className="collection-hero-credit" href={withEditorialTrip('/homes/' + photo.home.slug, search)}>{getDisplayName(photo.home)} ↗</Link>}
        </div>
      </div>
    </section>
  );
}

export function CollectionEditorialPlanning({ slug, homes, title, intro, help, contactLabel, contactHref, search }: {
  slug: string; homes: Property[]; title: string; intro: string; help: string;
  contactLabel: string; contactHref: string; search: string;
}) {
  const photo = resolvePhoto(slug, 'planning', homes);
  return (
    <section id="collection-planning" className="collection-planning" aria-labelledby="collection-planning-title">
      <div className={`container collection-planning-grid ${photo ? '' : 'collection-planning-no-photo'}`}>
        <div>
          <h2 id="collection-planning-title">{title}</h2>
          {intro && <p>{intro}</p>}
          <p>{help}</p>
          <Link href={contactHref} className="minho-text-link">{contactLabel}<ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        {photo && <figure>
          <img src={cdnResize(photo.src, 1000)} srcSet={cdnSrcSet(photo.src, [480, 800, 1200])} sizes="(min-width: 768px) 50vw, 100vw"
            alt={getDisplayName(photo.home)} width={1200} height={800} loading="lazy" decoding="async" />
          <figcaption><Link href={withEditorialTrip('/homes/' + photo.home.slug, search)}>{getDisplayName(photo.home)} ↗</Link></figcaption>
        </figure>}
      </div>
    </section>
  );
}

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
            <Link href={contactHref} className="minho-hero-link">{contactLabel}<ArrowRight size={17} aria-hidden="true" /></Link>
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

import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { serviceRouteSlug } from '@shared/serviceRoutes';
import { withEditorialTrip } from '@shared/editorialTripContext';
import type { SeasonalSlug } from '@shared/seasonalCollections';
import products from '@/data/products.json';
import { cdnResize, cdnSrcSet } from '@/lib/images';
import { pushDL } from '@/lib/datalayer';

type Filter = 'all' | 'service' | 'adventure';
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'service', label: 'Concierge services' },
  { id: 'adventure', label: 'Private & guided experiences' },
];

// Seasonally ordered editorial entry points; the published catalogue remains
// authoritative for names, descriptions, active status and detail routes.
const priorities: Record<SeasonalSlug, string[]> = {
  'summer-villas': ['private-chef', 'yacht', 'private-yoga', 'in-villa-spa', 'horseback-riding', 'surf-lessons', 'airport-shuttle', 'grocery-delivery'],
  'easter-escapes': ['private-chef', 'private-yoga', 'horseback-riding', 'in-villa-spa', 'ebike-tours', 'grocery-delivery', 'babysitter', 'daily-housekeeping'],
};

const imagery: Record<string, { image: string; alt: string }> = {
  'private-chef': { image: '/experiences/private-chef-dinner.webp', alt: 'Private dining with a Portugal Active chef' },
  'in-villa-spa': { image: '/experiences/exp-wellness.webp', alt: 'A tranquil wellness setting by the pool' },
  // The catalogue's personal training cover is a canyoning image. Use an
  // actual gym at Villa Aura instead; the card does not promise a gym in every home.
  'personal-training': { image: 'https://assets.guesty.com/image/upload/v1786517376/production/6957de4388cba42d9e7a905e/kmvxi46htoljecgn0kcy.jpg', alt: 'Private fitness studio at Villa Aura' },
  'grocery-delivery': { image: '/experiences/housekeeping-table.webp', alt: 'Portugal Active team preparing a dining table' },
  'babysitter': { image: 'https://assets.guesty.com/image/upload/v1786517287/production/6957de4388cba42d9e7a905e/p5lf6vo6scvmivzcj9og.jpg', alt: 'Family living and games area at Villa Aura' },
};

export function seasonalExperienceCards(slug: SeasonalSlug) {
  const preferred = priorities[slug];
  const rank = (id: string) => {
    const index = preferred.indexOf(id);
    return index === -1 ? preferred.length : index;
  };
  return products
    .filter(p => p.isActive && (p.type === 'service' || p.type === 'adventure') && p.image)
    .sort((a, b) => rank(a.slug) - rank(b.slug) || a.sortOrder - b.sortOrder)
    .map(p => ({
      ...p,
      ...(imagery[p.slug] ?? { alt: p.name }),
      href: p.type === 'service' ? '/services/' + serviceRouteSlug(p.slug) : '/experiences/' + p.slug,
    }));
}

export default function SeasonalExperiences({ slug, trip }: { slug: SeasonalSlug; trip: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const track = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const cards = seasonalExperienceCards(slug).filter(p => filter === 'all' || p.type === filter);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    el.scrollLeft = 0;
    const measure = () => setEdge({
      start: el.scrollLeft <= 4,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
    });
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [filter, slug]);

  const move = (direction: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>('[data-seasonal-experience]');
    const step = card ? card.offsetWidth + 16 : el.clientWidth;
    const count = Math.max(1, Math.floor(el.clientWidth / step));
    el.scrollBy({
      left: direction * count * step,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  const arrow = (direction: 1 | -1, disabled: boolean) => (
    <button type="button" disabled={disabled} onClick={() => move(direction)}
      aria-controls="seasonal-experience-track" aria-label={direction === -1 ? 'Previous experiences' : 'Next experiences'}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-pa-sand bg-white text-pa-dark hover:border-pa-gold hover:text-pa-gold-aa disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pa-gold">
      {direction === -1 ? <ArrowLeft size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
    </button>
  );

  return (
    <div className="mt-12 md:mt-16 border-t border-pa-sand pt-9 md:pt-12" aria-labelledby="seasonal-experiences-heading">
      <h3 id="seasonal-experiences-heading" className="headline-md text-pa-dark mb-3">Make every day your own.</h3>
      <p className="body-md text-pa-earth max-w-2xl">From the comfort of your villa to the places only locals know, discover what our team can arrange for you.</p>
      <div className="flex flex-wrap items-end justify-between gap-4 mt-6 mb-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter experiences">
          {filters.map(f => (
            <button type="button" key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
              className={'pa-action px-4 border body-sm transition-colors ' + (filter === f.id ? 'bg-pa-dark border-pa-dark text-white' : 'bg-white border-pa-sand text-pa-dark hover:border-pa-gold')}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {arrow(-1, edge.start)}
          {arrow(1, edge.end)}
        </div>
      </div>
      <div id="seasonal-experience-track" ref={track} role="region" aria-label="Services and experiences" tabIndex={0}
        className="flex gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-1 px-1 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pa-gold">
        {cards.map(p => (
          <Link key={p.slug} href={withEditorialTrip(p.href, trip)} data-seasonal-experience={p.slug}
            onClick={() => pushDL({ event: 'select_content', content_type: 'seasonal_experience', item_id: p.slug, experience_type: p.type, seasonal_collection: slug })}
            className="catalog-card group shrink-0 snap-start basis-[82%] sm:basis-[45%] lg:basis-[31%] min-w-0">
            <div className="aspect-[4/3] overflow-hidden bg-pa-sand">
              <img src={cdnResize(p.image, 640)} srcSet={cdnSrcSet(p.image, [400, 640, 800]) || undefined}
                sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 82vw" alt={p.alt}
                width={800} height={600} loading="lazy" decoding="async"
                className="w-full h-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
            </div>
            <div className="catalog-card-content">
              <span className="caption text-pa-gold-aa mb-2">{p.type === 'service' ? 'Concierge service' : 'Experience'}</span>
              <h4 className="font-display text-2xl leading-tight text-pa-dark">{p.name}</h4>
              <p className="body-sm mt-2 flex-1 text-pa-earth">{p.tagline}</p>
              <span className="catalog-card-footer"><span className="catalog-card-link">Discover more <ArrowRight size={16} aria-hidden="true" className="shrink-0" /></span></span>
            </div>
          </Link>
        ))}
      </div>
      <p className="caption text-pa-stone mt-5">Services and activities may incur additional charges and are subject to availability, location and weather where relevant.</p>
      <div className="flex flex-wrap items-center gap-3 mt-6">
        <Link href={withEditorialTrip('/contact?subject=plan-my-stay', trip)} className="btn-primary">Plan my stay <ArrowRight size={16} /></Link>
        <a href="#seasonal-search" className="btn-ghost">Find your holiday home</a>
      </div>
    </div>
  );
}

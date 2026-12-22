import collectionDefinitions from '@/data/collections.json';
import { COLLECTION_SEARCH_SLUGS } from '@shared/collectionSearchSlugs';
import { Link, useSearch } from 'wouter';
import { withEditorialTrip } from '@shared/editorialTripContext';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Waves, Users, PawPrint, Sun } from 'lucide-react';

const collections = [
  { slug: 'villas-with-private-pool', key: 'pool', Icon: Waves },
  { slug: 'large-group-villas', key: 'groups', Icon: Users },
  { slug: 'pet-friendly-villas', key: 'pets', Icon: PawPrint },
  { slug: 'sea-view-villas', key: 'sea', Icon: Sun },
] as const;

export default function StayCollections({ extended = false }: { extended?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const search = useSearch();
  return (
    <section className="bg-pa-warm border-y border-pa-sand py-10 md:py-14">
      <div className="container">
        <p className="eyebrow text-pa-gold-aa mb-3">{t('collections.eyebrow')}</p>
        <h2 className="headline-md text-pa-dark mb-6">{t('conversion.chooseStay')}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {collections.map(({ slug, key, Icon }) => (
            /* On a phone the tiles are 169 px wide: with 20 px of padding a
               15 px label such as "Traga o seu cão" or "Häuser mit Pool" broke
               in two beside a one-line neighbour. 16 px of padding and a 6 px
               gap to the arrow give the label the 8 px it lacked; the arrow
               stays on the first line when a label does need two. Between
               1024 and 1279 px the four tiles are 231 px wide and the same
               happened in French, Dutch, Swedish and Finnish: phone spacing
               and a 14 px label there. */
            <Link key={slug} href={withEditorialTrip(`/collections/${slug}`, search)} className="group flex flex-col gap-6 rounded-xl border border-pa-sand bg-white p-4 sm:p-5 lg:p-4 xl:p-5 hover:border-pa-gold transition-colors">
              <Icon size={22} className="text-pa-gold-aa" />
              <span className="flex items-start justify-between gap-1.5 sm:gap-2 lg:gap-1.5 xl:gap-2 body-sm max-[520px]:text-[14px] lg:text-[14px] xl:text-[15px] text-pa-dark font-medium">{t(`conversion.${key}`)}<ArrowUpRight size={17} className="mt-[3px] shrink-0 group-hover:translate-x-0.5 transition-transform" /></span>
            </Link>
          ))}
        </div>
        {extended && <div className="flex flex-wrap gap-2 mt-4">
          {COLLECTION_SEARCH_SLUGS.map(slug => {
            const def = collectionDefinitions.find(c => c.slug === slug)!;
            const copy = (def as unknown as Record<string, { title: string }>)[i18n.language.split('-')[0]] ?? def.en;
            return <Link key={slug} href={withEditorialTrip(`/collections/${slug}`, search)} className="inline-flex items-center gap-2 rounded-full border border-pa-sand bg-white px-4 py-3 body-sm text-pa-dark hover:border-pa-gold">{copy.title}<ArrowUpRight size={14} aria-hidden="true" /></Link>;
          })}
        </div>}
      </div>
    </section>
  );
}

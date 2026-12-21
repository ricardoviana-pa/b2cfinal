import type { Destination, Property } from '../client/src/lib/types';
import { getDisplayName } from './displayName';

const CRUMBS: Record<string, readonly [string, string]> = {
  en: ['Home', 'Destinations'], pt: ['Início', 'Destinos'], es: ['Inicio', 'Destinos'],
  fr: ['Accueil', 'Destinations'], de: ['Startseite', 'Reiseziele'], it: ['Home', 'Destinazioni'],
  nl: ['Home', 'Bestemmingen'], fi: ['Etusivu', 'Kohteet'], sv: ['Hem', 'Destinationer'],
};

/** Destination pages describe places and link to homes. Detailed rental
 * markup belongs on the home page, not on incomplete listing stubs. */
export function buildDestinationGraph(d: Destination, properties: Property[], baseUrl = 'https://www.portugalactive.com', lang = 'en'): Record<string, unknown>[] {
  const url = `${baseUrl}/${lang}/destinations/${d.slug}`;
  // Destination schema should represent the place, never a random rental
  // listing that happens to be used as an editorial fallback.
  const imageSource = d.regionImage || d.coverImage;
  const image = imageSource?.startsWith('/') ? `${baseUrl}${imageSource}` : imageSource;
  const placeId = `${url}#destination`;
  const [home, destinations] = CRUMBS[lang] ?? CRUMBS.en;
  // Regional alternatives are useful on the page, but are not contained in
  // the municipality represented by its TouristDestination entity.
  const localProperties = ['porto', 'esposende'].includes(d.slug)
    ? properties.filter(p => p.locality?.toLowerCase() === d.slug)
    : properties;
  return [
    {
      '@type': 'TouristDestination', '@id': placeId, name: d.name,
      description: d.heroSubtitle || d.description || d.tagline, url, image,
      ...(d.geo && { geo: { '@type': 'GeoCoordinates', latitude: d.geo.latitude, longitude: d.geo.longitude } }),
      ...(localProperties.length > 0 && { containsPlace: localProperties.slice(0, 6).map(p => ({
        '@type': 'Place', name: getDisplayName(p), url: `${baseUrl}/${lang}/homes/${p.slug}`,
      })) }),
    },
    {
      '@type': 'CollectionPage', '@id': url, url, name: d.seoTitle || d.name,
      description: d.seoDescription || d.tagline, inLanguage: lang, image,
      about: { '@id': placeId },
      breadcrumb: { '@id': `${url}#breadcrumb` },
      ...(d.faqs?.length && { hasPart: { '@id': `${url}#faq` } }),
    },
    {
      '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: home, item: `${baseUrl}/${lang}` },
        { '@type': 'ListItem', position: 2, name: destinations, item: `${baseUrl}/${lang}/destinations` },
        { '@type': 'ListItem', position: 3, name: d.name },
      ],
    },
    ...(d.faqs?.length ? [{
      '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: lang, mainEntity: d.faqs.map(f => ({
        '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    }] : []),
  ];
}

/** Localized catalogue copy and schema. Only /homes consumes this module.
 * Use the same FAQ strings for visible content and JSON-LD. The list is built
 * from the listings actually shown by the catalogue (including its text index),
 * not the raw inventory of inactive or child units. */
type Translate = (key: string) => string;

export function homesSeoContent(t: Translate) {
  return {
    title: t('homes.title'),
    description: t('homes.metaDescription'),
    intro: t('homes.seo.intro'),
    regionsTitle: t('homes.seo.regions'),
    faqTitle: t('homes.seo.faq'),
    regions: [
      { slug: 'minho', name: t('homes.seo.minho') },
      { slug: 'porto', name: t('homes.seo.porto') },
      { slug: 'douro', name: t('homes.seo.douro') },
      { slug: 'lisbon', name: t('homes.seo.lisbon') },
      { slug: 'alentejo', name: t('homes.seo.alentejo') },
      { slug: 'algarve', name: t('homes.seo.algarve') },
    ],
    faqs: [
      { question: t('homes.seo.whereQuestion'), answer: t('homes.seo.whereAnswer') },
      { question: t('homes.seo.chooseQuestion'), answer: t('homes.seo.chooseAnswer') },
      { question: t('homes.seo.servicesQuestion'), answer: t('homes.seo.servicesAnswer') },
    ],
  };
}

const BASE_URL = 'https://www.portugalactive.com';
const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it', 'nl', 'fi', 'sv'];

export function buildHomesGraph(lang: string, t: Translate, properties: ReadonlyArray<{ slug: string; name: string }>) {
  const language = LANGS.includes(lang.split('-')[0]) ? lang.split('-')[0] : 'en';
  const base = `${BASE_URL}/${language}`;
  const url = `${base}/homes`;
  const copy = homesSeoContent(t);
  const items = [...new Map(properties.filter(p => p.slug && p.name).map(p => [p.slug, p])).values()];
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'CollectionPage',
      '@id': url,
      name: copy.title,
      description: copy.description,
      url,
      inLanguage: language,
      breadcrumb: { '@id': `${url}#breadcrumb` },
      ...(items.length ? { mainEntity: { '@id': `${url}#villas` } } : {}),
      hasPart: { '@id': `${url}#homes-faq` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: t('propertyDetail.breadcrumbHome'), item: base },
        { '@type': 'ListItem', position: 2, name: t('propertyDetail.breadcrumbHomes'), item: url },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${url}#homes-faq`,
      inLanguage: language,
      mainEntity: copy.faqs.map(f => ({
        '@type': 'Question', name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    },
  ];
  if (items.length) graph.push({
    '@type': 'ItemList',
    '@id': `${url}#villas`,
    name: copy.title,
    numberOfItems: items.length,
    itemListElement: items.map((p, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: p.name,
      url: `${url}/${p.slug}`,
    })),
  });
  return { '@context': 'https://schema.org', '@graph': graph };
}

/** JSON-LD is present in the SSR HTML, without a post-hydration effect.
 * Escape '<' so a supplier name cannot terminate the script tag. */
export function homesGraphJson(graph: ReturnType<typeof buildHomesGraph>): string {
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}

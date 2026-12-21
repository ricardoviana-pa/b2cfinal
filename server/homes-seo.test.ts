import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { buildHomesGraph, homesGraphJson, homesSeoContent } from '../shared/homesSeo';
import { __testing } from './_core/vite';

const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it', 'nl', 'fi', 'sv'];
const expected = [
  'Luxury Villas in Portugal', 'Villas de luxo em Portugal', 'Villas de lujo en Portugal',
  'Villas de luxe au Portugal', 'Luxusvillen in Portugal', 'Ville di lusso in Portogallo',
  'Luxe villa’s in Portugal', 'Luksushuvilat Portugalissa', 'Lyxvillor i Portugal',
];
const catalogue = (lang: string) => JSON.parse(fs.readFileSync(`client/src/i18n/locales/${lang}.json`, 'utf8'));
const translate = (lang: string) => {
  const bundle = catalogue(lang);
  return (key: string) => key.split('.').reduce((value, part) => value?.[part], bundle);
};

describe('localized /homes SEO and AIEO', () => {
  it.each(LANGS)('%s metadata and visible catalogue title match, with a complete description', lang => {
    const t = translate(lang);
    const copy = homesSeoContent(t);
    const meta = __testing.getPageMeta('/homes', lang)!;
    const home = __testing.getPageMeta('/', lang)!;
    expect(copy.title).toBe(expected[LANGS.indexOf(lang)]);
    expect(meta.title).toBe(copy.title + ' | Portugal Active');
    expect(meta.description).toBe(copy.description);
    expect(meta.description.length).toBeLessThanOrEqual(155);
    expect(meta.description).toMatch(/[.!?]$/);
    expect(home.title).toBe(t('home.metaTitle') + ' | Portugal Active');
    expect(home.title).not.toBe(meta.title);
    const fallback = __testing.buildHomesSeoBody(lang, meta.title, meta.description);
    expect(fallback).toContain('<h1>');
    expect(fallback).toContain(copy.title);
    for (const region of copy.regions) expect(fallback).toContain(`href="/${lang}/destinations/${region.slug}"`);
    for (const faq of copy.faqs) {
      expect(faq.question.length).toBeGreaterThan(10);
      expect(faq.answer.length).toBeGreaterThan(80);
      expect(fallback).toContain('<h3>');
    }
  });

  it.each(LANGS)('%s schema uses the real visible items and the exact localized FAQs', lang => {
    const t = translate(lang);
    const copy = homesSeoContent(t);
    const props = [{ slug: 'villa-a', name: 'Villa A' }, { slug: 'villa-b', name: 'Villa B' }];
    const graph = buildHomesGraph(lang, t, props)['@graph'] as any[];
    const page = graph.find(node => node['@type'] === 'CollectionPage');
    const list = graph.find(node => node['@type'] === 'ItemList');
    const faq = graph.find(node => node['@type'] === 'FAQPage');
    const breadcrumb = graph.find(node => node['@type'] === 'BreadcrumbList');
    expect(page.url).toBe(`https://www.portugalactive.com/${lang}/homes`);
    expect(page.inLanguage).toBe(lang);
    expect(page.name).toBe(copy.title);
    expect(list.numberOfItems).toBe(props.length);
    expect(list.itemListElement.map((item: any) => item.url)).toEqual(props.map(p => page.url + '/' + p.slug));
    expect(faq.mainEntity.map((q: any) => ({ question: q.name, answer: q.acceptedAnswer.text }))).toEqual(copy.faqs);
    expect(breadcrumb.itemListElement[0].name).toBe(t('propertyDetail.breadcrumbHome'));
    expect(breadcrumb.itemListElement[1].item).toBe(page.url);
  });

  it('does not advertise a fabricated inventory when none is shown; escapes script delimiters', () => {
    const t = translate('en');
    const empty = buildHomesGraph('en', t, [])['@graph'];
    expect(empty.some(node => node['@type'] === 'ItemList')).toBe(false);
    const json = homesGraphJson(buildHomesGraph('en', t, [{ slug: 'a', name: '</script><script>bad</script>' }]));
    expect(json).not.toContain('</script>');
    expect(JSON.parse(json)['@graph']).toBeTruthy();
  });
});

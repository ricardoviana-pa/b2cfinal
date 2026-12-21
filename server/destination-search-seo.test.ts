import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { destinationSearchCopy, withDestinationSearchCopy, DESTINATION_SEARCH_SLUGS } from '../shared/destinationSearchCopy';
import { buildDestinationGraph } from '../shared/destinationSchema';
import { deepMerge } from '../client/src/lib/deepMerge';
import { resolvePageMeta } from '../client/src/lib/pageMeta';
import { __testing as seo, serveStatic } from './_core/vite';
import { redirectTarget, legacyRedirects } from './lib/redirects';
import type { Destination } from '../client/src/lib/types';
import destinations from '../client/src/data/destinations.json';

const langs = ['en','pt','es','fr','de','it','nl','fi','sv'] as const;
const origin = 'https://www.portugalactive.com';
const query = '?guests=4&checkin=2027-07-10&utm_source=campaign';
const base = destinations as unknown as Destination[];

const cases = langs.flatMap(lang => DESTINATION_SEARCH_SLUGS.map(slug => ({ lang, slug })));
const catalogues = Object.fromEntries(langs.filter(l=>l!=='en').map(lang => [
  lang, JSON.parse(fs.readFileSync(path.resolve('client/src/data/destinations.i18n', lang+'.json'),'utf8'))
]));

describe('regional search copy: all active destinations in nine languages', () => {
  it('covers exactly the published destinations, and all 81 titles, descriptions and questions are distinct', () => {
    expect(new Set(DESTINATION_SEARCH_SLUGS)).toEqual(new Set(base.filter(d=>d.status==='active'&&!d.comingSoon).map(d=>d.slug)));
    const copy = cases.map(({lang,slug})=>destinationSearchCopy(slug,lang)!);
    for(const k of ['title','description'] as const) expect(new Set(copy.map(v=>v[k])).size).toBe(81);
    expect(new Set(copy.map(v=>v.faq.question)).size).toBe(81);
    expect(destinationSearchCopy('brazil','en')).toBeUndefined();
    expect(destinationSearchCopy('douro','xx')).toBeUndefined();
    const draft = base.find(d=>d.slug==='brazil')!;
    expect(withDestinationSearchCopy(draft,'en')).toBe(draft);
  });

  it.each(cases)('$lang/$slug: client meta, SSR meta, visible FAQ and schema use the same local copy', async ({lang,slug}) => {
    const d = base.find(d=>d.slug===slug)!;
    const localized = catalogues[lang]?.[slug] ? deepMerge(d,catalogues[lang][slug]) as Destination : d;
    const copy = destinationSearchCopy(slug,lang)!;
    expect(copy).toBeDefined();
    expect(copy.description.length).toBeLessThanOrEqual(155);
    const updated = withDestinationSearchCopy(localized,lang);
    expect(updated).toMatchObject({ slug, status: 'active', seoTitle: copy.title, seoDescription: copy.description });
    expect(updated.faqs).toEqual([...(localized.faqs ?? []),copy.faq]);
    expect(withDestinationSearchCopy(updated,lang).faqs).toEqual(updated.faqs);
    const server = await seo.getDestinationBySlugCached(slug,lang);
    expect(server).toMatchObject({ seoTitle: copy.title, desc: copy.description, faqs: updated.faqs });
    expect(resolvePageMeta({title:updated.seoTitle,description:updated.seoDescription,url:'/destinations/'+slug},lang)).toMatchObject({
      url:origin+'/'+lang+'/destinations/'+slug,title:copy.title,description:copy.description,
    });
    const graph = buildDestinationGraph(updated,[],origin,lang) as any[];
    const page = graph.find(n=>n['@type']==='CollectionPage');
    expect(page).toMatchObject({ '@id':origin+'/'+lang+'/destinations/'+slug,name:copy.title,description:copy.description,inLanguage:lang });
    const faq = graph.find(n=>n['@type']==='FAQPage');
    expect(faq.inLanguage).toBe(lang);
    expect(faq.mainEntity.at(-1)).toMatchObject({ name:copy.faq.question, acceptedAnswer:{ text:copy.faq.answer } });
    expect(faq.mainEntity.length).toBe(updated.faqs!.length);
    const fallback = seo.buildDestinationSeoBody(lang,server);
    expect(fallback).toContain(copy.faq.question.replaceAll('&','&amp;'));
    expect(fallback).toContain(copy.faq.answer.replaceAll('&','&amp;'));
    expect(fallback).toContain(copy.heading.replaceAll('&','&amp;'));
    expect(fallback).toContain('/'+lang+'/homes?');
    expect(fallback.match(/<h1>/g)).toHaveLength(1);
  });

  it('retains the city, region, chef availability and coast intent split', () => {
    expect(destinationSearchCopy('minho','en')!.heading).toContain('Country Estates');
    expect(destinationSearchCopy('viana-do-castelo','en')!.heading).toContain('Viana do Castelo');
    expect(destinationSearchCopy('douro','en')!.heading).toBe('Douro Valley Luxury Villa Rentals');
    expect(destinationSearchCopy('douro','en')!.faq.answer).toContain('subject to');
    expect(destinationSearchCopy('algarve','en')!.faq.answer).toContain('not automatically included');
    expect(destinationSearchCopy('alentejo','en')!.description).toContain('Check each home’s beach access');
    expect(destinationSearchCopy('esposende','en')!.heading).not.toContain('Luxury Villas');
    expect(destinationSearchCopy('porto','en')!.heading).toContain('Villas Near Porto');
  });
});

describe('destination URL contract: preserve existing canonicals and normalize variants', () => {
  let dir: string;
  let server: import('node:http').Server;
  let local: string;
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(),'pa-destination-search-'));
    const pub=path.join(dir,'public');
    fs.mkdirSync(pub);
    fs.copyFileSync(path.resolve('client/index.html'),path.join(pub,'index.html'));
    const app=express(); app.use(legacyRedirects); serveStatic(app,{distPath:pub});
    server=app.listen(0,'127.0.0.1');
    await new Promise<void>(resolve=>server.once('listening',resolve));
    local='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  });
  afterAll(async()=>{
    if(server){server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
    if(dir)fs.rmSync(dir,{recursive:true,force:true});
  });
  const get=(route:string)=>fetch(local+route,{redirect:'manual',headers:{Host:'www.portugalactive.com'}});
  it.each(langs)('%s: all nine routes return 200, self canonical and one-hop 301 for duplicates',async lang=>{
    for(const slug of DESTINATION_SEARCH_SLUGS){
      const route='/'+lang+'/destinations/'+slug;
      const res=await get(route); const html=await res.text();
      expect(res.status,route).toBe(200);
      expect(res.headers.has('location')).toBe(false);
      expect(html).toContain('<html lang="'+lang+'"');
      expect(html).toContain('rel="canonical" href="'+origin+route+'"');
      expect(html).not.toContain('name="robots" content="noindex');
      expect(html.match(/<link\s+rel="alternate"\s+hreflang=/g)).toHaveLength(19);
      for(const alt of langs)expect(html).toContain('hreflang="'+alt+'" href="'+origin+'/'+alt+'/destinations/'+slug+'"');
      expect(html).toContain('hreflang="x-default" href="'+origin+'/en/destinations/'+slug+'"');
      const copy=destinationSearchCopy(slug,lang)!;
      expect(html).toContain(copy.title.replaceAll('&','&amp;'));
      expect(html).toContain(copy.description.replaceAll('&','&amp;'));
      expect(html).toContain(copy.faq.question);
      for(const alias of [route+'/',route.toUpperCase()+'//']){
        const redirect=await get(alias+query);
        expect(redirect.status,alias).toBe(301);
        expect(redirect.headers.get('location')).toBe(route+query);
      }
    }
  },30000);
  it('leaves other route families and unsupported or draft slugs alone',()=>{
    for(const route of ['/en','/pt','/en/homes','/en/destinations','/en/destinations/brazil','/en/destinations/unknown/','/xx/destinations/douro/','/en/destinations/douro/page']) expect(redirectTarget(route),route).toBeNull();
    expect(redirectTarget('/pt/locations/viana-do-castelo-portugal')).toBe('/pt/destinations/viana-do-castelo');
  });
});

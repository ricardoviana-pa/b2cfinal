import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import collections from '../client/src/data/collections.json';
import { COLLECTION_SEARCH_SLUGS } from '../shared/collectionSearchSlugs';
import { collectionPlanning } from '../client/src/data/collectionPlanning';
import { matchesCollection } from '../client/src/lib/collectionFilters';
import { resolvePageMeta } from '../client/src/lib/pageMeta';
import { toCatalogCard } from './services/property-catalog';
import { STATIC_SITEMAP_PAGES } from './lib/sitemap-static';
import { legacyRedirects, redirectTarget } from './lib/redirects';
import { serveStatic } from './_core/vite';

const langs = ['en','pt','es','fr','de','it','nl','fi','sv'] as const;
const origin = 'https://www.portugalactive.com';
const query = '?guests=4&checkin=2027-07-10&utm_source=campaign';
const defs = COLLECTION_SEARCH_SLUGS.map(slug => collections.find(c => c.slug === slug)!);
const cases = langs.flatMap(lang => defs.map(def => ({ lang, def })));
const copyFor = (def: typeof collections[number], lang: string) => (def as unknown as Record<string, {title:string;metaDescription:string;intro:string;faq:{q:string;a:string}[]}>)[lang];
const escape = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

describe('new search collections', () => {
  it('has four definitions and 36 distinct local titles, descriptions and introductions', () => {
    expect(defs.every(Boolean)).toBe(true);
    expect(new Set(COLLECTION_SEARCH_SLUGS).size).toBe(4);
    for (const key of ['title','metaDescription','intro'] as const) {
      expect(new Set(cases.map(({lang,def})=>copyFor(def,lang)[key])).size).toBe(36);
    }
    for (const def of defs) expect(STATIC_SITEMAP_PAGES.filter(p => p.loc === '/collections/'+def.slug)).toHaveLength(1);
  });

  it.each(cases)('$lang/$def.slug: client metadata and visible FAQ share the localized copy', ({lang,def}) => {
    const copy=copyFor(def,lang);
    expect(copy.metaDescription.length).toBeLessThanOrEqual(155);
    expect(copy.intro.length).toBeGreaterThan(80);
    expect(copy.faq).toHaveLength(2);
    expect(collectionPlanning(def.slug,lang)?.questions).toEqual(copy.faq);
    expect(resolvePageMeta({title:copy.title+' | Portugal Active',description:copy.metaDescription,url:'/collections/'+def.slug},lang)).toMatchObject({
      url:origin+'/'+lang+'/collections/'+def.slug,title:copy.title+' | Portugal Active',description:copy.metaDescription,
    });
  });

  it('uses verified whole-home tennis/gym membership and retains required amenities in the catalogue', () => {
    const [tennis,gym,six,eight] = defs;
    const card = (slug:string, propertyType:string, bedrooms:number, amenities:string[]) => toCatalogCard({slug,propertyType,bedrooms,amenities:{leisure:amenities}});
    const tennisSlug=tennis.filter.verifiedSlugs![0];
    const gymSlug=gym.filter.verifiedSlugs![0];
    expect(matchesCollection(card(tennisSlug,'Villa',5,['Tennis court']),tennis)).toBe(true);
    expect(matchesCollection(card('unverified','Villa',5,['Tennis court']),tennis)).toBe(false);
    expect(matchesCollection(card(tennisSlug,'Villa',5,['Tennis court nearby']),tennis)).toBe(false);
    expect(matchesCollection(card(tennisSlug,'Apartment',5,['Tennis court']),tennis)).toBe(false);
    expect(matchesCollection(card(gymSlug,'Villa',5,['Gym','Private swimming pool']),gym)).toBe(true);
    expect(matchesCollection(card(gymSlug,'Villa',5,['Gym','Shared swimming pool']),gym)).toBe(false);
    expect(matchesCollection(card(gymSlug,'Villa',5,['Gym','Pool table']),gym)).toBe(false);
    expect(matchesCollection(card(gymSlug,'Villa',5,['Pool']),gym)).toBe(false);
    expect(matchesCollection(card('v','House',6,[]),six)).toBe(true);
    expect(matchesCollection(card('v','House',7,[]),six)).toBe(false);
    expect(matchesCollection(card('v','Villa',8,[]),eight)).toBe(true);
    expect(matchesCollection(card('v','House',9,[]),eight)).toBe(true);
    expect(matchesCollection(card('v','Apartment',8,[]),eight)).toBe(false);
  });
});

describe('new collection HTTP routing, SEO and redirects', () => {
  let dir: string;
  let server: import('node:http').Server;
  let local: string;
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(),'pa-collection-search-'));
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
  it.each(langs)('%s: four 200 pages, self-canonicals, hreflang, localized fallback and 301 variants',async lang=>{
    for(const def of defs){
      const route='/'+lang+'/collections/'+def.slug;
      const res=await get(route); const html=await res.text();
      expect(res.status,route).toBe(200);
      expect(res.headers.has('location')).toBe(false);
      expect(html).toContain('<html lang="'+lang+'"');
      expect(html).toContain('rel="canonical" href="'+origin+route+'"');
      expect(html).not.toContain('name="robots" content="noindex');
      expect(html.match(/<link\s+rel="alternate"\s+hreflang=/g)).toHaveLength(19);
      for(const alt of langs)expect(html).toContain('hreflang="'+alt+'" href="'+origin+'/'+alt+'/collections/'+def.slug+'"');
      expect(html).toContain('hreflang="x-default" href="'+origin+'/en/collections/'+def.slug+'"');
      const copy=copyFor(def,lang);
      expect(html).toContain(escape(copy.title));
      expect(html).toContain(escape(copy.metaDescription));
      for(const q of copy.faq){expect(html).toContain(escape(q.q));expect(html).toContain(escape(q.a));}
      for(const alias of [route+'/',route.toUpperCase()+'//']){
        const redirect=await get(alias+query);
        expect(redirect.status,alias).toBe(301);
        expect(redirect.headers.get('location')).toBe(route+query);
      }
    }
  },30000);
  it('does not redirect unknown collection slugs or existing canonicals',async()=>{
    for(const route of ['/en','/pt','/en/homes','/en/destinations/douro','/en/collections/villas-with-private-pool','/en/collections/unknown-new-collection','/xx/collections/six-bedroom-villas/']) expect(redirectTarget(route),route).toBeNull();
    const res=await get('/en/collections/unknown-new-collection');
    expect(res.status).toBe(404);
    expect(await res.text()).toContain('noindex');
  });
});

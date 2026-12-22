import React from 'react';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import collections from '../client/src/data/collections.json';
import { COLLECTION_REFRESH_SLUGS, COLLECTION_SEARCH_SLUGS } from '../shared/collectionSearchSlugs';
import { collectionPlanning } from '../client/src/data/collectionPlanning';
import { matchesCollection } from '../client/src/lib/collectionFilters';
import { resolvePageMeta } from '../client/src/lib/pageMeta';
import { STATIC_SITEMAP_PAGES } from './lib/sitemap-static';
import { legacyRedirects, redirectTarget } from './lib/redirects';
import { serveStatic } from './_core/vite';
import { render } from '../client/src/entry-server';
import type { Property } from '../client/src/lib/types';
(globalThis as any).React = React;
const langs=['en','pt','es','fr','de','it','nl','fi','sv'] as const;
const origin='https://www.portugalactive.com';
const defs=COLLECTION_REFRESH_SLUGS.map(slug=>collections.find(c=>c.slug===slug)!);
const cases=langs.flatMap(lang=>defs.map(def=>({lang,def})));
type Copy={title:string;metaDescription:string;intro:string;faq:{q:string;a:string;link?:{href:string;label:string}}[]};
const copyFor=(def:typeof collections[number],lang:string)=>(def as unknown as Record<string,Copy>)[lang];
const escape=(x:string)=>x.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fake=(slug:string,values:Partial<Property>)=>({ id:slug,slug,name:slug,guestyId:slug,propertyType:'Villa',maxGuests:14,bedrooms:6,bathrooms:4,destination:'minho',locality:'Viana do Castelo',isActive:true,petsAllowed:true,images:['/images/destinations/minho-coast.webp'],amenities:{property:['Sea view','Private pool','Beach access','Hot tub']},...values } as Property);
const catalog=[fake('ocean-villa',{}),fake('river-only',{amenities:{property:['Beach Front','Beach View','Outdoor pool']},petsAllowed:false,maxGuests:6}),fake('small-studio',{propertyType:'Studio',petsAllowed:true,maxGuests:2})];
describe('existing editorial collections: intent and metadata',()=>{
 it('changes existing canonical pages only; no duplicate sitemap entries and no new-route migrations',()=>{
  for(const def of defs){
   expect(STATIC_SITEMAP_PAGES.filter(p=>p.loc==='/collections/'+def.slug)).toHaveLength(1);
   expect((COLLECTION_SEARCH_SLUGS as readonly string[]).includes(def.slug)).toBe(false);
   for(const lang of langs)expect(redirectTarget('/'+lang+'/collections/'+def.slug)).toBeNull();
  }
 });
 it('does not confuse a river beach with an ocean view',()=>{
  const sea=defs.find(d=>d.slug==='sea-view-villas')!;
  expect(matchesCollection(catalog[0],sea)).toBe(true);
  expect(matchesCollection(catalog[1],sea)).toBe(false);
  expect(matchesCollection({slug:'dunes-beach-house-with-ocean-views-cb71c9',amenities:{property:['Beach View']}},sea)).toBe(true);
 });
 it.each(cases)('$lang $def.slug: local copy, schema and property links',async({lang,def})=>{
  const copy=copyFor(def,lang);
  expect(copy.metaDescription.length).toBeLessThanOrEqual(155);
  expect(copy.faq).toHaveLength(3);
  expect(collectionPlanning(def.slug,lang)?.questions).toEqual(copy.faq);
  const route='/'+lang+'/collections/'+def.slug;
  expect(resolvePageMeta({title:copy.title+' | Portugal Active',description:copy.metaDescription,url:'/collections/'+def.slug},lang)).toMatchObject({url:origin+route,title:copy.title+' | Portugal Active',description:copy.metaDescription});
  const {appHtml}=await render(route,{prefetch:{catalogForSite:catalog,localities:[]}});
  for(const q of copy.faq){expect(appHtml).toContain(escape(q.q));expect(appHtml).toContain(escape(q.a));}
  expect(appHtml).toContain('id="collection-title"');
  expect(appHtml).toContain(escape(copy.title));
  for (const id of ['collection-homes','collection-planning','collection-faq','collection-related'])expect(appHtml).toContain('id="'+id+'"');
  expect(appHtml).toContain('href="/'+lang+'/homes/ocean-villa"');
  expect(appHtml).not.toContain('href="/'+lang+'/homes/river-only"');
  const graph=JSON.parse(appHtml.match(new RegExp('<script id="sd-collection-'+def.slug+'" type="application/ld\\+json">([\\s\\S]*?)</script>'))![1])['@graph'];
  expect(graph.find((n:any)=>n['@type']==='CollectionPage')).toMatchObject({url:origin+route,inLanguage:lang,name:copy.title});
  expect(graph.find((n:any)=>n['@type']==='FAQPage').mainEntity).toHaveLength(3);
  expect(graph.find((n:any)=>n['@type']==='ItemList').numberOfItems).toBeGreaterThan(0);
 },20000)
});
describe('54 historic routes keep HTTP status, canonical and localized fallback',()=>{
 let dir:string;let server:import('node:http').Server;let local:string;
 beforeAll(async()=>{dir=fs.mkdtempSync(path.join(os.tmpdir(),'pa-refresh-'));const pub=path.join(dir,'public');fs.mkdirSync(pub);fs.copyFileSync(path.resolve('client/index.html'),path.join(pub,'index.html'));const app=express();app.use(legacyRedirects);serveStatic(app,{distPath:pub});server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));local='http://127.0.0.1:'+(server.address() as AddressInfo).port;});
 afterAll(async()=>{if(server){server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}if(dir)fs.rmSync(dir,{recursive:true,force:true});});
 it.each(langs)('%s canonical and indexable with all FAQs',async lang=>{
  for(const def of defs){
   const route='/'+lang+'/collections/'+def.slug;const res=await fetch(local+route,{redirect:'manual',headers:{Host:'www.portugalactive.com'}});const h=await res.text();
   expect(res.status).toBe(200);expect(res.headers.has('location')).toBe(false);expect(h).toContain('<html lang="'+lang+'"');expect(h).toContain('rel="canonical" href="'+origin+route+'"');expect(h).not.toContain('name="robots" content="noindex');expect(h.match(/<link\s+rel="alternate"\s+hreflang=/g)).toHaveLength(19);
   const copy=copyFor(def,lang);expect(h).toContain(escape(copy.title));expect(h).toContain(escape(copy.metaDescription));for(const q of copy.faq){expect(h).toContain(escape(q.q));expect(h).toContain(escape(q.a));}
   const query='?guests=12&checkin=2027-07-10&utm_source=campaign';
   for(const alias of [route+'/',route.toUpperCase()+'//']){
    const redir=await fetch(local+alias+query,{redirect:'manual',headers:{Host:'www.portugalactive.com'}});
    expect(redir.status).toBe(301);expect(redir.headers.get('location')).toBe(route+query);
   }
  }
 },30000);
});

import React from 'react';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import products from '../client/src/data/products.json';
import { serviceRouteSlug } from '../shared/serviceRoutes';
import { publicPhotoUrl } from './lib/partnerPhotos';
import { seasonalExperienceCards } from '../client/src/components/marketing/SeasonalExperiences';
import { SEASONAL_REGIONS, seasonalRegionMatches, seasonalRegionHomes } from '../client/src/components/marketing/SeasonalDestinations';
import destinations from '../client/src/data/destinations.json';
import { describe, expect, it } from 'vitest';
import { render } from '../client/src/entry-server';
import { SEASONAL_COLLECTIONS } from '../shared/seasonalCollections';
import { STATIC_SITEMAP_PAGES } from './lib/sitemap-static';
import properties from '../client/src/data/properties.json';
import partnerHomes from '../client/src/data/tripwix-properties.json';
import collectionDefs from '../client/src/data/collections.json';
import heatedPools from '../client/src/data/heatedPool.json';
import { matchesFacets, parseHomeFacets } from '../client/src/lib/homeFacets';
import { matchesCollection } from '../client/src/lib/collectionFilters';
import { matchesSearchRegion, parseSearchRegion } from '../client/src/lib/destinationSearch';
import { isChildUnit } from '../client/src/config/propertyGroups';
import type { Property } from '../client/src/lib/types';

(globalThis as any).React = React;

describe('seasonal previews', () => {
  it.each(Object.values(SEASONAL_COLLECTIONS))('renders $title with real catalogue links, not fake availability', async copy => {
    const catalogue = [...properties, ...partnerHomes];
    const {appHtml} = await render('/en/collections/'+copy.slug, {prefetch: {catalogForSite: catalogue}});
    expect(appHtml).toContain(copy.headline);
    expect(appHtml).toContain(copy.cta);
    expect(appHtml).toContain('id="seasonal-search"');
    expect(appHtml).toContain('/press/forbes.webp');
    expect(appHtml).toContain('/videos/private-chef-poster.webp');
    expect(appHtml).toContain('/en/homes/'+copy.featured[0]);
    expect(appHtml).not.toContain('Book now at a discount');
    expect(STATIC_SITEMAP_PAGES.some(p => p.loc === '/collections/'+copy.slug)).toBe(false);
  });
});

describe('seasonal travel styles', () => {
  const catalogue = [...properties, ...partnerHomes];
  it.each(Object.values(SEASONAL_COLLECTIONS))('$title renders four clickable real-photo styles before the villa grid', async copy => {
    const {appHtml} = await render('/en/collections/'+copy.slug+'?checkin=2027-07-10&checkout=2027-07-17&guests=4&token=private', {prefetch: {catalogForSite: catalogue}});
    expect(copy.styles).toHaveLength(4);
    expect(appHtml.indexOf('id="seasonal-styles"')).toBeLessThan(appHtml.indexOf('id="seasonal-homes"'));
    expect(appHtml).toContain(copy.styleHeading);
    for (const style of copy.styles) {
      expect(appHtml).toContain(style.label);
      expect(appHtml).toContain(style.alt);
      const url = new URL(style.href, 'https://www.portugalactive.com');
      url.searchParams.set('checkin', '2027-07-10');
      url.searchParams.set('checkout', '2027-07-17');
      url.searchParams.set('guests', '4');
      expect(appHtml).toContain('/en'+url.pathname+'?'+url.searchParams.toString().replaceAll('&', '&amp;'));
      const home = catalogue.find(p => p.slug === style.photoProperty);
      const partner = partnerHomes.find(p => p.slug === style.photoProperty);
      const publicImages = partner ? partner.images.map(url => publicPhotoUrl(url, partner.supplierReference, partner.slug)) : home?.images;
      expect(publicImages).toContain(style.image);
      // The photo must represent a publicly bookable home matched by the
      // category's *actual* catalogue filters, not just attractive imagery.
      expect(home?.isActive).not.toBe(false);
      expect(isChildUnit(home?.guestyId)).toBe(false);
      const defaults = new URL(style.href, 'https://www.portugalactive.com').searchParams;
      expect(matchesFacets(home as Property, parseHomeFacets(defaults), Number(defaults.get('guests') || 0), { heatedSlugs: new Set(heatedPools.slugs) })).toBe(true);
      const region = parseSearchRegion(defaults.get('destination'));
      if (region) expect(matchesSearchRegion(home?.destination, region)).toBe(true);
      const definition = collectionDefs.find(c => c.slug === defaults.get('collection'));
      if (definition) expect(matchesCollection(home!, definition)).toBe(true);

    }
    expect(appHtml).not.toContain('token=private');
  });

  it.each(Object.values(SEASONAL_COLLECTIONS))('$title opens meaningful filters without requiring dates', async copy => {
    const {appHtml} = await render('/en/collections/'+copy.slug, {prefetch: {catalogForSite: catalogue}});
    for (const style of copy.styles) {
      expect(appHtml).toContain('/en'+style.href.replaceAll('&', '&amp;'));
    }
  });
});

describe('seasonal concierge and experiences', () => {
  it.each(Object.values(SEASONAL_COLLECTIONS))('$title links to every active published service and activity, preserving the trip', async copy => {
    const {appHtml} = await render('/en/collections/'+copy.slug+'?checkin=2027-07-10&checkout=2027-07-17&guests=4&token=private', {prefetch: {catalogForSite: [...properties, ...partnerHomes]}});
    const cards = seasonalExperienceCards(copy.slug);
    expect(cards.map(p => p.slug).sort()).toEqual(products.filter(p => p.isActive).map(p => p.slug).sort());
    expect(cards[0].slug).toBe('private-chef');
    expect(appHtml).toContain('id="seasonal-concierge"');
    expect(appHtml).toContain('id="seasonal-experience-track"');
    expect(appHtml).toContain('aria-label="Next experiences"');
    expect(appHtml).toContain('aria-label="Filter experiences"');
    for (const card of cards) {
      expect(appHtml).toContain('data-seasonal-experience="'+card.slug+'"');
      expect(appHtml).toContain(card.name.replaceAll('&', '&amp;'));
      expect(appHtml).toContain('/en'+card.href+'?checkin=2027-07-10&amp;checkout=2027-07-17&amp;guests=4');
      const published = products.find(p => p.slug === card.slug)!;
      expect(card.href).toBe(published.type === 'service' ? '/services/'+serviceRouteSlug(published.slug) : '/experiences/'+published.slug);
      if (card.image.startsWith('/')) expect(existsSync(resolve('client/public', '.'+card.image))).toBe(true);
    }
    expect(appHtml).toContain('/en/contact?subject=plan-my-stay&amp;checkin=2027-07-10&amp;checkout=2027-07-17&amp;guests=4');
    expect(appHtml).not.toContain('token=private');
    expect(appHtml).toContain('subject to availability, location and weather');
  });
  it('uses the season-specific editorial order and a real gym image, not canyoning for personal training', () => {
    expect(seasonalExperienceCards('summer-villas')[1].slug).toBe('yacht');
    expect(seasonalExperienceCards('easter-escapes')[1].slug).toBe('private-yoga');
    const card = seasonalExperienceCards('summer-villas').find(p => p.slug === 'personal-training');
    expect(properties.find(p => p.slug === 'villa-aura-sauna-gym-5min-beach-city-738c68')?.images).toContain(card?.image);
  });
});

describe('seasonal destination discovery', () => {
  const catalogue = [...properties, ...partnerHomes] as unknown as Property[];
  it.each(Object.values(SEASONAL_COLLECTIONS))('$title links seven visual destinations to matching local recommendations and regional inventory', async copy => {
    const {appHtml} = await render('/en/collections/'+copy.slug+'?checkin=2027-07-10&checkout=2027-07-17&guests=4&token=private', {prefetch: {catalogForSite: catalogue}});
    expect(SEASONAL_REGIONS).toHaveLength(7);
    expect(appHtml.indexOf('id="seasonal-destinations"')).toBeLessThan(appHtml.indexOf('id="seasonal-homes"'));
    const seen = new Set<string>();
    for (const zone of SEASONAL_REGIONS) {
      expect(appHtml).toContain('href="#seasonal-destination-'+zone.id+'"');
      expect(appHtml).toContain('id="seasonal-destination-'+zone.id+'"');
      expect(appHtml).toContain(zone.heading);
      expect(appHtml).toContain(zone.alt);
      const html = appHtml.split('data-seasonal-region="'+zone.id+'"')[1]?.split('</article>')[0] ?? '';
      const chosen = seasonalRegionHomes(catalogue, zone, copy.slug);
      expect(chosen.length).toBeGreaterThan(0);
      expect(chosen.length).toBeLessThanOrEqual(2);
      for (const home of chosen) {
        expect(seen.has(home.slug)).toBe(false);
        seen.add(home.slug);
        expect(seasonalRegionMatches(home, zone.id)).toBe(true);
        expect(home.isActive).not.toBe(false);
        expect(home.isPortfolio).not.toBe(true);
        expect(isChildUnit(home.guestyId)).toBe(false);
        expect(appHtml).toContain('data-regional-home="'+home.slug+'"');
        expect(appHtml).toContain('/en/homes/'+home.slug+'?checkin=2027-07-10&amp;checkout=2027-07-17&amp;guests=4');
      }
      const season = copy.slug === 'summer-villas' ? zone.summer : zone.easter;
      for (const idea of season.ideas) expect(html).toContain(idea);
      expect(appHtml).toContain('/en/homes?destination='+zone.id+'&amp;checkin=2027-07-10&amp;checkout=2027-07-17&amp;guests=4');
      if (zone.guide) {
        const d = destinations.find(d => '/destinations/'+d.slug === zone.guide);
        expect(d?.status).toBe('active');
        expect(d?.regionImage).toBe(zone.image);
        expect(appHtml).toContain('/en'+zone.guide+'?checkin=2027-07-10&amp;checkout=2027-07-17&amp;guests=4');
      } else {
        expect(zone.id).toBe('silver-coast');
        expect(chosen[0].images).toContain(zone.image);
      }
    }
    expect(seen.size).toBe(13);
    expect(appHtml).not.toContain('token=private');
  });
  it('does not duplicate Douro in the Porto section and changes regional picks by season', () => {
    const porto = SEASONAL_REGIONS.find(z => z.id === 'porto')!;
    const douro = SEASONAL_REGIONS.find(z => z.id === 'douro')!;
    const minho = SEASONAL_REGIONS.find(z => z.id === 'minho')!;
    expect(seasonalRegionHomes(catalogue, porto, 'summer-villas').every(p => p.destination === 'porto')).toBe(true);
    expect(seasonalRegionHomes(catalogue, douro, 'summer-villas').every(p => p.destination === 'douro')).toBe(true);
    expect(seasonalRegionHomes(catalogue, minho, 'summer-villas')[0]?.slug).not.toBe(seasonalRegionHomes(catalogue, minho, 'easter-escapes')[0]?.slug);
    expect(seasonalRegionHomes([], porto, 'summer-villas')).toEqual([]);
  });
});

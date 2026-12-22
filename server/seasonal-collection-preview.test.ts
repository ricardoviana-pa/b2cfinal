import React from 'react';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import products from '../client/src/data/products.json';
import { serviceRouteSlug } from '../shared/serviceRoutes';
import { publicPhotoUrl } from './lib/partnerPhotos';
import { seasonalExperienceCards } from '../client/src/components/marketing/SeasonalExperiences';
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

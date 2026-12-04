import { describe, expect, it } from 'vitest';
import { sortProperties } from '../client/src/lib/utils';
import { CURATED_PROPERTY_ORDER, PINNED_LAST_GUESTY_IDS, PARTNER_LEAD_ORDER, HOME_FEATURED_ORDER } from '../client/src/config/propertyOrder';
import { countFacetOptions, matchesFacets, parseHomeFacets, activeFacetCount } from '../client/src/lib/homeFacets';
import type { Property } from '../client/src/lib/types';
import partners from '../client/src/data/tripwix-properties.json';

const home = (over: Partial<Property> & { guestyId: string }): Property => ({
  id: over.guestyId, slug: `home-${over.guestyId}`, name: `Home ${over.guestyId}`, bedrooms: 3, maxGuests: 6,
  priceFrom: 250, pricePerNight: 250, sortOrder: 0, amenities: { property: ['Outdoor pool'] }, images: [],
  ...over,
} as Property);

describe('catalogue order', () => {
  it('lists apartments after every house and villa, keeping each group in its own order', () => {
    const list = [
      home({ guestyId: 'a1', propertyType: 'Apartment', sortOrder: 1 }),
      home({ guestyId: 'v1', propertyType: 'Villa', sortOrder: 2 }),
      home({ guestyId: 'a2', propertyType: 'Apartment', sortOrder: 3 }),
      home({ guestyId: 'h1', propertyType: 'House', sortOrder: 4 }),
    ];
    expect(sortProperties(list, 'recommended').map((p) => p.guestyId)).toEqual(['v1', 'h1', 'a1', 'a2']);
    // Price sorts stay pure price.
    expect(sortProperties(list, 'price-asc')[0].guestyId).toBe('a1');
  });

  it('closes each block with the pinned-last homes, behind the uncurated ones', () => {
    const [shoreline, coastal] = [...PINNED_LAST_GUESTY_IDS];
    const list = [
      home({ guestyId: coastal, propertyType: 'House' }),
      home({ guestyId: shoreline, propertyType: 'Apartment' }),
      home({ guestyId: 'uncurated-house', propertyType: 'House' }),
      home({ guestyId: 'uncurated-flat', propertyType: 'Apartment' }),
      home({ guestyId: CURATED_PROPERTY_ORDER[0], propertyType: 'House' }),
    ];
    expect(sortProperties(list, 'recommended').map((p) => p.guestyId)).toEqual([
      CURATED_PROPERTY_ORDER[0], 'uncurated-house', coastal,
      'uncurated-flat', shoreline,
    ]);
  });

  it('opens with the partner homes, in PARTNER_LEAD_ORDER, ahead of every home of ours', () => {
    const partner = (slug: string) => home({ guestyId: '', id: `partner-${slug}`, slug, source: 'partner', propertyType: 'Villa' } as any);
    const list = [
      home({ guestyId: 'uncurated-house', propertyType: 'House' }),
      home({ guestyId: CURATED_PROPERTY_ORDER[0], propertyType: 'House' }),
      partner('not-on-the-list'),
      partner(PARTNER_LEAD_ORDER[3]),
      partner(PARTNER_LEAD_ORDER[0]),
    ];
    expect(sortProperties(list, 'recommended').map((p) => p.slug)).toEqual([
      PARTNER_LEAD_ORDER[0], PARTNER_LEAD_ORDER[3], 'not-on-the-list',
      `home-${CURATED_PROPERTY_ORDER[0]}`, 'home-uncurated-house',
    ]);
  });

  it('lists every partner home once, the homepage ones first and in the same order', () => {
    const slugs = (partners as { slug: string; isActive?: boolean }[]).filter((p) => p.isActive !== false).map((p) => p.slug);
    expect([...PARTNER_LEAD_ORDER].sort()).toEqual([...slugs].sort());
    const onHome = HOME_FEATURED_ORDER.filter((k) => k.startsWith('partner-')).map((k) => k.slice('partner-'.length));
    expect(PARTNER_LEAD_ORDER.slice(0, onHome.length)).toEqual(onHome);
  });

  it('keeps the pinned-last homes out of the curated tier', () => {
    for (const id of PINNED_LAST_GUESTY_IDS) expect(CURATED_PROPERTY_ORDER).not.toContain(id);
  });
});

describe('facets', () => {
  const ctx = { heatedSlugs: new Set(['home-heat']) };
  const heated = home({ guestyId: 'heat', propertyType: 'Villa', bedrooms: 5, maxGuests: 12, amenities: { property: ['Outdoor pool', 'Sea view'] }, petsAllowed: true } as any);
  const flat = home({ guestyId: 'flat', propertyType: 'Apartment', bedrooms: 2, maxGuests: 4, amenities: { property: ['Hot tub'] } });

  it('reads the URL, including the old per-type values', () => {
    const f = parseHomeFacets(new URLSearchParams('type=Villa&bedrooms=5-6&pool=1&seaView=1&sort=newest'));
    expect(f.kind).toBe('houses');
    expect(f.bedrooms).toBe('5-6');
    expect(f.features.pool && f.features.seaView && !f.features.jacuzzi).toBe(true);
    expect(f.sort).toBe('newest');
    expect(parseHomeFacets(new URLSearchParams('type=apartments')).kind).toBe('apartments');
    expect(activeFacetCount(f, 8)).toBe(5);
  });

  it('matches kind, bedrooms, sleeps and features', () => {
    const base = parseHomeFacets(new URLSearchParams());
    expect(matchesFacets(heated, { ...base, kind: 'houses' }, 0, ctx)).toBe(true);
    expect(matchesFacets(flat, { ...base, kind: 'houses' }, 0, ctx)).toBe(false);
    expect(matchesFacets(flat, { ...base, features: { ...base.features, jacuzzi: true } }, 0, ctx)).toBe(true);
    expect(matchesFacets(heated, { ...base, features: { ...base.features, heatedPool: true } }, 0, ctx)).toBe(true);
    expect(matchesFacets(flat, base, 8, ctx)).toBe(false);
    expect(matchesFacets(heated, { ...base, bedrooms: '1-2' }, 0, ctx)).toBe(false);
  });

  it('counts what each option would leave, given the rest', () => {
    const base = parseHomeFacets(new URLSearchParams('seaView=1'));
    const c = countFacetOptions([heated, flat], base, 0, ctx);
    expect(c.kind).toEqual({ all: 1, houses: 1, apartments: 0 });
    expect(c.features.pets).toBe(1);
    expect(c.sleeps[16]).toBe(0);
    expect(c.bedrooms['5-6']).toBe(1);
  });
});

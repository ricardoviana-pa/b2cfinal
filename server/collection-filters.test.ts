import { describe, expect, it } from 'vitest';
import { matchesCollection } from '../client/src/lib/collectionFilters';
describe('collection membership', () => {
  it('uses the actual pet policy, not an incidental mention', () => {
    const def = { slug: 'pet-friendly-villas', filter: { type: 'amenity' } };
    expect(matchesCollection({ petsAllowed: true }, def)).toBe(true);
    expect(matchesCollection({ petsAllowed: false, amenities: { other: ['Pet friendly neighbourhood'] } }, def)).toBe(false);
  });
  it('does not mistake a pool table or view for a pool', () => {
    const def = { slug: 'villas-with-private-pool', filter: { type: 'amenity' }, excludeApartments: true };
    expect(matchesCollection({ amenities: { leisure: ['Pool table', 'Pool view'] } }, def)).toBe(false);
    expect(matchesCollection({ amenities: { leisure: ['Private swimming pool'] } }, def)).toBe(true);
    expect(matchesCollection({ propertyType: 'Apartment', amenities: { leisure: ['Pool'] } }, def)).toBe(false);
  });
  it('requires explicit pool privacy or a reviewed listing with a still-present pool', () => {
    const def = { slug: 'villas-with-private-pool', filter: { type: 'privatePool', verifiedSlugs: ['reviewed-villa'] }, onlyHouses: true, excludeApartments: true };
    const home = (slug: string, a: string[], propertyType = 'Villa') => ({ slug, propertyType, amenities: { property: a } });
    expect(matchesCollection(home('private-villa', ['Private pool']), def)).toBe(true);
    expect(matchesCollection(home('private-and-shared', ['Private swimming pool', 'Communal pool']), def)).toBe(true);
    expect(matchesCollection(home('generic-villa', ['Outdoor pool']), def)).toBe(false);
    expect(matchesCollection(home('shared-villa', ['Communal pool']), def)).toBe(false);
    expect(matchesCollection(home('reviewed-villa', ['Outdoor pool']), def)).toBe(true);
    expect(matchesCollection(home('reviewed-villa', ['Outdoor pool', 'Shared pool']), def)).toBe(false);
    expect(matchesCollection(home('reviewed-villa', ['Pool table']), def)).toBe(false);
    expect(matchesCollection(home('reviewed-villa', ['Garden']), def)).toBe(false);
    expect(matchesCollection(home('private-studio', ['Private pool'], 'Studio'), def)).toBe(false);
    expect(matchesCollection(home('private-apartment', ['Private pool'], 'Apartment'), def)).toBe(false);
  });
  it('selects only homes with an actual jacuzzi or hot tub amenity', () => {
    const def = { slug: 'villas-with-jacuzzi', filter: { type: 'jacuzzi' } };
    expect(matchesCollection({ amenities: { property: ['Hot tub'] } }, def)).toBe(true);
    expect(matchesCollection({ amenities: { property: ['Shared jacuzzi'] } }, def)).toBe(true);
    expect(matchesCollection({ amenities: { property: ['Hot tub nearby'] } }, def)).toBe(false);
    expect(matchesCollection({ amenities: { property: ['Spa', 'No jacuzzi'] } }, def)).toBe(false);
  });
  it('requires beach proximity/access and verified coastal context, not equipment or a river beach', () => {
    const def = { slug: 'beach-villas', filter: { type: 'coastalBeach', verifiedSlugs: ['reviewed-coastal-home'] } };
    const home = (slug: string, a: string[]) => ({ slug, amenities: { property: a } });
    expect(matchesCollection(home('reviewed-coastal-home', ['Beach access']), def)).toBe(true);
    expect(matchesCollection(home('new-ocean-home', ['Beach View', 'Ocean view']), def)).toBe(true);
    expect(matchesCollection(home('new-coastal-home', ['Beach', 'Near the ocean']), def)).toBe(true);
    expect(matchesCollection(home('river-only', ['Beach Front', 'Beach access', 'River view']), def)).toBe(false);
    expect(matchesCollection(home('reviewed-coastal-home', ['Beach essentials']), def)).toBe(false);
    expect(matchesCollection(home('equipment-only', ['Beach essentials', 'Sea view']), def)).toBe(false);
    expect(matchesCollection(home('ocean-view-only', ['Sea view']), def)).toBe(false);
    expect(matchesCollection(home('unreviewed', ['Beach']), def)).toBe(false);
  });
  it('matches group size at the advertised threshold', () => {
    const def = { slug: 'large-group-villas', filter: { type: 'minGuests', min: 12 } };
    expect(matchesCollection({ maxGuests: 11 }, def)).toBe(false);
    expect(matchesCollection({ maxGuests: 12 }, def)).toBe(true);
  });
});

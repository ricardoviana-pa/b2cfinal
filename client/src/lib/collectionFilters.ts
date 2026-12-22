import { hasSwimmingPool } from './homeSearch';
export interface CollectionFilter {
  slug: string;
  filter: { type: string; pattern?: string; min?: number; verifiedSlugs?: string[]; requiresPool?: boolean };
  onlyHouses?: boolean;
  excludeApartments?: boolean;
}
export function matchesCollection(p: Record<string, any>, def: CollectionFilter): boolean {
  if (def.onlyHouses && !['Villa', 'House'].includes(p.propertyType)) return false;
  if (def.excludeApartments && p.propertyType === 'Apartment') return false;
  const amenities = Object.values(p.amenities ?? {}).flatMap(v => Array.isArray(v) ? v.filter(x => typeof x === 'string') : []) as string[];
  if (def.slug === 'pet-friendly-villas') return p.petsAllowed === true;
  if (def.slug === 'villas-with-private-pool') return hasSwimmingPool(amenities);
  if (def.filter.type === 'minGuests') return (p.maxGuests ?? 0) >= (def.filter.min ?? 0);
  if (def.filter.type === 'seaView') {
    // A beach can be beside a river. Explicit sea/ocean views or a reviewed
    // coastal listing are required; do not infer sea view from Beach Front.
    return amenities.some(a => /^(?:sea|ocean) view$/i.test(a.trim()))
      || !!def.filter.verifiedSlugs?.includes(p.slug);
  }
  if (def.filter.type === 'exactBedrooms') return p.bedrooms === def.filter.min;
  if (def.filter.type === 'minBedrooms') return (p.bedrooms ?? 0) >= (def.filter.min ?? 0);
  // A generic gym/tennis amenity can be shared. Only reviewed whole-home
  // listings may claim private access, and the amenity must still exist.
  if (def.filter.type === 'verifiedAmenity') {
    return !!def.filter.verifiedSlugs?.includes(p.slug) && !!def.filter.pattern
      && amenities.some(a => new RegExp(def.filter.pattern!, 'i').test(a))
      && (!def.filter.requiresPool || hasSwimmingPool(amenities.filter(a => !/shared|communal/i.test(a))));
  }
  if (def.filter.type === 'amenity' && def.filter.pattern) return amenities.some(a => new RegExp(def.filter.pattern!, 'i').test(a));
  return false;
}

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
  if (def.slug === 'villas-with-private-pool') {
    // Explicit private pool amenities, or a whole-home listing whose published
    // description confirmed privacy. Generic pool amenities alone are insufficient.
    // A subsequently shared/communal pool must not remain eligible by allowlist.
    return amenities.some(a => /^private (?:swimming |plunge )?pool$/i.test(a.trim()))
      || (!!def.filter.verifiedSlugs?.includes(p.slug)
        && hasSwimmingPool(amenities)
        && !amenities.some(a => /\bpool\b/i.test(a) && /\b(shared|communal)\b/i.test(a)));
  }
  if (def.filter.type === 'jacuzzi') {
    // Match an actual listed hot tub, not an incidental reference or proximity.
    return amenities.some(a => /^(?:(?:private|shared|communal|outdoor|indoor|heated)\s+)*(?:jacuzzi|hot tub)$/i.test(a.trim()));
  }
  if (def.filter.type === 'coastalBeach') {
    // Beach essentials are equipment, not proximity. A beach may be on a
    // river, so require a reviewed coastal home or explicit sea/ocean evidence.
    const beach = amenities.some(a => /^(?:beach(?:\s+(?:access|front|view))?|beachfront)$/i.test(a.trim()));
    const coastal = amenities.some(a => /^(?:(?:sea|ocean) view|near (?:the )?(?:sea|ocean)|(?:sea|ocean)front)$/i.test(a.trim()));
    return beach && (coastal || !!def.filter.verifiedSlugs?.includes(p.slug));
  }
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

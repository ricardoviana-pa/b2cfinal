import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Property, FilterDestination, SortOption } from "./types";
import { galleryRank, partnerLeadPosition } from "@/config/propertyOrder";
import { isPartnerHome } from "@shared/partnerHome";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Turn a locality name into a URL-friendly slug, e.g. "Viana do Castelo" → "viana-do-castelo" */
export function slugifyLocality(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Destination slug → display name for grouping */
const DEST_DISPLAY: Record<string, string> = {
  minho: 'Minho Coast',
  porto: 'Porto & Douro',
  lisbon: 'Lisbon',
  alentejo: 'Alentejo',
  algarve: 'Algarve',
};

/** Destination display order */
const DEST_ORDER = ['minho', 'porto', 'lisbon', 'alentejo', 'algarve'];

export interface LocalityGroup {
  destination: string;
  destinationLabel: string;
  localities: { label: string; value: string }[];
}

/** Extract unique localities grouped by destination region, sorted alphabetically within each group */
export function getGroupedLocalities(properties: Property[]): LocalityGroup[] {
  const groups = new Map<string, Map<string, string>>();
  for (const p of properties) {
    if (p.isActive && p.locality) {
      const slug = slugifyLocality(p.locality);
      if (!groups.has(p.destination)) groups.set(p.destination, new Map());
      const destMap = groups.get(p.destination)!;
      if (!destMap.has(slug)) destMap.set(slug, p.locality);
    }
  }
  return DEST_ORDER
    .filter(d => groups.has(d))
    .map(d => ({
      destination: d,
      destinationLabel: DEST_DISPLAY[d] || d,
      localities: Array.from(groups.get(d)!.entries())
        .sort((a, b) => a[1].localeCompare(b[1], 'pt'))
        .map(([value, label]) => ({ label, value })),
    }));
}

/** Flat list (kept for backwards compat) */
export function getUniqueLocalities(properties: Property[]): { label: string; value: string }[] {
  const map = new Map<string, string>();
  for (const p of properties) {
    if (p.isActive && p.locality) {
      const slug = slugifyLocality(p.locality);
      if (!map.has(slug)) map.set(slug, p.locality);
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => a[1].localeCompare(b[1], 'pt'))
    .map(([value, label]) => ({ label, value }));
}

export function formatPrice(price: number): string {
  return `€${price.toLocaleString()}`;
}

export function formatWhatsAppUrl(message: string): string {
  return `https://wa.me/351927161771?text=${encodeURIComponent(message)}`;
}

export function filterProperties(
  properties: Property[],
  occasion: string,
  destination: FilterDestination,
  bedrooms?: string,
  price?: string,
  style?: string,
  tier?: string,
  location?: string,
): Property[] {
  let filtered = properties.filter(p => p.isActive);

  if (location && location !== 'all') {
    const slug = location.toLowerCase();
    filtered = filtered.filter(p => slugifyLocality(p.locality) === slug);
  } else if (destination !== 'all') {
    filtered = filtered.filter(p => p.destination === destination);
  }

  if (occasion && occasion !== 'all') {
    filtered = filtered.filter(p => p.occasions.includes(occasion));
  }

  if (tier && tier !== 'all') {
    filtered = filtered.filter(p => p.tier === tier);
  }

  if (bedrooms) {
    if (bedrooms === '1-2') filtered = filtered.filter(p => p.bedrooms >= 1 && p.bedrooms <= 2);
    else if (bedrooms === '3-4') filtered = filtered.filter(p => p.bedrooms >= 3 && p.bedrooms <= 4);
    else if (bedrooms === '5-6') filtered = filtered.filter(p => p.bedrooms >= 5 && p.bedrooms <= 6);
    else if (bedrooms === '7+') filtered = filtered.filter(p => p.bedrooms >= 7);
  }

  if (price) {
    if (price === 'under-200') filtered = filtered.filter(p => p.priceFrom < 200);
    else if (price === '200-400') filtered = filtered.filter(p => p.priceFrom >= 200 && p.priceFrom <= 400);
    else if (price === '400-600') filtered = filtered.filter(p => p.priceFrom >= 400 && p.priceFrom <= 600);
    else if (price === '600+') filtered = filtered.filter(p => p.priceFrom >= 600);
  }

  if (style) {
    filtered = filtered.filter(p => p.style.toLowerCase() === style.toLowerCase());
  }

  return filtered;
}

/** Apartments are the lower tier of the catalogue: they list after every house and villa. */
export function isApartment(p: Pick<Property, 'propertyType'>): boolean {
  return (p.propertyType || '') === 'Apartment';
}

export function sortProperties(properties: Property[], sort: SortOption): Property[] {
  const sorted = [...properties];
  switch (sort) {
    case 'recommended': {
      // Curated top + secondary (sortOrder). Lead picks come from
      // CURATED_PROPERTY_ORDER (an explicit guestyId array); anything not in
      // it falls through to the default sortOrder ranking, and the homes in
      // PINNED_LAST_GUESTY_IDS close the order behind both — stable and
      // deterministic so the grid doesn't reshuffle between renders.
      // Partner homes open the order, ahead of every home of ours (Ricardo,
      // 3 dez 2026), in PARTNER_LEAD_ORDER; negative ranks keep them in front.
      const rank = (p: Property) => isPartnerHome(p)
        ? partnerLeadPosition(p.slug) - 1_000_000
        : galleryRank(p.guestyId);
      const ranked = sorted.sort((a, b) => {
        const pa = rank(a);
        const pb = rank(b);
        if (pa !== pb) return pa - pb; // both curated → array order; one curated → curated first
        return (a.sortOrder ?? 0) - (b.sortOrder ?? 0); // secondary
      });
      // Houses and villas first, apartments at the end, each group keeping
      // its curated order (Ricardo, 26 Sep 2026).
      return ranked.filter((p) => !isApartment(p)).concat(ranked.filter(isApartment));
    }
    case 'price-asc': return sorted.sort((a, b) => a.priceFrom - b.priceFrom);
    case 'price-desc': return sorted.sort((a, b) => b.priceFrom - a.priceFrom);
    case 'newest': return sorted.filter(p => p.tier === 'new').concat(sorted.filter(p => p.tier !== 'new'));
    default: return sorted;
  }
}

/* ==========================================================================
   GROUP QUOTES — what a multi-unit card says for a dated search.

   The listing shows one card per property, carrying the whole-property
   listing's quote. Guesty blocks that listing whenever any one unit is
   booked, so the card used to fall under "Unavailable for selected dates"
   while the other units were still free — and, the units having no card of
   their own, nothing in the search said so.

   For each group whose whole-property listing is taken: the card carries the
   quote of the cheapest free unit that fits the party (it already reads
   "from …" on a group), and the count of what is actually free.
   ========================================================================== */

import { PROPERTY_GROUPS } from '@/config/propertyGroups';

interface QuoteLike {
  total: number;
  available?: boolean;
  source?: string;
}

interface HomeLike {
  slug: string;
  guestyId?: string | null;
  maxGuests?: number | null;
  isActive?: boolean | null;
}

/** A price Guesty confirmed for these dates (not an estimate from base rates). */
function isFree<Q extends QuoteLike>(q: Q | null | undefined): q is Q {
  return !!q && q.available !== false && q.total > 0 && (q.source === 'live' || q.source === 'cached');
}

export interface GroupSearchQuotes<Q> {
  /** `quotes`, with a taken whole-property listing standing on its cheapest free unit. */
  quotes: Record<string, Q | null>;
  /** Per parent slug: how many of the group's options (whole property and
   *  units) are free for the search. Only for groups Guesty answered about. */
  freeOptions: Record<string, number>;
}

export function groupSearchQuotes<Q extends QuoteLike>(
  quotes: Record<string, Q | null>,
  homes: HomeLike[],
  /** The party searched for; 0 when the search names none. */
  guests: number,
): GroupSearchQuotes<Q> {
  if (Object.keys(quotes).length === 0) return { quotes, freeOptions: {} };
  const byId = new Map<string, HomeLike>();
  for (const h of homes) if (h.guestyId && h.isActive !== false) byId.set(h.guestyId, h);

  let out = quotes;
  const freeOptions: Record<string, number> = {};
  for (const group of PROPERTY_GROUPS) {
    const parent = byId.get(group.parentGuestyId);
    if (!parent) continue;
    const parentQuote = quotes[parent.slug];
    const units = group.unitGuestyIds
      .filter((id) => id !== group.parentGuestyId)
      .map((id) => byId.get(id))
      .filter((h): h is HomeLike => !!h);
    const freeUnits = units
      .filter((u) => !guests || !u.maxGuests || u.maxGuests >= guests)
      .map((u) => quotes[u.slug])
      .filter(isFree);
    // No answer about the group at all (quotes still loading, or the batch
    // fell back to base rates): leave the card as it is.
    if (!parentQuote && freeUnits.length === 0) continue;
    freeOptions[parent.slug] = (isFree(parentQuote) ? 1 : 0) + freeUnits.length;
    if (parentQuote && parentQuote.available === false && freeUnits.length > 0) {
      const cheapest = freeUnits.reduce((a, b) => (b.total < a.total ? b : a));
      if (out === quotes) out = { ...quotes };
      out[parent.slug] = cheapest;
    }
  }
  return { quotes: out, freeOptions };
}

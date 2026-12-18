/**
 * Multi-unit property groups (Task 3 — booking.com-style grouping).
 *
 * Some physical properties (Fountain Retreat, Watermill, …) are sold as
 * multiple Guesty listings — one per bookable unit plus one for the whole
 * property. On the PLP we want to show ONE card per property; the PDP of
 * the parent listing then exposes every unit with its own gallery, specs,
 * and live quote.
 *
 * Manual map (Caso B). The Guesty Open API doesn't reliably surface a
 * parent/child relationship across all tenants, so we curate the groups
 * here. Add the audit script (scripts/multiunit-investigate.ts) if you
 * need to verify whether Guesty has started exposing complexId/etc.
 *
 * Update rule: when the cowork creates or removes a unit in Guesty, the
 * corresponding listing here must be updated. The configured guestyIds
 * are the canonical reference.
 */

export interface PropertyGroup {
  /** Display name on the PLP group card. */
  name: string;
  /** Guesty listing id of the "parent" — the whole-property listing whose
   *  slug becomes the group PDP URL. Must be the first entry in unitGuestyIds. */
  parentGuestyId: string;
  /** Slug of the parent's page — the link a unit's page gives to the whole
   *  property. Checked against the catalogue in property-groups.test.ts. */
  parentSlug: string;
  /** All units in display order. Includes the parent. */
  unitGuestyIds: string[];
  /** Standing notices shown in full view (never behind "Read more") on the
   *  page of every listing in the group. Keep this AFTER unitGuestyIds:
   *  scripts/meta-catalog.mjs reads this file with a regex. */
  notices?: PropertyNoticeKey[];
}

/** thirdPartyEvents: the estate also hosts events run by others (the
 *  owner's wording, already in the listing text in every language but
 *  English, and only under "Read more"). */
export type PropertyNoticeKey = 'thirdPartyEvents';

export const PROPERTY_GROUPS: PropertyGroup[] = [
  {
    name: 'Fountain Retreat',
    parentGuestyId: '6965339dbf04fe0013743e2d', // Fountain Retreat I Pool & Sports Escape (12br)
    parentSlug: 'fountain-retreat-i-pool-sports-escape-743e2d',
    unitGuestyIds: [
      '6965339dbf04fe0013743e2d', // parent — whole property
      '6965339bbf04fe0013743cd8', // Senhorial House with Jacuzzi (7br)
      '69653398bf04fe0013743b98', // Roses House (2br)
      '6965339404b96f00147f571a', // Buganvílias House (1br)
      '69653394ecf7490014ed2ed9', // Fountain Cottage (1br)
      '696533a0ecf7490014ed31d5', // Garden House (1br)
    ],
  },
  {
    name: 'Lima River Houses',
    parentGuestyId: '6965335cbf04fe00137431cb', // Lima River Houses by Portugal Active (8br)
    parentSlug: 'lima-river-houses-by-portugal-active-7431cb',
    unitGuestyIds: [
      '6965335cbf04fe00137431cb', // parent
      '696533714b583900135cef22', // S. Salvador House (6br)
      '696533616cff760015e28802', // S. Silvestre House (2br)
    ],
  },
  {
    name: 'Quinta de Parada do Vez',
    parentGuestyId: '696533d34b583900135cfd96', // Luxury and Nature Retreat (9br)
    parentSlug: 'luxury-and-nature-retreat-w-pool-jacuzzi-bbq-5cfd96',
    unitGuestyIds: [
      '696533d34b583900135cfd96', // parent — whole estate: manor + villa (9br)
      '696533d64b583900135d00cc', // The Luxury Manor (7br) — the manor house alone
      '696533d8753fb0001424b10d', // Nature Villa, ex The Nature Princess (2br)
    ],
    // The manor was a card of its own until Dec 2026, and the group listed
    // only "whole estate + villa": a guest who booked the manor read the
    // whole-estate card (then titled "Solar do Vez", i.e. "the manor") as
    // what they had bought. All three options now sit together.
    notices: ['thirdPartyEvents'],
  },
  {
    name: 'Riverside Watermill',
    parentGuestyId: '69c415ceab80a8001247452c', // Historic Riverfront Watermill (9br)
    parentSlug: 'historic-riverfront-watermill-private-beach-access-47452c',
    unitGuestyIds: [
      '69c415ceab80a8001247452c', // parent
      '69c415701b964f00157188ad', // Riverside Watermill House (4br)
      '69c418871eabf900141bed48', // U2 Loft at the Riverside Watermill (9br)
      '69c415701b964f00157188b5', // River Beach Suite · Joe Cocker (2br)
      '69c415701b964f00157188bd', // River Beach Loft · Bob Dylan (1br)
    ],
  },
  // The three below were whole-property and unit listings sold as separate
  // cards until Dec 2026 (the units came into Guesty after the groups were
  // curated). Names are the ones the whole-property pages already carried.
  {
    name: 'Beach Farm',
    parentGuestyId: '69653354109993001383ef5f', // Carreço Beach Farm (7br) — the whole estate
    parentSlug: 'beach-farm-pool-and-jacuzzi-with-sea-view-83ef5f',
    unitGuestyIds: [
      '69653354109993001383ef5f', // parent — whole estate (7br)
      '6ab5490094dc7d0012deaf9b', // Farmhouse at Carreço Beach Farm (5br) — the farmhouse alone
    ],
  },
  {
    name: 'Nature Hill Duo',
    parentGuestyId: '69653335bf04fe0013742743', // Nature Hill Duo (8br) — every house
    parentSlug: 'portugal-active-nature-hill-duo-10-min-beach-742743',
    unitGuestyIds: [
      '69653335bf04fe0013742743', // parent — every house (8br)
      '6aa7db4f41acf8000fde5087', // Nature Hill 1 (3br)
      '6aa92951957eb000118fb1f8', // Nature Hill 2 (3br)
    ],
  },
  {
    name: 'Quinta da Teimosa',
    parentGuestyId: '6aabba70fb0419001219e9a3', // Quinta da Teimosa (3br) — the three apartments
    parentSlug: 'quinta-da-teimosa-by-portugal-active-19e9a3',
    unitGuestyIds: [
      '6aabba70fb0419001219e9a3', // parent — the three apartments (3br)
      '6ae9cad1bc90c400632385b4', // Mountain House (1br)
      '6aea178a27ee7a007329b59d', // Puddle House (1br)
      '6aeb0c8885edf50014362275', // Vineyard House (1br)
    ],
  },
];

const parentGuestyIds = new Set(PROPERTY_GROUPS.map((g) => g.parentGuestyId));

const childToParent = new Map<string, string>();
const parentToGroup = new Map<string, PropertyGroup>();
const childToGroup = new Map<string, PropertyGroup>();
for (const g of PROPERTY_GROUPS) {
  parentToGroup.set(g.parentGuestyId, g);
  for (const u of g.unitGuestyIds) {
    if (u !== g.parentGuestyId) {
      childToParent.set(u, g.parentGuestyId);
      childToGroup.set(u, g);
    }
  }
}

/** True when this Guesty id is a CHILD unit of a group (not its parent).
 *  PLP should hide these — they show up inside the parent's PDP. */
export function isChildUnit(guestyId: string | undefined): boolean {
  return !!guestyId && childToParent.has(guestyId);
}

/** True when this Guesty id is the parent of a group. The PLP should
 *  render its card with the group treatment ("X units"); its PDP gets
 *  the Units section. */
export function isGroupParent(guestyId: string | undefined): boolean {
  return !!guestyId && parentGuestyIds.has(guestyId);
}

/** Returns the group whose parent has this guestyId, or null. */
export function getGroupByParentGuestyId(guestyId: string | undefined): PropertyGroup | null {
  if (!guestyId) return null;
  return parentToGroup.get(guestyId) ?? null;
}

/** Number of units in the group whose parent has this id, or 1 if not a group. */
export function getGroupUnitCount(guestyId: string | undefined): number {
  return getGroupByParentGuestyId(guestyId)?.unitGuestyIds.length ?? 1;
}

/** The group this listing is a CHILD unit of (one house of a larger
 *  property), or null — null for the parent too: the parent IS the whole. */
export function getGroupOfChildUnit(guestyId: string | undefined | null): PropertyGroup | null {
  if (!guestyId) return null;
  return childToGroup.get(guestyId) ?? null;
}

/** The group this listing belongs to, as its parent or as one of its units. */
export function getGroupOfListing(guestyId: string | undefined | null): PropertyGroup | null {
  if (!guestyId) return null;
  return parentToGroup.get(guestyId) ?? childToGroup.get(guestyId) ?? null;
}

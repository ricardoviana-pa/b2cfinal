/**
 * Curated property ordering for the PLP.
 *
 * The "Recommended" sort places these listings in the exact order below,
 * then falls back to the standard secondary rule (sortOrder asc) for
 * anything not on the list. This is also the default sort on the PLP
 * when the user hasn't picked dates AND is the tie-breaker that
 * overrides the random / live-price ranking that the date-driven
 * available bucket would otherwise produce.
 *
 * Source of truth: ranking-casas-portugalactive.json (commercial team).
 * Each entry maps the rank → Guesty listingId. For multi-unit groups
 * (Watermill, Lima River, Fountain, Quinta de Parada) we use the PARENT
 * id from PROPERTY_GROUPS — the group card represents the whole cluster
 * on the PLP, so ranking the parent ranks the whole cluster.
 *
 * To reorder: edit the array, commit, push. No deploy beyond Render's
 * usual auto-rebuild — the PLP picks up the new order on the next
 * page load.
 *
 * To remove a property from the curated tier: delete its line — it
 * falls to the secondary sort rule like everything else.
 */

export const CURATED_PROPERTY_ORDER: string[] = [
  '6a2ad70638d6620013badaef', // # 1 Carcavelos House by Portugal Active
  '69e7350685a8b000124854c5', // # 2 Alvarinho Villa 5 Suites & Heated Pool
  '696533722def930014e914e2', // # 3 Abreu Retreat Palace - Luxury, Elegance & Leisure
  '69c415ceab80a8001247452c', // # 4 Azenha do Tio Luis - Riverside Watermill (multi-unit)
  '6965335cbf04fe00137431cb', // # 5 Lima River Houses (multi-unit)
  '69c567ad7f6873000e9a3c37', // # 6 Alentejo Rural Farmhouse with Pool and Total Privacy
  '696533abf142270014026fa9', // # 7 Stars View by Portugal Active
  '69653354109993001383ef5f', // # 8 Beach Farm - Pool and Jacuzzi with Sea View
  // Eben Lodge is a showcase home ("price on request", no online booking):
  // it stays in the first screen of the listing for the brand, below the
  // homes a guest can book (Ricardo, 14 nov 2026; it was #2).
  '696533466d209c001510ecfe', // # 9 Eben Lodge (show off)
  '69653335bf04fe0013742743', // #10 Nature Hill Duo - 10 min Beach
  '6965330b6d209c001510dd49', // #11 Atlantic Lodge - SEA VIEW - Premium
  '696533284b583900135ceb91', // #12 Sunset Beach Lodge - Heated Pool
  '696533d64b583900135d00cc', // #13 The Luxury Manor — since Dec 2026 a unit of the Quinta de Parada group: no card of its own, this line is inert (the group ranks at #20)
  '6965330729bb8c00141e8cd6', // #14 Habito's Lodge - 5min Beach & Town
  '6965331fec80690013738c68', // #15 Villa Aura - Sauna, Gym, 5min Beach & City
  '6a4297f706510a0014f79dd1', // #16 Sunrise Escape with Pool by Portugal Active
  '6a50d66857c8010015595ad0', // #17 Agra Country House with Pool by Portugal Active
  '6a7079007df813008d013634', // #18 7 Suites & Pool, Geres Gateway (Vieira do Minho)
  '69653365bf04fe0013743511', // #19 Sao Juliao Retreat - Pool, Jacuzzi & Garden
  '696533d34b583900135cfd96', // #20 Luxury and Nature Retreat w/pool, jacuzzi & BBQ (Quinta de Parada parent)
  '6965334abf04fe0013742da8', // #21 Montaria Lodge by Portugal Active
  '6965332327950e001416f0b2', // #22 Cabedelo Beach Lodge - Heated Pool
  '696533aaf142270014026d70', // #23 Skyline Retreat with pool
  '69653381bf04fe00137437cd', // #24 Stone by the Sea - Mountain & Beach Retreat w/Pool
  '696533494b9b64001401b62e', // #25 Portugal Active Oliveira's Farm
  '6a3549e5edd13800142415e0', // #26 Canopy House by Portugal Active - Heated Pool
  '696533b2e44e1a0015bb2b42', // #27 Rose Dream Boat by Portugal Active
  '6970af61638a8a0015eaa850', // #28 Moledo Front Beach w/Sunset Views and Pool
  '6965339dbf04fe0013743e2d', // #29 Fountain Retreat - Quinta da Fonte (multi-unit)
  '69dfa9cead7c9c0014cb71c9', // #30 Dunes Beach House with Ocean Views
  '6a312c59a705e1001327708c', // #31 Sunset Cliffs with Ocean View
  '69653390ecf7490014ed2d6c', // #32 Lighthouse View by Portugal Active
  '69b3f4234aafb300134e52a9', // #33 Madorra House - Heated Pool
  '69e7552df2f71100122bbb35', // #34 Lumina Duplex by Portugal Active
  '696533266dec35001492fdbb', // #35 Portugal Active BlueGreen Beach Apartment
  '6965338ed1c09900156e8502', // #36 Calejo House Pool & Sports & Grill Retreat
  '696533814b9b64001401c7b8', // #37 Salty Escape by Portugal Active
  '696533d8753fb0001424b10d', // #38 The Nature Princess by Portugal Active
  '696533762def930014e917bf', // #39 Seabreeze Duplex Beach & Terrace
  '696533616cff760015e28965', // #40 Tide Terrace Duplex - Sea Escape
  '6965338a753fb0001424acf6', // #41 Blue Tile Hideaway by Portugal Active
  '696532fa6d209c001510d5ee', // #42 Ocean view Cabedelo Beach Duplex
  '6a341163c50f210012f12b80', // #43 Douro Garden by Portugal Active
  '696533b7bf04fe00137440f8', // #44 Heritage Loft in the Cradle of Portugal
  '6a0359b4e343150013abc14d', // #45 Atlas Hideway by Portugal Active
  '69653388753fb0001424abad', // #46 Invictus Escape Jacuzzi & Charm in the City
  '696533794b583900135cf0fc', // #47 Yellow Breeze Apartment
  '696532eee44e1a0015bb2460', // #48 Portugal Active Beach Flat
  '6965338cecf7490014ed2c2d', // #49 Framed Corner by Portugal Active
  '6965338554dbb5001568a505', // #50 Classic Meets Modern Downtown Balcony Retreat
  '696533752def930014e9167c', // #51 Seaside Urban Retreat 5min to Esposende Beach
  '696532f3753fb0001424a570', // #53 Countryside House near the Beach and City
  '6965332c6d209c001510e1c1', // #54 Slow Living Countryside House
  '696533af4fe6a100145fecb6', // #55 White Charm by the Sea
  '69ca869e5b0a0500158b7d5a', // #56 River View by Portugal Active
  '6965333104b96f00147f5428', // #57 Portugal Active Bandeira Retreat
  '696533794fe6a100145fe4bf', // #58 Ocean Bliss - Beach & BBQ Apartment
  '6965335df1c3a8001597c8e4', // #59 Divine Waves Duplex by Portugal Active
  '6965337d2def930014e919c6', // #60 Urban Reflections by Portugal Active
  // #62 Portugal Active Encosta House — guestyId unknown (not in current Guesty
  //     catalogue). Add the id here when the listing is back active/listed.
];

/**
 * Homes that are listed, but close the default gallery order — behind the
 * curated picks AND behind everything that is on no curated list at all
 * (Ricardo, 21 Oct 2026: Shoreline Escape and Coastal Horizon came back to
 * the site, at the end).
 *
 * This lives here rather than as a high `sortOrder` on the property, because
 * the Guesty sync rewrites sortOrder to 0 on every run (guesty-sync.ts).
 *
 * Apartments are grouped after houses in the gallery, so a pinned home closes
 * its own block: Shoreline is an Apartment and is the very last card;
 * Coastal is a House and closes the houses.
 */
export const PINNED_LAST_GUESTY_IDS = new Set<string>([
  '696533cf4b583900135cfb02', // Shoreline Escape by Portugal Active
  '696533d2ec19770014fd1b52', // Coastal Horizon by Portugal Active
]);

const positionByGuestyId = new Map<string, number>(
  CURATED_PROPERTY_ORDER.map((id, i) => [id, i]),
);

/** Position in the curated list (lower = higher up), or +Infinity if not curated. */
export function curatedPosition(guestyId: string | undefined): number {
  if (!guestyId) return Number.POSITIVE_INFINITY;
  const p = positionByGuestyId.get(guestyId);
  return p === undefined ? Number.POSITIVE_INFINITY : p;
}

/**
 * Rank of our own homes in the default ("Recommended") gallery order (partner
 * homes come before all of them, see PARTNER_LEAD_ORDER): curated picks first in
 * array order, then everything uncurated, then the pinned-last homes.
 */
const UNCURATED_RANK = Number.MAX_SAFE_INTEGER;
export function galleryRank(guestyId: string | undefined): number {
  if (guestyId && PINNED_LAST_GUESTY_IDS.has(guestyId)) return Number.POSITIVE_INFINITY;
  const p = curatedPosition(guestyId);
  return p === Number.POSITIVE_INFINITY ? UNCURATED_RANK : p;
}

/** True when this Guesty id is in the curated top list. */
export function isCurated(guestyId: string | undefined): boolean {
  return !!guestyId && positionByGuestyId.has(guestyId);
}

/**
 * Partner homes open the default ("Recommended") order of the listing, ahead
 * of our own curated homes (Ricardo, 3 dez 2026: they are the strongest
 * homes on the site and set the tone on arrival).
 *
 * Entries are slugs (partner homes have no Guesty listing). The first six
 * are the partner homes of the homepage strip, in the same order; the rest
 * alternate regions (Algarve, Lisbon, Comporta, Douro), the higher "from"
 * price first inside each region. The homes that had no "from" price in
 * production on 3 dez 2026 close the partner block. A partner home that is
 * not on this list still comes before our own homes, after the listed ones.
 *
 * To reorder: edit the array, commit, push.
 */
export const PARTNER_LEAD_ORDER: string[] = [
  'albufeira-6-bedroom-villa-tennis-court', // Albufeira Tennis Villa (algarve)
  'amarante-6-bedroom-heritage-villa-river-view', // Amarante River-View Heritage Villa (douro)
  'estoril-8-bedroom-beachfront-villa', // Estoril Beachfront Villa (lisbon)
  'comporta-carvalhal-4-bedroom-villa-heated-pool', // Carvalhal Contemporary Villa (alentejo)
  'burgau-5-bedroom-clifftop-villa-sea-view', // Burgau Clifftop Villa (algarve)
  'douro-6-bedroom-riverfront-villa-vineyard', // Douro Riverfront Vineyard Villa (douro)
  'carvoeiro-6-bedroom-estate-tennis-court', // Carvoeiro Private Estate (algarve)
  'sintra-5-bedroom-villa-heated-pool-sauna', // Sintra Hills Sauna Villa (lisbon)
  'comporta-5-bedroom-villa-ocean-view', // Comporta Ocean-View Villa (alentejo)
  'douro-8-bedroom-riverbank-villa-private-dock', // Douro Private-Dock Villa (douro)
  'quinta-do-lago-8-bedroom-golf-villa-indoor-pool', // Quinta do Lago Golf Villa (algarve)
  'lisbon-marvila-5-bedroom-loft-private-pool', // Lisbon Loft with Private Pool (lisbon)
  'comporta-pego-4-bedroom-villa-heated-pool', // Praia do Pego Minimalist Villa (alentejo)
  'douro-9-bedroom-farmhouse-indoor-pool', // Douro Indoor-Pool Farmhouse (douro)
  'porches-5-bedroom-contemporary-villa-sea-view', // Porches Sea-View Modern Villa (algarve)
  'sintra-colares-7-bedroom-villa-tennis-indoor-pool', // Colares Beach-Access Villa (lisbon)
  'comporta-5-bedroom-villa-tennis-court', // Comporta Private-Tennis Villa (alentejo)
  'douro-7-bedroom-villa-sleeps-18-spa', // Douro Spa Villa for 18 (douro)
  'vilamoura-8-bedroom-garden-villa', // Vilamoura Garden Villa for 16 (algarve)
  'cascais-guincho-6-bedroom-villa-ocean-view', // Guincho Ocean-View Villa (lisbon)
  'comporta-5-bedroom-villa-heated-pool-pines', // Comporta Pine-Forest Villa (alentejo)
  'douro-6-bedroom-quinta-vineyard-heated-pool', // Douro Hilltop Vineyard Quinta (douro)
  'porches-8-bedroom-oceanfront-villa', // Porches Oceanfront Villa (algarve)
  'lisbon-3-bedroom-villa-heated-pool-garden', // Lisbon Pool & Garden Villa (lisbon)
  'pinhao-6-bedroom-vineyard-villa-spa', // Pinhão Vineyard Spa Villa (douro)
  'albufeira-5-bedroom-villa-infinity-pool', // Albufeira Infinity-Pool Villa (algarve)
  'cascais-quinta-da-marinha-6-bedroom-golf-villa', // Quinta da Marinha Golf Villa (lisbon)
  'tavira-4-bedroom-villa-heated-pool-sea-view', // Tavira Modern Sea-View Villa (algarve)
  'sintra-8-bedroom-villa-tennis-ocean-view', // Sintra Ocean-View Tennis Villa (lisbon)
  'almancil-6-bedroom-villa-indoor-pool', // Almancil Indoor-Pool Villa (algarve)
  'comporta-3-bedroom-cabana-beach-club', // Comporta Beach-Club Cabana (alentejo) — no "from" price in production on 3 dez 2026
  'comporta-5-bedroom-beach-house-brejos', // Comporta Beach House, Brejos (alentejo) — no "from" price in production on 3 dez 2026
  'comporta-possanco-6-bedroom-villa', // Possanco Heated-Pool Villa (alentejo) — no "from" price in production on 3 dez 2026
  'porches-5-bedroom-clifftop-villa', // Porches Clifftop Villa (algarve) — no "from" price in production on 3 dez 2026
];

const partnerPositionBySlug = new Map<string, number>(
  PARTNER_LEAD_ORDER.map((slug, i) => [slug, i]),
);

/** Position inside the partner block that opens the listing; unlisted partner homes close the block. */
export function partnerLeadPosition(slug: string | undefined): number {
  const p = slug ? partnerPositionBySlug.get(slug) : undefined;
  return p === undefined ? PARTNER_LEAD_ORDER.length : p;
}

/**
 * Homepage strip ("Editor's Picks"). Separate from the PLP ranking above,
 * which keeps the commercial team's order.
 *
 * Ricardo, 29 out 2026: our homes and the partner homes (Tripwix inventory)
 * interleaved so the twelve cards mix regions — Algarve, Douro, Lisbon,
 * Comporta from the partners, Minho and Porto from our own. Eben Lodge was
 * in slot 2 until 14 nov 2026; Ricardo moved it down that day (it cannot be
 * booked online, but it positions the brand): it now sits in the third row,
 * after the homes a guest can book. A partner home only earns a slot with a real "from"
 * price and a calendar priced twelve months out (checked in production on
 * 29 out: booking.partnerPrices + booking.partnerCalendar); PT0031 and
 * PT0175 stop at 2027-03-04 and stayed out, the four 20%-commission homes
 * (PT0277, PT0253, PT0256, PT0023) are in. PT0009 stays first: its tennis court was the site hero until 20 nov
 * 2026, when Ricardo made Carcavelos Manor House (slot 2) the cover photo.
 * The order of the twelve was not changed with it.
 *
 * Ricardo, 3 dez 2026: partner homes first. The six partner homes take the
 * first two rows, our six homes follow in the order they had.
 *
 * Entries are catalogue keys (see `catalogKey`): the Guesty listingId for
 * our own homes, the `partner-<slug>` catalogue id for partner homes, which
 * have no Guesty listing (the id carried the supplier's reference for the
 * home until 14 nov 2026; server/services/properties-store.ts,
 * publicPartnerId). Multi-unit groups use the PARENT id, as above.
 *
 * To reorder or swap a home: edit the array, commit, push (the test in
 * server/home-featured-order.test.ts checks every entry exists). If an
 * entry is missing from the live catalogue the homepage fills the slot
 * from the curated PLP order (lib/featuredHomes.ts).
 */
export const HOME_FEATURED_ORDER: string[] = [
  // Rows 1 and 2: partner homes (Ricardo, 3 dez 2026).
  'partner-albufeira-6-bedroom-villa-tennis-court', // Albufeira Tennis Villa (PT0009, Algarve)
  'partner-amarante-6-bedroom-heritage-villa-river-view', // Amarante River-View Heritage Villa (PT0277, Douro) — 20% commission
  'partner-estoril-8-bedroom-beachfront-villa', // Estoril Beachfront Villa (PT0256, Lisbon) — 20% commission
  'partner-comporta-carvalhal-4-bedroom-villa-heated-pool', // Carvalhal Contemporary Villa (PT0248, Comporta)
  'partner-burgau-5-bedroom-clifftop-villa-sea-view', // Burgau Clifftop Villa (PT0253, West Algarve) — 20% commission
  'partner-douro-6-bedroom-riverfront-villa-vineyard', // Douro Riverfront Vineyard Villa (PT0023) — 20% commission
  // Rows 3 and 4: our own homes, in the order they had before.
  '6a2ad70638d6620013badaef', // Carcavelos Manor House (Vila Verde, Minho) — site hero
  '69e7350685a8b000124854c5', // Alvarinho Villa 5 Suites & Heated Pool (Amarante, Porto)
  '696533722def930014e914e2', // Abreu Retreat Palace (Famalicão, Minho)
  '696533466d209c001510ecfe', // Eben Lodge (Carreço, Minho) — showcase home, below the homes a guest can book (Ricardo, 14 nov 2026)
  '69c415ceab80a8001247452c', // Azenha do Tio Luís - Riverside Watermill (Caminha, Minho; multi-unit)
  '6965335cbf04fe00137431cb', // Lima River Houses (Viana do Castelo, Minho; multi-unit)
];

/** Cards in the homepage strip: four rows of three on desktop, six of two on tablet. */
export const HOME_FEATURED_COUNT = 12;

/**
 * The key a catalogue entry is matched on in HOME_FEATURED_ORDER: Guesty
 * listingId when the home is ours, otherwise the catalogue id (partner homes).
 */
export function catalogKey(p: { id: string; guestyId?: string | null }): string {
  return p.guestyId || p.id;
}

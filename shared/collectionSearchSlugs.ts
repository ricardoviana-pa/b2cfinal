/** New search-intent pages. Existing canonical collection URLs remain unchanged. */
export const COLLECTION_SEARCH_SLUGS = [
  'villas-with-private-tennis-court',
  'villas-with-private-gym-and-pool',
  'six-bedroom-villas',
  'eight-bedroom-estates',
] as const;

/** Existing collections receiving the same editorial design, without moving their URLs. */
export const COLLECTION_REFRESH_SLUGS = [
  'large-group-villas',
  'pet-friendly-villas',
  'sea-view-villas',
  'villas-with-private-pool',
  'villas-with-jacuzzi',
  'beach-villas',
] as const;

/** Includes both newly created and refreshed existing canonical collections. */
export const COLLECTION_EDITORIAL_SLUGS = [
  ...COLLECTION_SEARCH_SLUGS,
  ...COLLECTION_REFRESH_SLUGS,
] as const;

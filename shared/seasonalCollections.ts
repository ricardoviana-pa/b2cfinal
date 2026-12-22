/** Draft seasonal campaigns. Deliberately absent from the sitemap until approved
 * and localized. Slugs are evergreen; the editorial copy changes each year. */
export const SEASONAL_COLLECTIONS = {
  'summer-villas': {
    slug: 'summer-villas',
    title: 'The 2027 Summer Collection',
    headline: 'Discover a more private Portugal.',
    lead: 'Exceptional homes. Unforgettable summers.',
    description: 'Explore a curated collection of private villas in Portugal for summer 2027, with personal concierge, private dining and experiences.',
    cta: 'Book Your Summer',
    hero: '/hero/home-cliff-villa-1280.webp',
    mobileHero: '/hero/home-cliff-villa-768.webp',
    heroAlt: 'Portugal Active villa overlooking the Atlantic coast',
    storyHeading: 'Some summers stay with you forever.',
    story: 'Long lunches that turn into evenings. A morning swim, barefoot breakfasts and the people you want around you. Discover a collection of extraordinary homes for a summer on your own terms.',
    storyImage: '/destinations/minho-coast.webp',
    storyAlt: 'Atlantic coastline in northern Portugal',
    edit: 'The Summer Edit',
    editIntro: 'From the Atlantic coast to the vineyards, find your own corner of Portugal.',
    featured: [
      'beach-farm-pool-and-jacuzzi-with-sea-view-83ef5f',
      'portugal-active-atlantic-lodge-sea-view-premium-10dd49',
      'comporta-carvalhal-4-bedroom-villa-heated-pool',
      'estoril-8-bedroom-beachfront-villa',
      'burgau-5-bedroom-clifftop-villa-sea-view',
      'douro-6-bedroom-riverfront-villa-vineyard',
    ],
    reserveHeading: 'Make this summer yours.',
    serviceHeading: 'A home of your own. A team at your service.',
    serviceIntro: 'From a private chef at sunset to a day on the water, our concierge can help shape the days you will remember.',
    styleHeading: 'Find your kind of summer',
    styles: [
      { id: 'poolside', label: 'Poolside living', href: '/homes?type=houses&pool=1', photoProperty: 'villa-aura-sauna-gym-5min-beach-city-738c68', image: 'https://assets.guesty.com/image/upload/v1786517293/production/6957de4388cba42d9e7a905e/y7blwm4tpqtar62h6x43.jpg', alt: 'The sunlit pool and garden at Villa Aura' },
      { id: 'ocean', label: 'By the ocean', href: '/homes?type=houses&seaView=1', photoProperty: 'burgau-5-bedroom-clifftop-villa-sea-view', image: '/homes/photos/burgau-5-bedroom-clifftop-villa-sea-view/02.webp', alt: 'Atlantic views from the pool terrace at Burgau Clifftop Villa' },
      { id: 'together', label: 'Better together', href: '/homes?collection=large-group-villas', photoProperty: 'beach-farm-pool-and-jacuzzi-with-sea-view-83ef5f', image: 'https://assets.guesty.com/image/upload/v1775836137/production/6957de4388cba42d9e7a905e/ij7pxr9yxisu1nj9kzfz.jpg', alt: 'A table overlooking the pool at Carreço Beach Farm' },
      { id: 'countryside', label: 'Away from it all', href: '/homes?type=houses&destination=alentejo', photoProperty: 'alentejo-rural-farmhouse-with-pool-and-total-privacy-9a3c37', image: 'https://assets.guesty.com/image/upload/v1774956497/production/6957de4388cba42d9e7a905e/vixfweth8ksrygzxxjeb.jpg', alt: 'Shaded veranda and green garden at Monte do Sossego in Alentejo' },
    ],
    questions: [
      { q: 'When should I book a summer villa in Portugal?', a: 'Choose your dates as early as you can, particularly if you are travelling with a larger group in July or August. Availability and prices depend on the individual home and the dates you select.' },
      { q: 'Can I arrange a private chef or experiences?', a: 'Yes. Our concierge can arrange private dining and other personalized experiences, subject to availability and any additional costs.' },
      { q: 'How do I see the price and availability?', a: 'Use the date and guest search to see the current options, then choose a property to review its availability, rates and booking conditions.' },
    ],
  },
  'easter-escapes': {
    slug: 'easter-escapes',
    title: 'Easter Escapes in Portugal',
    headline: 'A little closer to the people who matter.',
    lead: 'More time together. More moments to remember.',
    description: 'Find private villas in Portugal for Easter 2027 and spring escapes, with space for family gatherings and personalized concierge services.',
    cta: 'Discover Your Easter Escape',
    hero: '/hero/home-carcavelos-cover-1920.webp',
    mobileHero: '/hero/home-carcavelos-cover-960.webp',
    heroAlt: 'Carcavelos Manor House and gardens',
    storyHeading: 'The luxury of being together.',
    story: 'Spring arrives quietly in Portugal. Gather around a long table, explore the countryside, come home to somewhere that feels entirely yours. Take time for what matters most.',
    storyImage: '/hero/home-carcavelos-manor-1280.webp',
    storyAlt: 'Carcavelos Manor House in the Portuguese countryside',
    edit: 'The Easter Edit',
    editIntro: 'Thoughtfully selected homes for spring days, shared meals and slower mornings.',
    featured: [
      'carcavelos-house-by-portugal-active-badaef',
      'alvarinho-villa-5-suites-heated-pool-4854c5',
      'portugal-active-cabedelo-beach-lodge-heated-pool-16f0b2',
      'villa-aura-sauna-gym-5min-beach-city-738c68',
      'alentejo-rural-farmhouse-with-pool-and-total-privacy-9a3c37',
      'douro-6-bedroom-quinta-vineyard-heated-pool',
    ],
    reserveHeading: 'Make time for what matters.',
    serviceHeading: 'Let us take care of the little things.',
    serviceIntro: 'A family lunch prepared by a private chef, a local adventure or something special for the whole family. Tell us how you would like to spend your time.',
    styleHeading: 'Find your kind of Easter escape',
    styles: [
      { id: 'family', label: 'Family retreats', href: '/homes?type=houses&guests=6', photoProperty: 'carcavelos-house-by-portugal-active-badaef', image: 'https://assets.guesty.com/image/upload/v1781277468/production/6957de4388cba42d9e7a905e/oh16stufdlyy2l9ehuxm.jpg', alt: 'Carcavelos Manor House and its gardens' },
      { id: 'heated-pool', label: 'Heated pool escapes', href: '/homes?type=houses&heatedPool=1', photoProperty: 'alvarinho-villa-5-suites-heated-pool-4854c5', image: 'https://assets.guesty.com/image/upload/v1778167810/production/6957de4388cba42d9e7a905e/f5trvzardbpotkvlu9xh.jpg', alt: 'The outdoor pool and terrace at Alvarinho Villa' },
      { id: 'slow-living', label: 'Slow living', href: '/homes?type=houses&destination=douro', photoProperty: 'douro-6-bedroom-quinta-vineyard-heated-pool', image: '/homes/photos/douro-6-bedroom-quinta-vineyard-heated-pool/03.webp', alt: 'Living room with fireplace at Douro Hilltop Vineyard Quinta' },
      { id: 'intimate', label: 'Intimate getaways', href: '/homes?bedrooms=1-2', photoProperty: 'invictus-escape-jacuzzi-charm-in-the-city-24abad', image: 'https://assets.guesty.com/image/upload/listing_images_s3/production/property-photos/37fa8987056cd492c04e218f5de336d16b8597815897dd91/69653388753fb0001424abad/244992ae-1172-43-gG2mj', alt: 'Breakfast on the private patio at Invictus Escape in Porto' },
    ],
    questions: [
      { q: 'When is Easter in 2027?', a: 'Easter Sunday falls on 28 March 2027. Plan a long weekend or a longer spring escape around the dates that suit your family; minimum stays vary by property.' },
      { q: 'Are pools open or heated during spring?', a: 'Pool opening dates and heating arrangements vary by home. Check the individual property and ask the concierge to confirm the facilities and any heating fees for your dates.' },
      { q: 'Can we organize an Easter meal at our villa?', a: 'Our concierge can help arrange private dining and experiences for your group, subject to availability and any additional costs.' },
    ],
  },
} as const;

export type SeasonalSlug = keyof typeof SEASONAL_COLLECTIONS;
export function isSeasonalSlug(slug: string | undefined): slug is SeasonalSlug {
  return typeof slug === 'string' && Object.hasOwn(SEASONAL_COLLECTIONS, slug);
}

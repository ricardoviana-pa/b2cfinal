import { COLLECTION_EDITORIAL_SLUGS } from '../../shared/collectionSearchSlugs';
import { DESTINATION_SEARCH_SLUGS } from "../../shared/destinationSearchCopy.js";
import { FORMER_PARTNER_SLUGS } from "./partnerFormerSlugs";
import { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { blogLanguages } from "../../shared/blogPublication.js";
import { managementUrl } from "../../client/src/lib/siteLinks.js";
import { noStoreIfTracked } from "./trackingParams.js";

/**
 * SEO 301 redirects for the 2026 Webflow → React migration.
 *
 * Source: Wayback Machine inventory of portugalactive.com URLs indexed by Google,
 * cross-referenced with the new properties.json / experiences / services slug lists.
 *
 * Strategy:
 * 1. Exact map (PROPERTY_REDIRECTS, STATIC_REDIRECTS) — fastest, takes priority.
 * 2. Pattern rules (PATTERN_REDIRECTS) — for parametric paths (/rooms/X, /event/X, ...).
 * 3. Fallback rules (CATCH_ALL) — for legacy noise (.html, /index.php, /category/*, ...).
 * 4. Single-segment paths: only the WordPress-era slugs and the aliases listed
 *    below redirect. Anything else passes through and gets the page's real
 *    404 — it used to 301 to the blog index, which made every mistyped URL a
 *    soft 404 (auditoria out/2026, seo-health-soft-404-catchall).
 *
 * All redirects are 301 (permanent) so Google transfers ranking signal to the new URL.
 */

// === PROPERTIES ===========================================================
// Old Webflow /properties/<slug> AND old WP /rooms/<slug> → new /homes/<slug>
// Slugs that don't map to a current home redirect to /homes index (preserves session, avoids 404).
const PROPERTY_REDIRECTS: Record<string, string> = {
  "abreu-retreat-palace": "abreu-retreat-palace-luxury-elegance-leisure-e914e2",
  "atlantic-lodge": "portugal-active-atlantic-lodge-sea-view-premium-10dd49",
  "bandeira-retreat": "portugal-active-bandeira-retreat-7f5428",
  "beach-flat": "portugal-active-beach-flat-bb2460",
  "blue-tile-hideaway": "blue-tile-hideaway-by-portugal-active-24acf6",
  "bluegreen-beach-apartment": "portugal-active-bluegreen-beach-apartment-92fdbb",
  "blue-green": "portugal-active-bluegreen-beach-apartment-92fdbb",
  "cabedelo-beach-duplex": "ocean-view-cabedelo-beach-duplex-10d5ee",
  "cabedelo-beachfront": "ocean-view-cabedelo-beach-duplex-10d5ee",
  "cabedelo-beach-lodge": "portugal-active-cabedelo-beach-lodge-heated-pool-16f0b2",
  "calejo-house": "calejo-house-pool-sports-grill-retreat-6e8502",
  "carrecos-beach-farm": "beach-farm-pool-and-jacuzzi-with-sea-view-83ef5f",
  "classic-meets-modern": "classic-meets-modern-downtown-balcony-retreat-68a505",
  "coastal-horizon": "coastal-horizon-by-portugal-active-fd1b52",
  "countryside-house": "countryside-house-near-the-beach-and-city-center-24a570",
  "divine-waves-duplex": "divine-waves-duplex-by-portugal-active-97c8e4",
  "eben-lodge": "portugal-active-eben-lodge-heated-pool-10ecfe",
  "fountain-retreat": "fountain-retreat-i-pool-sports-escape-743e2d",
  "framed-corner": "framed-corner-by-portugal-active-ed2c2d",
  "habitos-lodge": "habito-s-lodge-by-portugalactive-5min-beach-town-1e8cd6",
  "heritage-loft": "heritage-loft-in-the-cradle-of-portugal-7440f8",
  "invictus-escape": "invictus-escape-jacuzzi-charm-in-the-city-24abad",
  "lighthouse": "lighthouse-view-by-portugal-active-ed2d6c",
  "lima-river---s-salvador-house": "lima-river-s-salvador-house-5cef22",
  "lima-river-s-salvador-house": "lima-river-s-salvador-house-5cef22",
  "lima-river---s-silvestre-house": "lima-river-s-silvestre-house-e28802",
  "lima-river-s-silvestre-house": "lima-river-s-silvestre-house-e28802",
  "lima-river-houses": "lima-river-houses-by-portugal-active-7431cb",
  "luxury-and-nature-retreat": "luxury-and-nature-retreat-w-pool-jacuzzi-bbq-5cfd96",
  "moledo-front-beach": "moledo-front-beach-w-sunset-views-and-pool-eaa850",
  "moledo-beach-house": "moledo-front-beach-w-sunset-views-and-pool-eaa850",
  "montaria-lodge": "montaria-lodge-by-portugal-active-742da8",
  "nature-hill-duo": "portugal-active-nature-hill-duo-10-min-beach-742743",
  "ocean-bliss": "ocean-bliss-beach-bbq-apartment-5fe4bf",
  "oliveiras-farm": "portugal-active-oliveira-s-farm-01b62e",
  "rose-dream-boat": "ros-dream-boat-by-portugal-active-bb2b42",
  "salty-escape": "salty-escape-by-portugal-active-01c7b8",
  "sao-juliao-retreat": "s-o-juli-o-retreat-pool-jacuzzi-garden-escape-743511",
  "seabreeze-duplex": "seabreeze-duplex-beach-terrace-e917bf",
  "seaside-urban-retreat": "seaside-urban-retreat-5min-to-esposende-beach-e9167c",
  "shoreline-escape": "shoreline-escape-by-portugal-active-5cfb02",
  "skyline-retreat": "skyline-retreat-with-pool-by-portugal-active-026d70",
  "slow-living-countryside-house": "slow-living-countryside-house-by-portugal-active-10e1c1",
  "stars-view": "stars-view-by-portugal-active-026fa9",
  "stone-by-the-sea": "stone-by-the-sea-mountain-beach-retreat-w-pool-7437cd",
  "sunset-beach-lodge": "portugal-active-sunset-beach-lodge-heated-pool-5ceb91",
  "the-mill-retreat": "historic-riverfront-watermill-private-beach-access-47452c",
  "tide-terrace-duplex": "tide-terrace-duplex-sea-escape-e28965",
  "urban-reflections": "urban-reflections-by-portugal-active-e919c6",
  "venade-mountain-house": "stone-by-the-sea-mountain-beach-retreat-w-pool-7437cd",
  "villa-luzia": "villa-luzia-by-portugal-active-5fee01",
  "white-charm-by-the-sea": "white-charm-by-the-sea-5fecb6",
  "yellow-breeze-apartament": "yellow-breeze-apartament-5cf0fc",
  "yellow-breeze-apartment": "yellow-breeze-apartament-5cf0fc",
};

// === ADVENTURES / EXPERIENCES =============================================
const EXPERIENCE_REDIRECTS: Record<string, string> = {
  "canyoning": "canyoning",
  "can-am-experience": "can-am-buggy",
  "fat-bike-wild-tour": "ebike-tours",
  "city-mountain-bike-tour": "ebike-tours",
  "e-bike-wild-tour": "ebike-tours",
  "e-bike-tour": "ebike-tours",
  "hike-dive-dine": "hike-dive-dine",
  "trek-dive-dine": "hike-dive-dine",
  "horseback-riding": "horseback-riding",
  "horse": "horseback-riding",
  "sailing-experience": "yacht",
  "stand-up-paddle-experience": "stand-up-paddle",
  "sun-sup-experience": "stand-up-paddle",
  "sailing-": "yacht",
  "sailing": "yacht",
};

// === SERVICES / OFFERS ====================================================
const SERVICE_REDIRECTS: Record<string, string> = {
  "airport-shuttle": "airport-shuttle",
  "babysitter": "babysitter",
  "grocery-setup": "grocery-setup",            // was "grocery-delivery" — slug doesn't exist
  "grocery-setup-and-delivery": "grocery-setup",
  "grocery-delivery": "grocery-setup",          // catch stale cached target
  "massage-therapist": "massage-therapist",     // was "in-villa-spa" — slug doesn't exist
  "in-villa-spa": "massage-therapist",          // catch stale cached target
  "personal-trainer": "personal-trainer",       // was "personal-training" — slug doesn't exist
  "personal-training": "personal-trainer",      // catch stale cached target
  "private-chauffeur": "airport-shuttle",
  "private-chef": "private-chef",
  "private-yoga": "private-yoga",
  "private-yoga-session": "private-yoga",
};

// === LOCATIONS → DESTINATIONS =============================================
// Maps legacy Webflow /locations/<city>-portugal slugs to the current
// /destinations/<slug>. When a city has its own spoke (added per the May
// 2026 destinations strategy doc) the redirect points to the spoke;
// otherwise it lands on the parent region hub. Updated 2026-05-23 to
// route Viana / Caminha / Esposende to their new spokes — these used to
// land on /destinations/minho.
const LOCATION_REDIRECTS: Record<string, string> = {
  "algarve-portugal": "algarve",
  "arcos-de-valdevez-portugal": "minho",
  "barcelos-potugal": "minho",
  "caminha-portugal": "caminha",
  "esposende-portugal": "esposende",
  "fafe-portugal": "minho",
  "guimaraes-portugal": "minho",
  "moimenta-da-beira-portugal": "porto",
  "ponte-de-lima-portugal": "minho",
  "porto-portugal": "porto",
  "viana-do-castelo-portugal": "viana-do-castelo",
  "vila-nova-de-famalicao-portugal": "minho",
};

// === STATIC PAGE REDIRECTS ================================================
const STATIC_REDIRECTS: Record<string, string> = {
  // Old static pages → new equivalents (all targets use /en/ prefix to avoid double-301 chains)
  "/about-us": "/en/about",
  "/about-us.html": "/en/about",
  "/about/": "/en/about",
  "/contact-us": "/en/contact",
  "/contact-us.html": "/en/contact",
  "/contact.html": "/en/contact",
  "/connect-with-us/": "/en/contact",
  "/connect-with-us": "/en/contact",
  "/why-portugal-active/": "/en/about",
  "/why-portugal-active": "/en/about",
  "/founder-ricardo-viana/": "/en/about",
  "/founder-ricardo-viana": "/en/about",
  "/how-it-works/": "/en/about",
  "/how-it-works": "/en/about",
  "/lodges/": "/en/homes",
  "/lodges": "/en/homes",
  "/rooms/": "/en/homes",
  "/rooms": "/en/homes",
  "/our-rooms/": "/en/homes",
  "/our-rooms": "/en/homes",
  "/properties": "/en/homes",
  "/properties/": "/en/homes",
  "/adventures": "/en/experiences",
  "/adventure/": "/en/experiences",
  "/adventure": "/en/experiences",
  "/destination/": "/en/destinations",
  "/destination": "/en/destinations",
  "/locations": "/en/destinations",
  "/locations/": "/en/destinations",
  "/locations/portugal": "/en/destinations",
  // One concierge hub: /concierge is what the navigation, the brand and the
  // page's own canonical use; /services served the same page and was the URL
  // in the sitemap — two indexable copies in nine languages (auditoria
  // out/2026, seo-health-concierge-services-duplicate). Detail pages stay at
  // /services/<slug>.
  "/services": "/en/concierge",
  "/services/": "/en/concierge",
  "/news/": "/en/blog",
  "/news": "/en/blog",
  "/legal-terms": "/en/legal/terms",
  "/terms-conditions/": "/en/legal/terms",
  "/terms-conditions": "/en/legal/terms",
  "/cookies-policy/": "/en/legal/cookies",
  "/cookies-policy": "/en/legal/cookies",
  "/complaint-book/": "/en/contact",
  "/dispute-resolution/": "/en/contact",
  "/lp-b2b": "https://www.portugalactive.com/management/en/",
  "/reviews": "/en/about",
  "/index.html": "/en",
  "/home-2/": "/en",
  "/new-homepage/": "/en",
  "/thisisrealportugal/": "/en",
  "/journal": "/en/blog",
  "/journal/": "/en/blog",
  "/account/login": "/en/login",
  "/index": "/en",
  "/new": "/en",
  "/new/": "/en",
  "/new/comments/feed/": "/en",
  "/new/comments/feed": "/en",
  "/new/author/ricardo/": "/en/about",
  "/new/author/portugalactive/": "/en/about",
  "/new/author/luis/": "/en/about",
  "/event/sailing-": "/en/experiences/yacht",
  "/event/sailing-/": "/en/experiences/yacht",
  // 2026-08-10: the sailing listing was replaced by the bookable Bókun yacht
  // experience; 301 the old /experiences/sailing URL so SEO equity carries over.
  "/experiences/sailing": "/en/experiences/yacht",
  // Property slug renames — Guesty listing titles changed (2026-05-18 sync).
  // The id suffix is stable; only the title-derived prefix changed. Redirect
  // old indexed URLs → new slugs so SEO equity transfers and no 404s.
  "/homes/bob-dylan-loft-by-portugal-active-7188bd": "/en/homes/river-beach-loft-bob-dylan-at-the-watermill-7188bd",
  "/homes/century-old-watermill-on-the-river-beach-by-portugal-active-47452c": "/en/homes/historic-riverfront-watermill-private-beach-access-47452c",
  "/homes/granjas-house-at-fountain-retreat-i-pool-sports-ed2ed9": "/en/homes/fountain-cottage-at-fountain-retreat-i-pool-sports-ed2ed9",
  "/homes/joe-cocker-loft-by-portugal-active-7188b5": "/en/homes/river-beach-suite-joe-cocker-at-the-watermill-7188b5",
  "/homes/river-view-apartment-viana-do-castelo-8b7d5a": "/en/homes/river-view-by-portugal-active-8b7d5a",
  "/homes/ros-dream-boat-up-to-4-guests-bb2b42": "/en/homes/ros-dream-boat-by-portugal-active-bb2b42",
  "/homes/u2-loft-by-portugal-active-1bed48": "/en/homes/u2-loft-at-the-riverside-watermill-1bed48",
  "/homes/watermill-main-house-by-portugal-active-7188ad": "/en/homes/riverside-watermill-house-private-beach-access-7188ad",
  // Villa Aura — slug was pinned to the old Guesty title ("Connected Premium
  // Lodge…"); renamed 2026-08-06 to match the current brand name.
  "/homes/connected-premium-lodge-cowork-and-5min-beach-738c68": "/en/homes/villa-aura-sauna-gym-5min-beach-city-738c68",
  // 7 Suites & Pool, Gerês Gateway — slug was pinned to an earlier title
  // ("Golden Valley Retreat"); renamed 2026-08-06 to match the current name.
  "/homes/golden-valley-retreat-by-portugal-active-013634": "/en/homes/7-suites-pool-geres-gateway-portugal-active-013634",
  // Partner home PT0273 withdrawn at Tripwix's request (12 Nov 2026: the owner
  // left their exclusive management and asked for every partner listing to go).
  // No equivalent home, so the page goes to its destination.
  "/homes/quinta-da-lameirinha": "/en/destinations/douro",
  // Partner homes renamed on 26 Nov 2026 (no owner house names, at Tripwix's
  // request): every old /homes/<slug> goes to the new one.
  ...Object.fromEntries(
    Object.entries(FORMER_PARTNER_SLUGS).map(([from, to]) => [`/homes/${from}`, `/en/homes/${to}`]),
  ),
};

// === WORDPRESS-ERA SINGLE-SEGMENT URLS =====================================
// Every single-segment HTML page of the old WordPress site in the Wayback
// Machine inventory (CDX query, 29 Oct 2026), mapped to where it lives now:
// the posts were migrated to the journal under new slugs. Only these redirect
// — an unknown single segment is a 404, not the blog index.
const LEGACY_SLUG_REDIRECTS: Record<string, string> = {
  "alto-minho-ativar-ipvc-business-awards-2020": "/en/blog/alto-minho-ativar-business-awards-2020",
  "best-things-to-do-in-viana-do-castelo": "/en/blog/getaway-best-things-to-do-viana-do-castelo",
  "family-time-at-paradise": "/en/blog/guest-diary-family-time-in-paradise",
  "first-episode": "/en/blog/video-fat-bike-wild-experience",
  "youtuber-for-a-day": "/en/blog/video-fat-bike-wild-experience",
  "from-barcelona-to-the-portugal-active-lodge": "/en/blog/guest-diary-from-barcelona-to-portugal-active",
  "neopop-viana-do-castelo-2023": "/en/blog/neopop-viana-do-castelo",
  "nit-portugal-active-ocean-lodge": "/en/blog/nit-portugal-active-ocean-lodge",
  "portugal-active-ocean-lodge": "/en/blog/timeout-portugal-active-ocean-lodge",
  "our-first-time-in-portugal": "/en/blog/guest-diary-first-time-in-portugal",
  "our-new-hidden-paradise": "/en/blog/video-ocean-lodge-hidden-paradise",
  "paddle-yoga-and-bike-tours-in-viana-do-castelo": "/en/blog/mens-health-paddle-yoga-bike-tours",
  "portugal-active-featured-in-grand-tour-portugal-2": "/en/blog/portugal-active-grand-tour-portugal",
  "portugal-active-takes-kitesurf-to-higher-education": "/en/blog/mens-health-kitesurf-higher-education",
  "the-guardian-where-to-stay-and-what-to-do-off-the-beaten-track": "/en/blog/the-guardian-hidden-portugal",
  "there-is-a-dream-mansion-to-rent": "/en/blog/evasoes-dream-mansion-viana-do-castelo",
  "travel-paradise-away-from-the-crowds-minho-with-portugal-active": "/en/blog/forbes-adventure-travel-paradise-minho",
  "traveller-review-awards-2020": "/en/blog/booking-traveller-review-awards-2020",
  "viana-do-castelo-one-of-the-most-welcoming-cities-in-the-world": "/en/blog/viana-do-castelo-most-welcoming-city",
  "viana-do-castelo-one-of-the-most-welcoming-cities": "/en/blog/viana-do-castelo-most-welcoming-city",
  "video-portugal-active-connect-with-life": "/en/blog/video-connect-with-life-again",
  "video-portugal-active-de-norte-a-sagres-viana-do-castelo": "/en/blog/video-de-norte-a-sagres",
  "video-portugal-active-showcasing-viana-do-castelo-in-collaboration-with-cmvc": "/en/blog/video-showcasing-viana-do-castelo-cmvc",
  "video-this-is-portugal-active-private-yoga-session": "/en/blog/video-private-yoga-session",
  "video-this-is-portugal-active-sailing-experience": "/en/blog/video-sailing-experience",
  "video-this-is-portugal-active-stand-up-paddle-experience": "/en/blog/video-stand-up-paddle-experience",
  // Posts with no migrated article, and the feed / pagination roots.
  "natureza-historia-desporto": "/en/blog",
  "portugal-and-alentejo-my-first-impressions": "/en/blog",
  "feed": "/en/blog",
  "page": "/en/blog",
  // WordPress pages.
  "bottom-adventure-plp": "/en/experiences",
  "bottom-lodge-plp": "/en/homes",
  "bottom-services-plp": "/en/concierge",
  "getting-here": "/en/contact",
  "sign-up": "/en",
};

// Plain words people type, or other sites link, for pages that exist under
// another path. Matched lower-case, with or without the locale prefix.
const ALIAS_REDIRECTS: Record<string, string> = {
  villas: "/en/homes",
  villa: "/en/homes",
  houses: "/en/homes",
  casas: "/en/homes",
  maisons: "/en/homes",
  privacy: "/en/legal/privacy",
  "privacy-policy": "/en/legal/privacy",
  "politica-de-privacidade": "/en/legal/privacy",
  privacidade: "/en/legal/privacy",
  terms: "/en/legal/terms",
  "terms-and-conditions": "/en/legal/terms",
  termos: "/en/legal/terms",
  "termos-e-condicoes": "/en/legal/terms",
  cookies: "/en/legal/cookies",
  "cookie-policy": "/en/legal/cookies",
  // Any capitalisation of the retired hub ("/Services"); "/services" itself
  // is in STATIC_REDIRECTS.
  services: "/en/concierge",
};

// First-class single-segment routes of the SPA. Typed with capitals
// ("/en/Homes") they 301 to the lower-case URL instead of a 404.
const FIRST_CLASS_SEGMENTS = new Set([
  "homes", "blog", "about", "contact", "experiences",
  "destinations", "events", "corporate-retreats", "careers",
  "concierge", "faq", "login", "account", "legal",
  "booking", "activities", "best-rate-guarantee",
]);

interface PatternRule {
  pattern: RegExp;
  resolve: (match: RegExpMatchArray, originalPath: string) => string;
}

// Use the same published catalogue as the blog, rather than a migration-era
// shortlist. Cache only route metadata; article bodies are not needed here.
let publishedBlogLocales: Map<string, string[]> | null = null;
function isPublishedBlogSlug(slug: string, language: string): boolean {
  if (!publishedBlogLocales) {
    publishedBlogLocales = new Map();
    try {
      const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), "client", "src", "data", "blog.json"), "utf-8"));
      for (const article of data.articles ?? []) {
        if (article.status === "published" && typeof article.slug === "string") {
          publishedBlogLocales.set(article.slug, blogLanguages(article));
        }
      }
    } catch { /* unavailable catalogue: keep the existing blog-index fallback */ }
  }
  return publishedBlogLocales.get(slug)?.includes(language) ?? false;
}

// === GUESTY BOOKING ENGINE (booking.portugalactive.com) ====================
// The old Guesty-hosted engine addresses a home by its Guesty listing id
// (/properties/6965339dbf04fe0013743e2d) or, in an older layout, by
// /properties/<town>/<title-slug>/<numeric-id>. Google still ranks those pages
// for house-name searches, above our own. Once that host forwards its paths
// here, each one lands on the home itself rather than on the catalogue, so the
// ranking signal moves to the right page.
let _homesByGuestyId: Map<string, string> | null = null;
let _homesByTitleSlug: Map<string, string> | null = null;
function loadGuestyHomeIndex(): void {
  if (_homesByGuestyId) return;
  _homesByGuestyId = new Map();
  _homesByTitleSlug = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "client", "src", "data", "properties.json"), "utf-8"));
    for (const p of Array.isArray(raw) ? raw : []) {
      if (!p?.slug) continue;
      if (typeof p.guestyId === "string") _homesByGuestyId.set(p.guestyId.toLowerCase(), p.slug);
      // Home slugs are the Guesty title slug plus the last 6 hex of the id.
      _homesByTitleSlug.set(String(p.slug).replace(/-[0-9a-f]{6}$/, ""), p.slug);
    }
  } catch { /* no data: fall back to the catalogue */ }
}
/** Merge the homes the site actually publishes (DB-backed) into the index.
 *  properties.json is only the auto-synced snapshot and has missed homes
 *  that do have a live page (Calejo, Ocean Bliss, Saltwind, Countryside
 *  House, Sep 2026), which then fell back to the catalogue. */
export function registerLiveHomes(homes: Array<{ guestyId?: unknown; slug?: unknown }>): number {
  loadGuestyHomeIndex();
  let n = 0;
  for (const h of homes) {
    if (typeof h?.slug !== "string" || !h.slug) continue;
    if (typeof h.guestyId === "string" && h.guestyId) {
      _homesByGuestyId!.set(h.guestyId.toLowerCase(), h.slug);
      n++;
    }
    _homesByTitleSlug!.set(h.slug.replace(/-[0-9a-f]{6}$/, ""), h.slug);
  }
  return n;
}

export function homeSlugForGuestyId(id: string): string | null {
  loadGuestyHomeIndex();
  return _homesByGuestyId!.get(id.toLowerCase()) ?? null;
}
function homeSlugForTitleSlug(titleSlug: string): string | null {
  loadGuestyHomeIndex();
  return _homesByTitleSlug!.get(titleSlug.toLowerCase()) ?? null;
}

// === PATTERN RULES ========================================================
const PATTERN_REDIRECTS: PatternRule[] = [
  // /activities/<slug> rendered the same page as /experiences/<slug>, both
  // indexable and each its own canonical: 8 experiences × 9 languages of
  // duplicates outside the sitemap (sitemap audit, 26 Nov 2026).
  {
    pattern: /^\/activities\/([^/]+)\/?$/i,
    resolve: (m) => `/en/experiences/${EXPERIENCE_REDIRECTS[m[1].toLowerCase()] ?? m[1].toLowerCase()}`,
  },

  // Partner (Tripwix) homes briefly shipped with the supplier's reference in
  // the slug — /homes/casa-de-caiz-pt0277. Guests were quoting that id back at
  // us in email, so it was dropped. Anyone holding an old link still lands.
  {
    pattern: /^\/homes\/(.+)-pt\d{4}\/?$/i,
    resolve: (m) => `/en/homes/${FORMER_PARTNER_SLUGS[m[1].toLowerCase()] ?? m[1]}`,
  },

  // /homes/<short-slug> → /homes/<current-slug>. Journal articles linked
  // homes by their short name ("/homes/cabedelo-beach-lodge"), which 404ed
  // (auditoria set/2026). Only known short names redirect; anything else
  // falls through to the page (or its 404) as before.
  {
    pattern: /^\/homes\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const mapped = PROPERTY_REDIRECTS[m[1]];
      return mapped && mapped !== m[1] ? `/en/homes/${mapped}` : (null as unknown as string);
    },
  },

  // Guesty engine: /properties/<24-hex listing id> → that home
  {
    pattern: /^\/properties\/([0-9a-f]{24})\/?$/i,
    resolve: (m) => {
      const slug = homeSlugForGuestyId(m[1]);
      return slug ? `/en/homes/${slug}` : "/en/homes";
    },
  },

  // Guesty engine, older layout: /properties/<town>/<title-slug>/<numeric id>
  {
    pattern: /^\/properties\/[^/?#]+\/([^/?#]+)\/\d+\/?$/i,
    resolve: (m) => {
      const slug = homeSlugForTitleSlug(m[1]);
      return slug ? `/en/homes/${slug}` : "/en/homes";
    },
  },

  // Guesty engine search page → the catalogue
  { pattern: /^\/search\/?$/i, resolve: () => "/en/homes" },

  // /properties/<slug> and /rooms/<slug> → /homes/<new-slug>
  {
    pattern: /^\/(properties|rooms)\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const slug = m[2];
      const mapped = PROPERTY_REDIRECTS[slug];
      return mapped ? `/en/homes/${mapped}` : "/en/homes";
    },
  },

  // /adventure/<slug> and /event/<slug> → /experiences/<slug>
  {
    pattern: /^\/(adventure|event)\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const slug = m[2];
      const mapped = EXPERIENCE_REDIRECTS[slug];
      return mapped ? `/en/experiences/${mapped}` : "/en/experiences";
    },
  },

  // /offer/<slug> → /services/<slug>
  {
    pattern: /^\/offer\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const slug = m[1];
      const mapped = SERVICE_REDIRECTS[slug];
      return mapped ? `/en/services/${mapped}` : "/en/concierge";
    },
  },

  // /services/<slug> (Webflow) → /services/<mapped> only for known legacy slugs.
  // Unknown slugs pass through to the SPA (avoids redirect chains via locale-stripping).
  {
    pattern: /^\/services\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const slug = m[1];
      const mapped = SERVICE_REDIRECTS[slug];
      if (!mapped || mapped === slug) return null as unknown as string; // pass through
      return `/en/services/${mapped}`;
    },
  },

  // /locations/<city> → /destinations/<region>
  {
    pattern: /^\/locations\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const slug = m[1];
      const mapped = LOCATION_REDIRECTS[slug];
      return mapped ? `/en/destinations/${mapped}` : "/en/destinations";
    },
  },

  // Preserve a published article and its locale; unknown or unpublished
  // editions retain the existing blog-index fallback.
  {
    pattern: /^\/(?:(en|pt|fr|es|it|fi|de|nl|sv)\/)?journal\/([^/?#]+)\/?$/i,
    resolve: (m) => {
      const language = m[1]?.toLowerCase() ?? "en";
      const slug = m[2];
      return isPublishedBlogSlug(slug, language)
        ? `/${language}/blog/${slug}`
        : `/${language}/blog`;
    },
  },

  // Old WordPress date archives → /en/blog
  { pattern: /^\/\d{4}\/\d{2}\/\d{2}\/?$/, resolve: () => "/en/blog" },
  { pattern: /^\/\d{4}\/\d{2}\/?$/, resolve: () => "/en/blog" },
  { pattern: /^\/\d{4}\/?$/, resolve: () => "/en/blog" },

  // /category/* /tag/* /author/* → /en/blog
  { pattern: /^\/(category|tag|author)\/.+/i, resolve: () => "/en/blog" },

  // /room-type/* → /en/homes
  { pattern: /^\/room-type\/.+/i, resolve: () => "/en/homes" },

  // /hotel-cart, /hotel-checkout, etc → /en/homes
  { pattern: /^\/hotel-(cart|checkout|search|rooms|account|term-condition|thank-you).*/i, resolve: () => "/en/homes" },

  // /new/* (preview path during migration) → strip /new/ prefix
  {
    pattern: /^\/new\/(.+)$/,
    resolve: (m) => {
      const inner = `/${m[1]}`;
      const resolved = resolvePath(inner);
      if (resolved) return resolved;
      // resolvePath returns null for paths that are already live routes, so a
      // null here means the page exists — send the visitor to it. Returning
      // "/en" instead dropped anyone on /new/about at the homepage, losing the
      // page they asked for.
      return inner === "/" ? "/en" : `/en${inner}`;
    },
  },

  // Joomla index.php with page params → home
  { pattern: /^\/index\.php(\?|\/|$)/i, resolve: () => "/en" },

  // /wp-login, /wp-admin → home (these were never legitimate user URLs)
  { pattern: /^\/wp-(login|admin).*/i, resolve: () => "/en" },

  // Legacy *.html / *.php pages without specific redirect → home
  { pattern: /^\/[^/]+\.(html|php)$/i, resolve: () => "/en" },

  // Single segment: the WordPress-era slugs and the aliases above, matched
  // lower-case; a first-class route typed with capitals goes to its
  // lower-case URL. Everything else passes through to the page's 404.
  {
    pattern: /^\/([^/?#.]+)\/?$/,
    resolve: (m) => {
      const raw = m[1];
      const slug = raw.toLowerCase();
      const mapped = LEGACY_SLUG_REDIRECTS[slug] ?? ALIAS_REDIRECTS[slug];
      if (mapped) return mapped;
      if (slug !== raw && FIRST_CLASS_SEGMENTS.has(slug)) return `/en/${slug}`;
      return null as unknown as string; // pass through
    },
  },
];

// === HELPER ===============================================================
/**
 * Resolve a path through the redirect tables. Returns the target path or null
 * if no redirect applies (caller should pass through).
 */
function resolvePath(path: string): string | null {
  // Strip trailing slash for normalization (except root)
  const normalized = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

  // 1) Exact static match
  if (STATIC_REDIRECTS[path]) return STATIC_REDIRECTS[path];
  if (STATIC_REDIRECTS[normalized]) return STATIC_REDIRECTS[normalized];
  // Entries recorded with their trailing slash ("/complaint-book/") also
  // answer without it — they used to fall through to the blog catch-all.
  // Not when the slash-less path is the live route itself ("/about/" →
  // "/en/about"): that one passes through.
  const slashed = STATIC_REDIRECTS[`${normalized}/`];
  if (slashed && slashed !== `/en${normalized}`) return slashed;

  // 2) Pattern rules
  for (const rule of PATTERN_REDIRECTS) {
    const m = path.match(rule.pattern);
    if (m) {
      const target = rule.resolve(m, path);
      if (target) return target;
    }
  }

  return null;
}

/**
 * Express middleware. Mount BEFORE static file handler and SPA catch-all.
 * Issues 301 redirects for legacy URLs from the Webflow / WordPress / Joomla eras.
 *
 * Skips:
 *  - non-GET / non-HEAD requests
 *  - paths that already exist on disk (let static handler win)
 *  - paths starting with /api, /trpc, /admin, /__, /sitemap.xml (server routes)
 */
const SUPPORTED_LANGS = new Set(["en", "pt", "fr", "es", "it", "fi", "de", "nl", "sv"]);

/**
 * Where a request path would be 301-redirected by legacyRedirects, or null if
 * it is served as is. Exported so the sitemap can leave out any URL that
 * redirects — a sitemap must list only final, 200 URLs.
 */
/** /owners (any locale) → the owner site in that language. It used to be an
 *  empty page whose JavaScript sent every language, Portuguese owners
 *  included, to the English site (auditoria out/2026, seo-health-owners-js-
 *  redirect / i18n-copy-11). Same mapping as the footer (siteLinks.ts):
 *  pt → /management/, fr/es/de/it/nl → /management/<lang>/, else English. */
const OWNERS_PATH = /^\/(?:(en|pt|fr|es|it|fi|de|nl|sv)\/)?owners\/?$/i;
export function ownersRedirectTarget(rawPath: string): string | null {
  const m = rawPath.match(OWNERS_PATH);
  if (!m) return null;
  return new URL(managementUrl((m[1] ?? "en").toLowerCase())).pathname;
}

/** /{lang}/management… → the owner site, which lives at /management/ (pt) and
 *  /management/<lang>/ (other languages), never under a site locale. Links
 *  written as /pt/management answered 404. A language right after
 *  "management" (/pt/management/en/) wins over the prefix; anything after it
 *  is kept (/pt/management/contact → /management/contact). */
const MANAGEMENT_UNDER_LOCALE = /^\/(en|pt|fr|es|it|fi|de|nl|sv)\/management(?:\/(.*))?$/i;
const LANG_SEGMENT = /^(en|pt|fr|es|it|fi|de|nl|sv|he|ar|zh)$/i;
export function managementRedirectTarget(rawPath: string): string | null {
  const m = rawPath.match(MANAGEMENT_UNDER_LOCALE);
  if (!m) return null;
  const rest = (m[2] ?? "").split("/").filter(Boolean);
  const lang = rest[0] && LANG_SEGMENT.test(rest[0]) ? rest.shift()!.toLowerCase() : m[1].toLowerCase();
  const base = new URL(managementUrl(lang)).pathname;
  return rest.length ? `${base}${rest.join("/")}${rawPath.endsWith("/") ? "/" : ""}` : base;
}

export function redirectTarget(rawPath: string): string | null {
  // The catalogue's nine existing URLs already have ranking history. Only
  // normalize alternate spelling/trailing slash of this exact page (never a
  // home detail, a homepage, or another route). Query values are preserved
  // by legacyRedirects, including dates, party size and attribution.
  const catalogue = rawPath.match(/^\/([^/]+)\/homes\/*$/i);
  if (catalogue && SUPPORTED_LANGS.has(catalogue[1].toLowerCase())) {
    const canonical = `/${catalogue[1].toLowerCase()}/homes`;
    return rawPath === canonical ? null : canonical;
  }

  // Normalize only the nine established, published destination routes.
  // Leave the index, draft destinations and unknown paths to their own rules.
  const destination = rawPath.match(/^\/([^/]+)\/destinations\/([^/]+)\/*$/i);
  if (destination && SUPPORTED_LANGS.has(destination[1].toLowerCase())
      && (DESTINATION_SEARCH_SLUGS as readonly string[]).includes(destination[2].toLowerCase())) {
    const canonical = `/${destination[1].toLowerCase()}/destinations/${destination[2].toLowerCase()}`;
    return rawPath === canonical ? null : canonical;
  }

  // Normalize only unambiguous spelling variants of editorial collections.
  // Existing canonical slugs are unchanged; preserve all query parameters.
  const collection = rawPath.match(/^\/([^/]+)\/collections\/([^/]+)\/*$/i);
  if (collection && SUPPORTED_LANGS.has(collection[1].toLowerCase())
      && (COLLECTION_EDITORIAL_SLUGS as readonly string[]).includes(collection[2].toLowerCase())) {
    const canonical = `/${collection[1].toLowerCase()}/collections/${collection[2].toLowerCase()}`;
    return rawPath === canonical ? null : canonical;
  }

  const owners = ownersRedirectTarget(rawPath);
  if (owners) return owners;
  const management = managementRedirectTarget(rawPath);
  if (management) return management;

  // Try bare path first (covers most legacy URLs)
  let target = resolvePath(rawPath);

  // If bare path didn't match, try stripping locale prefix and re-matching.
  // This catches locale-prefixed old URLs like /en/properties/slug → /en/homes/new-slug
  if (!target) {
    const segments = rawPath.split("/").filter(Boolean);
    if (segments.length >= 1 && SUPPORTED_LANGS.has(segments[0].toLowerCase())) {
      const lang = segments[0].toLowerCase();
      const barePath = "/" + segments.slice(1).join("/");
      const bareTarget = segments.length >= 2 ? resolvePath(barePath) : null;
      if (bareTarget) {
        // Replace the /en/ prefix in the target with the original locale
        // (legacy targets are hardcoded to /en/... so swap to the current locale)
        target = bareTarget.replace(/^\/en(\/|$)/, `/${lang}$1`);
      } else if (segments[0] !== lang) {
        // "/EN/homes" → "/en/homes": one URL per page, lower-case locale.
        target = `/${lang}${barePath === "/" ? "" : rawPath.slice(rawPath.indexOf("/", 1))}`;
      }
    }
  }

  if (!target || target === rawPath) return null;
  return target;
}

export function legacyRedirects(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET" && req.method !== "HEAD") return next();

  const rawPath = req.path;

  // Skip server-internal paths
  if (
    rawPath.startsWith("/api/") ||
    rawPath.startsWith("/trpc/") ||
    rawPath.startsWith("/__") ||
    rawPath === "/sitemap.xml" ||
    rawPath === "/robots.txt"
  ) {
    return next();
  }

  const query = req.url.includes("?") ? req.url.substring(req.url.indexOf("?")) : "";
  const target = redirectTarget(rawPath);
  if (!target) return next();
  // The Location carries this visitor's query; never let a shared cache keyed
  // without tracking parameters hand it to the next one (lib/trackingParams).
  noStoreIfTracked(res, query);

  // An old booking-engine URL whose Guesty id the index doesn't know yet
  // would fall back to the catalogue. Ask the live store once before
  // settling for that (it is cached, so this is cheap after the first call).
  const guestyId = rawPath.match(/\/properties\/([0-9a-f]{24})\/?$/i)?.[1];
  if (guestyId && !homeSlugForGuestyId(guestyId) && liveHomesLoader) {
    liveHomesLoader()
      .then((homes) => { registerLiveHomes(homes); })
      .catch(() => { /* keep the catalogue fallback */ })
      .finally(() => res.redirect(301, `${redirectTarget(rawPath) ?? target}${query}`));
    return;
  }

  // Preserve query string (e.g., utm_*) on redirect
  res.redirect(301, `${target}${query}`);
}

/** Set at boot: returns the homes the site publishes (properties-store). */
let liveHomesLoader: (() => Promise<Array<{ guestyId?: unknown; slug?: unknown }>>) | null = null;
export function setLiveHomesLoader(fn: typeof liveHomesLoader): void {
  liveHomesLoader = fn;
}

// Export for tests
export const __testing = {
  resolvePath,
  PROPERTY_REDIRECTS,
  EXPERIENCE_REDIRECTS,
  SERVICE_REDIRECTS,
  LOCATION_REDIRECTS,
  STATIC_REDIRECTS,
  PATTERN_REDIRECTS,
  LEGACY_SLUG_REDIRECTS,
  ALIAS_REDIRECTS,
};

import { SEASONAL_COLLECTIONS, isSeasonalSlug } from '../../shared/seasonalCollections';
import { COLLECTION_EDITORIAL_SLUGS } from '../../shared/collectionSearchSlugs';
import { buildDestinationGraph } from '../../shared/destinationSchema';
import { destinationSearchCopy, withDestinationSearchCopy } from '../../shared/destinationSearchCopy';
import { destinationHomesHref } from '../../shared/destinationNavigation';
import { homesSeoContent } from '../../shared/homesSeo';
import { BoundedMap } from "../lib/boundedMap";
import { languageEntryHtml, shouldSelectLanguage } from "../lib/languageEntry";
import { experienceSearchCopy } from '../../shared/experienceSearchCopy';
import { servicePlanning } from '../../shared/servicePlanning';
import { blogLanguages, blogLanguageRedirect } from '../../shared/blogPublication';
import { journalLocale } from '../../shared/journal';
import { getJournalArticle, getJournalArticlePage, getJournalIndex } from '../services/journal';
import { articlePhotos, stripPhotoLines } from '../../shared/articlePhotos';
import { reviewedArticleDate } from '../../shared/articleNavigation';
import { displayedAggregate } from '../../shared/reviewStats';
import { corporateSchema } from '../../shared/corporateSchema';
import { deepMerge } from '../../client/src/lib/deepMerge';
import { vacationRentalSchema } from '../../shared/vacationRentalSchema';
import express, { type Express } from "express";
import { HOME_COUNT_LABEL } from "@shared/brandFacts";
import { getDisplayName } from "@shared/displayName";
import { serviceRouteSlug } from '@shared/serviceRoutes';
import { legalPageMetaEntries, pageMetaEntries } from '@shared/legalPageMeta';
import { cancellationPolicyPageMeta } from '@shared/cancellationPolicy';
import { PROPERTY_DESCRIPTION, PROPERTY_TITLE, asSentence, propertyPageMeta, propertyPageName, truncateWords } from '@shared/propertyMeta';
import { mergePropertyOverrides, propertyOverrideFor, propertyOverrideKey } from '@shared/propertyLocalization';
import { buildPdpFaq, faqPageNode, interpolate, type FaqTranslate } from '@shared/pdpFaq';
import { placePhrases } from '@shared/regionPhrases';
import fs from "fs";
import { type Server } from "http";
import { nanoid } from "nanoid";
import path from "path";
import { pathToFileURL } from "node:url";
import { createServer as createViteServer } from "vite";
import viteConfig from "../../vite.config";
import { isNonIndexableHost } from "../lib/hosts.js";
import { htmlCacheHeaders, isPrivateHtmlPath } from "../lib/htmlCache";
import { BOOKING_ROUTE, clientPageStatus, normalisePagePath } from "../lib/clientRoutes";
import { noStoreIfTracked, ssrRenderUrl } from "../lib/trackingParams";
import { GUESTY_IMAGE_ORIGIN, injectBeforeBodyEnd, injectIntoHead, needsGuestyPreconnect, routeAssets, routeModulePreloadScript, routeStyleTags, type ViteManifest } from "../lib/routeAssets";
import { SSR_UNPRICED_RENDER_TTL_MS, guestyIdsOf, readFromPricesForSsr, readPdpFromPriceForSsr, unpricedPdpListing } from "../lib/ssrFromPrices";
import { onListingPriceChanged } from "../lib/listingPriceEvents";
import { setStaticFileHeaders } from "../lib/security-headers";
import { partnerPhotoAlias } from "../lib/partnerPhotos";

/** Server-side rendering kill-switch. SSR is ON by default (phases 0-3 shipped,
 *  tested, hydration verified clean); set the Render env var SSR_ENABLED=false to
 *  instantly roll back to the CSR shell — no redeploy needed. Any SSR render error
 *  already falls back to CSR per-request, so this switch is only for a full revert. */
const SSR_ENABLED = process.env.SSR_ENABLED !== "false";

export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  // vite.config exports a function of ConfigEnv (command/isSsrBuild); resolve
  // it before spreading — spreading the function itself yields an empty config
  // (no root/plugins), which broke every module request in local dev.
  const resolvedViteConfig = await (typeof viteConfig === "function"
    ? (viteConfig as any)({ command: "serve", mode: "development", isSsrBuild: false })
    : viteConfig);

  const vite = await createViteServer({
    ...resolvedViteConfig,
    configFile: false,
    server: serverOptions,
    appType: "custom",
  });

  // As in production: a partner home's photos under their public address.
  app.use("/homes/photos", partnerPhotoAlias(partnerPhotoFolder));
  app.use(vite.middlewares);
  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "../..",
        "client",
        "index.html"
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`
      );
      let page = await vite.transformIndexHtml(url, template);

      // Inject per-request locale tags so dev mirrors prod SEO behavior.
      const rawPath = url.split("?")[0];
      const first = rawPath.split('/').filter(Boolean)[0]?.toLowerCase();
      const devLang = first && ALL_LANGS.includes(first) ? first : 'en';
      const devStripped = first && ALL_LANGS.includes(first)
        ? ('/' + rawPath.split('/').filter(Boolean).slice(1).join('/') || '/')
        : rawPath;
      page = injectLocaleTags(page, { lang: devLang, pagePath: devStripped });

      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

/** The folder on disk behind a partner home's public photo folder. Loaded on
 *  first use, like every other read of the property store in this file. */
const partnerPhotoFolder = async (publicFolder: string) =>
  (await import("../services/properties-store")).partnerPhotoFolder(publicFolder);

const BOT_UA_RE = /googlebot|google-extended|googleother|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|applebot|applebot-extended|ia_archiver|gptbot|oai-searchbot|chatgpt-user|perplexitybot|perplexity-user|claudebot|claude-web|anthropic-ai|ccbot|meta-externalagent|bytespider|amazonbot|diffbot/i;

let _cachedIndexHtml: string | null = null;

/** In-memory cache for dynamic route meta (properties, blog posts, etc.)
 *  so we can inject OG tags for ALL requests without hitting DB every time.
 *  TTL: 10 min — stale meta is better than wrong/missing meta. */
const DYNAMIC_META_TTL_MS = 10 * 60 * 1000;
type DynamicMeta = {
  title: string;
  description: string;
  image?: string;
  url: string;
  type?: string;
  /** Optional JSON-LD graph to inject server-side. domId matches the client
   *  StructuredData convention (`sd-{id}`) so hydration replaces it cleanly. */
  schemaDomId?: string;
  schemaGraph?: Record<string, unknown>;
  /** Optional crawlable body HTML — injected into a #seo-content block that an
   *  inline script removes before React mounts (JS-less crawlers keep it). */
  bodyHtml?: string;
};
const dynamicMetaCache = new Map<string, { expiresAt: number; meta: DynamicMeta | null }>();

/** Cached property data from JSON files (Guesty sync / static fallback).
 *  Properties are NOT in the DB — they come from getPropertiesForSite().
 *  Map: slug → property object. Refreshed every 10 min. */
let _propertySlugMap: { expiresAt: number; data: Map<string, any> } | null = null;
async function getPropertyBySlugCached(slug: string): Promise<any | null> {
  if (!_propertySlugMap || Date.now() > _propertySlugMap.expiresAt) {
    try {
      const { getPropertiesForSite } = await import("../services/properties-store");
      const properties = await getPropertiesForSite();
      const map = new Map<string, any>();
      for (const p of properties) {
        if (p.slug) map.set(p.slug, p);
      }
      _propertySlugMap = { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data: map };
    } catch (err) {
      console.error("[Meta] Failed to load property data for meta injection:", err);
      return null;
    }
  }
  return _propertySlugMap.data.get(slug) ?? null;
}

/** Cached service data from JSON file (services.json).
 *  Services live in client/src/data/services.json (NOT in DB).
 *  Map: slug → service object. Refreshed every 10 min. */
let _serviceSlugMap: { expiresAt: number; data: Map<string, any> } | null = null;
async function getServiceBySlugCached(slug: string, lang = 'en'): Promise<any | null> {
  if (!_serviceSlugMap || Date.now() > _serviceSlugMap.expiresAt) {
    try {
      const svcPath = path.join(process.cwd(), "client", "src", "data", "services.json");
      const raw = fs.readFileSync(svcPath, "utf-8");
      const data = JSON.parse(raw);
      const map = new Map<string, any>();
      // services.json has shape { services: [...], activities: [...] }
      const all = [...(data.services || []), ...(data.activities || [])];
      for (const svc of all) {
        if (svc.slug) map.set(svc.slug, svc);
      }
      // Match the public concierge catalogue, including slugs that have no
      // legacy services.json entry. Names/images must match the landing page.
      const productPath = path.join(process.cwd(), 'client', 'src', 'data');
      const products = JSON.parse(fs.readFileSync(path.join(productPath, 'products.json'), 'utf-8'));
      const translations = JSON.parse(fs.readFileSync(path.join(productPath, 'products.i18n.json'), 'utf-8'));
      for (const product of products.filter((p: any) => p.type === 'service' && p.isActive)) {
        const canonicalSlug = serviceRouteSlug(product.slug);
        for (const slug of new Set([product.slug, canonicalSlug])) {
          map.set(slug, { ...product, slug: canonicalSlug });
          for (const [locale, override] of Object.entries(translations[product.slug] || {})) {
            map.set(`${locale}:${slug}`, { ...product, ...(override as object), slug: canonicalSlug });
          }
        }
      }
      _serviceSlugMap = { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data: map };
    } catch (err) {
      console.error("[Meta] Failed to load service data for meta injection:", err);
      return null;
    }
  }
  return _serviceSlugMap.data.get(`${lang}:${slug}`) ?? _serviceSlugMap.data.get(slug) ?? null;
}

/** Cached experience data from JSON file (experienceDetails.json).
 *  Map: slug → experience object. Refreshed every 10 min. */
let _experienceSlugMap: { expiresAt: number; data: Map<string, any> } | null = null;
async function getExperienceBySlugCached(slug: string): Promise<any | null> {
  if (!_experienceSlugMap || Date.now() > _experienceSlugMap.expiresAt) {
    try {
      // Use process.cwd() for consistent path resolution in both dev and production
      const expPath = path.join(process.cwd(), "client", "src", "data", "experienceDetails.json");
      const raw = fs.readFileSync(expPath, "utf-8");
      const data = JSON.parse(raw);
      const map = new Map<string, any>();
      for (const exp of (data.experiences || [])) {
        if (exp.slug) map.set(exp.slug, exp);
      }
      _experienceSlugMap = { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data: map };
    } catch (err) {
      console.error("[Meta] Failed to load experience data for meta injection:", err);
      return null;
    }
  }
  return _experienceSlugMap.data.get(slug) ?? null;
}

/** Experience details are authored in English; experienceDetails.i18n/<lang>.json
 *  holds the per-language fields (name, tagline, seoDescription…). The meta
 *  path read only the English file, so /pt and /es experience pages served an
 *  English title and description (auditoria set/2026). */
const _experienceOverrides = new Map<string, { expiresAt: number; data: Record<string, any> }>();
function localizeExperienceForMeta(exp: any, lang: string): any {
  if (!exp?.slug || lang === "en") return exp;
  let cached = _experienceOverrides.get(lang);
  if (!cached || Date.now() > cached.expiresAt) {
    let data: Record<string, any> = {};
    try {
      data = JSON.parse(fs.readFileSync(path.join(process.cwd(), "client", "src", "data", "experienceDetails.i18n", `${lang}.json`), "utf-8"));
    } catch { data = {}; }
    cached = { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data };
    _experienceOverrides.set(lang, cached);
  }
  const ov = cached.data[exp.slug];
  return ov ? deepMerge(exp, ov) : exp;
}

/** Blog articles live in client/src/data/blog.json (NOT the DB); per-locale
 *  overrides in client/src/data/blog.i18n/<lang>.json (slug → fields). Returns
 *  the article with the active language's title/excerpt/content/seo* applied so
 *  bots get the localised meta + body. */
const _i18nOverrides = new Map<string, { expiresAt: number; data: Record<string, any> }>();
function loadI18nOverrides(kind: "properties", lang: string): Record<string, any> {
  const code = (lang || "en").split("-")[0];
  if (code === "en") return {};
  const cacheKey = `${kind}:${code}`;
  const cached = _i18nOverrides.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.data;
  let data: Record<string, any> = {};
  try {
    const p = path.join(process.cwd(), "client", "src", "data", `${kind}.i18n`, `${code}.json`);
    data = JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch { data = {}; }
  _i18nOverrides.set(cacheKey, { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data });
  return data;
}
async function getBlogArticleBySlugCached(slug: string, lang: string): Promise<any | null> {
  return getJournalArticle(slug, lang);
}

/** Destinations live in client/src/data/destinations.json; overrides in
 *  destinations.i18n/<lang>.json ({ slug: fields }). Returns { name, desc }
 *  in the active language for meta. */
let _destinations: { expiresAt: number; data: Map<string, any> } | null = null;
const _destOverrides = new Map<string, { expiresAt: number; data: Record<string, any> }>();
async function getDestinationBySlugCached(slug: string, lang: string): Promise<any | null> {
  try {
    if (!_destinations || Date.now() > _destinations.expiresAt) {
      const p = path.join(process.cwd(), "client", "src", "data", "destinations.json");
      const arr = JSON.parse(fs.readFileSync(p, "utf-8"));
      const map = new Map<string, any>();
      for (const d of (Array.isArray(arr) ? arr : [])) if (d.slug) map.set(d.slug, d);
      _destinations = { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data: map };
    }
    const base = _destinations.data.get(slug);
    if (!base) return null;
    const code = (lang || "en").split("-")[0];
    // One file per language ({ slug: fields }) — same layout the client loads.
    let ovByLang = _destOverrides.get(code);
    if (code !== "en" && (!ovByLang || Date.now() > ovByLang.expiresAt)) {
      let data: Record<string, any> = {};
      try {
        const p = path.join(process.cwd(), "client", "src", "data", "destinations.i18n", `${code}.json`);
        data = JSON.parse(fs.readFileSync(p, "utf-8"));
      } catch { data = {}; }
      ovByLang = { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, data };
      _destOverrides.set(code, ovByLang);
    }
    const ov = code === "en" ? null : ovByLang?.data[slug];
    const name = ov?.name || base.name || slug;
    // Resolve the same localized commercial copy and FAQ as DestinationDetail.
    const merged = deepMerge(base, ov || {});
    const localized = withDestinationSearchCopy(merged, code);
    const seoTitle = (localized.seoTitle || "").trim();
    const description = localized !== merged
      ? localized.seoDescription
      : ov?.seoDescription || ov?.description || base.seoDescription || base.description || base.tagline || "";
    const desc = truncateWords(description, 155);
    return desc ? { ...localized, name, desc, seoTitle: seoTitle || undefined } : null;
  } catch (err) {
    console.error("[Meta] Failed to load destination data for meta injection:", err);
    return null;
  }
}

function getCachedDynamicMeta(key: string) {
  const cached = dynamicMetaCache.get(key);
  if (!cached) return undefined; // not cached
  if (Date.now() > cached.expiresAt) {
    dynamicMetaCache.delete(key);
    return undefined;
  }
  return cached.meta; // may be null (= route was checked but no DB record found)
}

function setCachedDynamicMeta(key: string, meta: DynamicMeta | null) {
  dynamicMetaCache.set(key, { expiresAt: Date.now() + DYNAMIC_META_TTL_MS, meta });
}

function isBotRequest(req: import('express').Request): boolean {
  return BOT_UA_RE.test(req.headers['user-agent'] ?? '');
}

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ── SEO: locale tags ──────────────────────────────────────────────────────
   Every HTML response (human or bot) carries per-request hreflang + canonical
   so Google treats /en/, /pt/, /fr/ … as distinct indexable versions instead
   of deduping them to the English root. */

const BOT_BASE_URL = 'https://www.portugalactive.com';

/** Short lang code → BCP-47 region tag used in hreflang attributes.
 *  Google recommends region tags where they aid disambiguation; we use the
 *  generic language code too so any region matches. */
const HREFLANG_REGION: Record<string, string> = {
  en: 'en-GB', pt: 'pt-PT', es: 'es-ES', fr: 'fr-FR',
  de: 'de-DE', it: 'it-IT', nl: 'nl-NL', fi: 'fi-FI', sv: 'sv-SE',
};

/** og:locale tag values. */
const OG_LOCALE: Record<string, string> = {
  en: 'en_GB', pt: 'pt_PT', es: 'es_ES', fr: 'fr_FR',
  de: 'de_DE', it: 'it_IT', nl: 'nl_NL', fi: 'fi_FI', sv: 'sv_SE',
};

const ALL_LANGS = ['en', 'pt', 'fr', 'es', 'it', 'fi', 'de', 'nl', 'sv'];

/** Build the full alternate-language link block for a given page path. */
function buildHreflangBlock(pagePath: string, languages = ALL_LANGS): string {
  const suffix = pagePath === '/' ? '' : pagePath;
  const langLinks = languages.map(l => {
    // emit both generic ("pt") and regional ("pt-PT") — Google picks the best match
    const generic = `    <link rel="alternate" hreflang="${l}" href="${BOT_BASE_URL}/${l}${suffix}" />`;
    const regional = `    <link rel="alternate" hreflang="${HREFLANG_REGION[l]}" href="${BOT_BASE_URL}/${l}${suffix}" />`;
    return `${generic}\n${regional}`;
  }).join('\n');
  const xDefault = `    <link rel="alternate" hreflang="x-default" href="${BOT_BASE_URL}/en${suffix}" />`;
  return `${langLinks}\n${xDefault}`;
}

/** Inject per-request locale signals: <html lang>, hreflang alternates,
 *  canonical URL, og:url, og:locale. Safe to run on any HTML response. */
function injectLocaleTags(html: string, opts: { lang: string; pagePath: string; languages?: string[] }): string {
  const lang = ALL_LANGS.includes(opts.lang) ? opts.lang : 'en';
  const pagePath = opts.pagePath;
  const url = `${BOT_BASE_URL}/${lang}${pagePath === '/' ? '' : pagePath}`;
  const urlEsc = escAttr(url);
  const ogLocale = OG_LOCALE[lang] ?? 'en_GB';

  // 1. <html lang="…">
  html = html.replace(/<html\s+lang="[^"]*"/i, `<html lang="${lang}"`);

  // 2. Replace the full hreflang block (any existing <link rel="alternate" hreflang=…>)
  //    with the canonical 9-lang + 9-region + x-default set.
  //    Strategy: remove every existing hreflang link, then re-insert before </head>.
  html = html.replace(/\s*<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*\/?>\s*/g, '\n');
  const block = buildHreflangBlock(pagePath, opts.languages);
  // Insert just before the canonical link so tags stay grouped
  if (/<link rel="canonical"/.test(html)) {
    html = html.replace(/(<link rel="canonical"[^>]*>)/, `${block}\n    $1`);
  } else {
    // Fallback: insert before </head>
    html = html.replace(/<\/head>/, `${block}\n  </head>`);
  }

  // 3. canonical → per-locale URL
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, (_m, o, c) => `${o}${urlEsc}${c}`);

  // 4. og:url → per-locale URL
  html = html.replace(/(<meta property="og:url" content=")[^"]*(")/, (_m, o, c) => `${o}${urlEsc}${c}`);

  // 5. og:locale → per-locale tag
  html = html.replace(/(<meta property="og:locale" content=")[^"]*(")/, (_m, o, c) => `${o}${ogLocale}${c}`);

  return html;
}

/** Per-language localized page meta. English is the source of truth; other
 *  languages hold translated titles + descriptions for the main static
 *  routes. Missing entries fall back to English. */
type MetaEntry = { title: string; description: string };
const PAGE_META: Record<string, Record<string, MetaEntry>> = {
  '/': {
    en: { title: 'Luxury Villas & Private Homes in Portugal | Portugal Active',
          description: '{{homes}} luxury villas and private homes in Minho, Porto, Douro, Lisbon, Alentejo and Algarve. The privacy of a home, the service of a hotel. Book direct.' },
    pt: { title: 'Casas e Villas de Luxo em Portugal | Portugal Active',
          description: 'Casas de férias de luxo no Minho, Porto, Douro, Lisboa, Alentejo e Algarve. A privacidade de uma casa, o serviço de um hotel. Reserve direto.' },
    es: { title: 'Villas y Casas de Lujo en Portugal | Portugal Active',
          description: '{{homes}} villas y casas de lujo en Minho, Oporto, Duero, Lisboa, Alentejo y Algarve. La privacidad de una casa, el servicio de un hotel. Reserve directo.' },
    fr: { title: 'Villas et Maisons de Luxe au Portugal | Portugal Active',
          description: "{{homes}} villas et maisons de luxe au Minho, à Porto, Lisbonne, en Alentejo et en Algarve. L'intimité d'une maison, le service d'un hôtel. Réservez en direct." },
    de: { title: 'Luxusvillen & Ferienhäuser in Portugal | Portugal Active',
          description: '{{homes}} Luxusvillen und Ferienhäuser in Minho, Porto, Lissabon, Alentejo und Algarve. Die Privatsphäre eines Hauses, der Service eines Hotels. Direkt buchen.' },
    it: { title: 'Ville e Case di Lusso in Portogallo | Portugal Active',
          description: '{{homes}} ville e case di lusso tra Minho, Porto, Douro, Lisbona, Alentejo e Algarve. La privacy di una casa, il servizio di un hotel. Prenota diretto.' },
    nl: { title: "Luxevilla's & Vakantiehuizen in Portugal | Portugal Active",
          description: "{{homes}} luxevilla's en vakantiehuizen in Minho, Porto, Lissabon, Alentejo en de Algarve. De privacy van een huis, de service van een hotel. Boek direct." },
    fi: { title: 'Luksushuvilat ja Lomakodit Portugalissa | Portugal Active',
          description: '{{homes}} luksushuvilaa ja lomakotia Minhossa, Portossa, Lissabonissa, Alentejossa ja Algarvessa. Kodin yksityisyys, hotellin palvelu. Varaa suoraan.' },
    sv: { title: 'Lyxvillor & Semesterhus i Portugal | Portugal Active',
          description: '{{homes}} lyxvillor och semesterhus i Minho, Porto, Douro, Lissabon, Alentejo och Algarve. Ett hems avskildhet, ett hotells service. Boka direkt.' },
  },
  '/destinations': {
    en: { title: "Where to Stay in Portugal: Regions & Villas | Portugal Active", description: "Find your place in Portugal: compare beach, nature and wine regions, discover holiday homes and plan your stay with help from our local team." },
    pt: { title: "Onde Ficar em Portugal: Regiões e Casas | Portugal Active", description: "Encontre o seu lugar em Portugal: compare regiões de praia, natureza e vinho, descubra casas de férias e planeie a estadia com a nossa equipa local." },
    es: { title: "Destinos en Portugal y Casas de Vacaciones | Portugal Active", description: "Compara Minho, Oporto y Duero, Lisboa, Alentejo y Algarve. Consulta guías locales, descubre casas y elige cuándo viajar a Portugal." },
    fr: { title: "Destinations au Portugal et Villas de Vacances | Portugal Active", description: "Comparez Minho, Porto et Douro, Lisbonne, Alentejo et Algarve. Consultez nos guides locaux, découvrez des villas et choisissez quand partir au Portugal." },
    de: { title: "Reiseziele und Ferienhäuser in Portugal | Portugal Active", description: "Vergleichen Sie Minho, Porto und Douro, Lissabon, Alentejo und Algarve. Entdecken Sie lokale Reiseführer, Ferienhäuser und passende Reisezeiten für Portugal." },
    it: { title: "Destinazioni e Case Vacanza in Portogallo | Portugal Active", description: "Confronta Minho, Porto e Douro, Lisbona, Alentejo e Algarve. Esplora guide locali, scopri case e scegli quando visitare il Portogallo." },
    nl: { title: "Bestemmingen en Vakantiehuizen in Portugal | Portugal Active", description: "Vergelijk Minho, Porto en Douro, Lissabon, Alentejo en Algarve. Lees lokale gidsen, ontdek vakantiehuizen en kies de juiste reisperiode voor Portugal." },
    fi: { title: "Kohteet ja Loma-asunnot Portugalissa | Portugal Active", description: "Vertaa Minhoa, Portoa ja Douroa, Lissabonia, Alentejoa ja Algarvea. Lue paikallisoppaita, löydä loma-asuntoja ja valitse sopiva aika Portugalin-matkalle." },
    sv: { title: "Resmål och Semesterhus i Portugal | Portugal Active", description: "Jämför Minho, Porto och Douro, Lissabon, Alentejo och Algarve. Läs lokala guider, upptäck semesterhus och välj när du vill resa till Portugal." },
  },
  '/services': {
    en: { title: 'Luxury Concierge Services | Private Chef, Spa, Transfers | Portugal Active',
          description: 'Elevate your villa stay with private chef, in-house spa, airport transfers, and bespoke experiences. Book alongside your villa.' },
    pt: { title: 'Serviços de Concierge de Luxo | Chef Privado, Spa, Transfers | Portugal Active',
          description: 'Eleve a sua estadia com chef privado, spa ao domicílio, transfers aeroporto e experiências à medida. Reserve junto com a sua casa.' },
    es: { title: 'Servicios de Conserjería de Lujo | Chef Privado, Spa, Traslados | Portugal Active',
          description: 'Eleva tu estancia con chef privado, spa a domicilio, traslados al aeropuerto y experiencias a medida. Reserva junto con tu villa.' },
    fr: { title: 'Conciergerie de Luxe | Chef Privé, Spa, Transferts | Portugal Active',
          description: 'Sublimez votre séjour avec chef privé, spa à domicile, transferts aéroport et expériences sur mesure. Réservez avec votre villa.' },
    de: { title: 'Luxus-Concierge-Services | Privatkoch, Spa, Transfers | Portugal Active',
          description: 'Veredeln Sie Ihren Aufenthalt mit Privatkoch, Haus-Spa, Flughafentransfers und individuellen Erlebnissen. Buchen Sie zusammen mit Ihrer Villa.' },
    it: { title: 'Servizi di Concierge di Lusso | Chef Privato, Spa, Trasferimenti | Portugal Active',
          description: 'Arricchisci il tuo soggiorno con chef privato, spa in villa, trasferimenti aeroporto ed esperienze su misura. Prenota insieme alla tua villa.' },
    nl: { title: 'Luxe Conciërgediensten | Privékok, Spa, Transfers | Portugal Active',
          description: 'Verhef je verblijf met privékok, in-house spa, luchthaventransfers en exclusieve ervaringen. Boek samen met je villa.' },
    fi: { title: 'Luksus-conciergepalvelut | Yksityiskokki, Kylpylä, Kuljetukset | Portugal Active',
          description: 'Kruunaa huvilalomasi yksityiskokilla, kotikylpylällä, lentokenttäkuljetuksilla ja räätälöidyillä elämyksillä. Varaa huvilan kanssa.' },
    sv: { title: 'Lyxiga Concierge-tjänster | Privat Kock, Spa, Transfer | Portugal Active',
          description: 'Lyft din vistelse med privat kock, hemspa, flygplatstransfer och skräddarsydda upplevelser. Boka tillsammans med din villa.' },
  },
  '/experiences': {
    en: { title: 'Adventure Activities in Portugal | Horse Riding, Canyoning & Surf | Portugal Active',
          description: 'Explore guided experiences in Portugal: horseback riding, canyoning, surfing, paddleboarding and more. Compare locations, durations and starting prices.' },
    pt: { title: 'Aventuras em Portugal | Equitação, Canyoning e Surf | Portugal Active',
          description: 'Atividades de aventura guiadas em todo Portugal — equitação, canyoning, surf, caminhadas, provas de vinho e mais. Reserve direto no Minho, Porto ou Algarve.' },
    es: { title: 'Aventuras en Portugal | Equitación, Barranquismo y Surf | Portugal Active',
          description: 'Actividades de aventura guiadas en todo Portugal — equitación, barranquismo, surf, senderismo, catas de vino y más. Reserva directo en Miño, Oporto o Algarve.' },
    fr: { title: 'Aventures au Portugal | Équitation, Canyoning et Surf | Portugal Active',
          description: 'Activités d\'aventure guidées à travers le Portugal — équitation, canyoning, surf, randonnée, œnotourisme et plus. Réservation directe au Minho, Porto ou Algarve.' },
    de: { title: 'Abenteueraktivitäten in Portugal | Reiten, Canyoning & Surfen | Portugal Active',
          description: 'Geführte Abenteueraktivitäten in ganz Portugal — Reiten, Canyoning, Surfen, Wandern, Weintouren und mehr. Direkt buchen in Minho, Porto oder Algarve.' },
    it: { title: 'Avventure in Portogallo | Equitazione, Canyoning e Surf | Portugal Active',
          description: 'Attività d\'avventura guidate in tutto il Portogallo — equitazione, canyoning, surf, escursioni, tour del vino e altro. Prenota diretto a Minho, Porto o Algarve.' },
    nl: { title: 'Avonturen in Portugal | Paardrijden, Canyoning & Surfen | Portugal Active',
          description: 'Begeleide avonturenactiviteiten in heel Portugal — paardrijden, canyoning, surfen, wandelen, wijntochten en meer. Direct boeken in Minho, Porto of Algarve.' },
    fi: { title: 'Seikkailut Portugalissa | Ratsastus, Canyoning ja Surffaus | Portugal Active',
          description: 'Opastetut seikkailuaktiviteetit ympäri Portugalia — ratsastus, canyoning, surffaus, vaellus, viinikierrokset ja muuta. Varaa suoraan Minhossa, Portossa tai Algarvessa.' },
    sv: { title: 'Äventyr i Portugal | Ridning, Canyoning & Surf | Portugal Active',
          description: 'Guidade äventyrsaktiviteter runt om i Portugal — ridning, canyoning, surf, vandring, vintouring med mera. Boka direkt i Minho, Porto eller Algarve.' },
  },
  '/adventures': {
    en: { title: 'Adventures in Portugal — Horseback Riding, Off-Road, Water Sports | Portugal Active',
          description: 'Discover unique adventure experiences across Portugal. From horseback riding in the Alentejo to off-road tours in the Algarve. Book private, curated experiences for families and groups.' },
    pt: { title: 'Aventuras em Portugal | Equitação, Canyoning e Surf | Portugal Active',
          description: 'Atividades de aventura guiadas em todo Portugal — equitação, canyoning, surf, caminhadas, provas de vinho e mais. Reserve direto no Minho, Porto ou Algarve.' },
    es: { title: 'Aventuras en Portugal | Equitación, Barranquismo y Surf | Portugal Active',
          description: 'Actividades de aventura guiadas en todo Portugal — equitación, barranquismo, surf, senderismo, catas de vino y más. Reserva directo en Miño, Oporto o Algarve.' },
    fr: { title: 'Aventures au Portugal | Équitation, Canyoning et Surf | Portugal Active',
          description: 'Activités d\'aventure guidées à travers le Portugal — équitation, canyoning, surf, randonnée, œnotourisme et plus. Réservation directe au Minho, Porto ou Algarve.' },
    de: { title: 'Abenteueraktivitäten in Portugal | Reiten, Canyoning & Surfen | Portugal Active',
          description: 'Geführte Abenteueraktivitäten in ganz Portugal — Reiten, Canyoning, Surfen, Wandern, Weintouren und mehr. Direkt buchen in Minho, Porto oder Algarve.' },
    it: { title: 'Avventure in Portogallo | Equitazione, Canyoning e Surf | Portugal Active',
          description: 'Attività d\'avventura guidate in tutto il Portogallo — equitazione, canyoning, surf, escursioni, tour del vino e altro. Prenota diretto a Minho, Porto o Algarve.' },
    nl: { title: 'Avonturen in Portugal | Paardrijden, Canyoning & Surfen | Portugal Active',
          description: 'Begeleide avonturenactiviteiten in heel Portugal — paardrijden, canyoning, surfen, wandelen, wijntochten en meer. Direct boeken in Minho, Porto of Algarve.' },
    fi: { title: 'Seikkailut Portugalissa | Ratsastus, Canyoning ja Surffaus | Portugal Active',
          description: 'Opastetut seikkailuaktiviteetit ympäri Portugalia — ratsastus, canyoning, surffaus, vaellus, viinikierrokset ja muuta. Varaa suoraan Minhossa, Portossa tai Algarvessa.' },
    sv: { title: 'Äventyr i Portugal | Ridning, Canyoning & Surf | Portugal Active',
          description: 'Guidade äventyrsaktiviteter runt om i Portugal — ridning, canyoning, surf, vandring, vintouring med mera. Boka direkt i Minho, Porto eller Algarve.' },
  },
  '/corporate-retreats': {
    en: { title: "Corporate retreats and team building in Portugal | Portugal Active", description: "Bring the team together around a shared table, a working session and time outdoors. Plan a private villa stay or a team event with Portugal Active." },
    pt: { title: "Eventos de empresa e team building em Portugal | Portugal Active", description: "Junte a equipa à mesa, numa sessão de trabalho e ao ar livre. Planeie uma estadia numa casa privada ou um evento de equipa com a Portugal Active." },
    es: { title: "Eventos de empresa y team building en Portugal | Portugal Active", description: "Reúne al equipo alrededor de una mesa, una sesión de trabajo y tiempo al aire libre. Planea una estancia en una casa privada o un evento con Portugal Active." },
    fr: { title: "Séminaires et team building au Portugal | Portugal Active", description: "Réunissez votre équipe autour d’une table, d’une séance de travail et d’activités en plein air. Organisez un séjour en maison privée ou un événement avec Portugal Active." },
    de: { title: "Firmenreisen und Teambuilding in Portugal | Portugal Active", description: "Bringen Sie Ihr Team an einem Tisch, bei einer Arbeitssitzung und draußen zusammen. Planen Sie einen Aufenthalt im privaten Ferienhaus oder ein Teamevent mit Portugal Active." },
    it: { title: "Eventi aziendali e team building in Portogallo | Portugal Active", description: "Riunisci il team intorno a un tavolo, una sessione di lavoro e attività all’aperto. Organizza un soggiorno in una casa privata o un evento con Portugal Active." },
    nl: { title: "Bedrijfsreizen en teambuilding in Portugal | Portugal Active", description: "Breng je team samen aan tafel, tijdens een werksessie en in de buitenlucht. Plan een verblijf in een privéhuis of een teamevenement met Portugal Active." },
    fi: { title: "Yritysmatkat ja tiimitapahtumat Portugalissa | Portugal Active", description: "Kokoa tiimi yhteisen pöydän ääreen, työskentelemään ja ulkoilemaan. Suunnittele loma yksityisessä talossa tai tiimitapahtuma Portugal Activen kanssa." },
    sv: { title: "Företagsresor och teambuilding i Portugal | Portugal Active", description: "Samla teamet runt ett bord, under ett arbetspass och utomhus. Planera en vistelse i ett privat hus eller ett teamevenemang med Portugal Active." },
  },
  '/events': {
    en: { title: 'Private Events Portugal | Weddings, Retreats, Celebrations | Portugal Active',
          description: 'Host weddings, corporate retreats, and private celebrations in luxury Portuguese villas. Full event planning and concierge.' },
    pt: { title: 'Eventos Privados em Portugal | Casamentos, Retiros, Celebrações | Portugal Active',
          description: 'Acolha casamentos, retiros corporativos e celebrações privadas em casas de luxo portuguesas. Planeamento completo e concierge.' },
    es: { title: 'Eventos Privados en Portugal | Bodas, Retiros, Celebraciones | Portugal Active',
          description: 'Organiza bodas, retiros corporativos y celebraciones privadas en villas portuguesas de lujo. Planificación completa y conserjería.' },
    fr: { title: 'Événements Privés au Portugal | Mariages, Retraites, Célébrations | Portugal Active',
          description: 'Accueillez mariages, séminaires d\'entreprise et célébrations privées dans des villas portugaises de luxe. Organisation complète et conciergerie.' },
    de: { title: 'Private Events in Portugal | Hochzeiten, Retreats, Feiern | Portugal Active',
          description: 'Veranstalten Sie Hochzeiten, Firmen-Retreats und private Feiern in portugiesischen Luxusvillen. Komplette Eventplanung und Concierge.' },
    it: { title: 'Eventi Privati in Portogallo | Matrimoni, Ritiri, Celebrazioni | Portugal Active',
          description: 'Organizza matrimoni, ritiri aziendali e celebrazioni private in ville portoghesi di lusso. Pianificazione completa e concierge.' },
    nl: { title: 'Privé-evenementen in Portugal | Bruiloften, Retraites, Vieringen | Portugal Active',
          description: 'Organiseer bruiloften, zakelijke retraites en privévieringen in Portugese luxevilla\'s. Volledige eventplanning en conciërge.' },
    fi: { title: 'Yksityistapahtumat Portugalissa | Häät, Retriitit, Juhlat | Portugal Active',
          description: 'Järjestä häitä, yritysretriittejä ja yksityisjuhlia portugalilaisissa luksushuviloissa. Täysi tapahtumasuunnittelu ja concierge.' },
    sv: { title: 'Privata Evenemang i Portugal | Bröllop, Retreater, Firanden | Portugal Active',
          description: 'Arrangera bröllop, företagsretreater och privata firanden i portugisiska lyxvillor. Fullständig eventplanering och concierge.' },
  },
  '/about': {
    en: { title: 'About Portugal Active | Villas Run with the Service of a Hotel',
          description: "{{homes}} villas and private homes across Portugal. Discover your next stay." },
    pt: { title: 'Sobre a Portugal Active | Casas de Luxo com Serviço de Hotel',
          description: "{{homes}} casas em Portugal. Encontre a sua próxima estadia." },
    es: { title: 'Sobre Portugal Active | Villas con Servicio de Hotel en Portugal',
          description: "{{homes}} villas y casas en Portugal. Descubre tu próxima estancia." },
    fr: { title: 'À propos de Portugal Active | Villas avec Service Hôtelier au Portugal',
          description: "{{homes}} villas et maisons à travers le Portugal. Découvrez votre prochain séjour." },
    de: { title: 'Über Portugal Active | Villen mit Hotelservice in Portugal',
          description: "{{homes}} Villen und Ferienhäuser in Portugal. Entdecken Sie Ihren nächsten Aufenthalt." },
    it: { title: 'Chi siamo | Portugal Active | Ville con Servizio Hotel in Portogallo',
          description: "{{homes}} ville e case in Portogallo. Scopri il tuo prossimo soggiorno." },
    nl: { title: "Over Portugal Active | Villa's met Hotelservice in Portugal",
          description: "{{homes}} villa’s en vakantiehuizen in Portugal. Ontdek je volgende verblijf." },
    fi: { title: 'Tietoa Portugal Activesta | Huvilat hotellin palvelulla Portugalissa',
          description: "{{homes}} huvilaa ja lomakotia Portugalissa. Löydä seuraava lomasi." },
    sv: { title: 'Om Portugal Active | Villor med Hotellservice i Portugal',
          description: "{{homes}} villor och semesterhus i Portugal. Upptäck din nästa vistelse." },
  },
  '/contact': {
    en: { title: 'Contact Portugal Active | Plan Your Stay in Portugal',
          description: 'Plan your Portugal stay with our concierge team. Luxury villa rentals, private chef, outdoor adventures. Phone, WhatsApp or email — we reply within 2 hours.' },
    pt: { title: 'Contacto Portugal Active | Planeie a sua estadia em Portugal',
          description: 'Planeie a sua estadia em Portugal com a nossa equipa de concierge. Casas privadas, chef privado, aventuras. Telefone, WhatsApp ou email — resposta em 2 horas.' },
    es: { title: 'Contacto Portugal Active | Planifica tu estancia en Portugal',
          description: 'Planifica tu estancia en Portugal con nuestro equipo de conserjería. Villas privadas, chef privado, aventuras. Teléfono, WhatsApp o email — respondemos en 2 horas.' },
    fr: { title: 'Contact Portugal Active | Planifiez votre séjour au Portugal',
          description: 'Planifiez votre séjour au Portugal avec notre conciergerie. Villas privées, chef privé, aventures. Téléphone, WhatsApp ou email — réponse sous 2 heures.' },
    de: { title: 'Kontakt Portugal Active | Planen Sie Ihren Portugal-Aufenthalt',
          description: 'Planen Sie Ihren Portugal-Aufenthalt mit unserem Concierge-Team. Private Villen, Privatkoch, Abenteuer. Telefon, WhatsApp oder E-Mail — Antwort binnen 2 Stunden.' },
    it: { title: 'Contatta Portugal Active | Pianifica il tuo soggiorno in Portogallo',
          description: 'Pianifica il tuo soggiorno in Portogallo con il nostro team concierge. Ville private, chef privato, avventure. Telefono, WhatsApp o email — rispondiamo in 2 ore.' },
    nl: { title: 'Contact Portugal Active | Plan uw verblijf in Portugal',
          description: 'Plan uw verblijf in Portugal met ons conciërgeteam. Privévilla\'s, privékok, avonturen. Telefoon, WhatsApp of e-mail — antwoord binnen 2 uur.' },
    fi: { title: 'Ota yhteyttä | Portugal Active | Suunnittele Portugalin-lomasi',
          description: 'Suunnittele Portugalin-lomasi concierge-tiimimme kanssa. Yksityiset huvilat, yksityiskokki, seikkailut. Puhelin, WhatsApp tai sähköposti — vastaus 2 tunnissa.' },
    sv: { title: 'Kontakta Portugal Active | Planera din vistelse i Portugal',
          description: 'Planera din Portugalvistelse med vårt concierge-team. Privata villor, privat kock, äventyr. Telefon, WhatsApp eller e-post — svar inom 2 timmar.' },
  },
  '/owners': {
    en: { title: 'Property Management Portugal | Portugal Active for Owners',
          description: 'Maximise your rental income. Full-service villa management — marketing, bookings, housekeeping, maintenance, guest concierge.' },
    pt: { title: 'Gestão de Alojamento Portugal | Portugal Active para Proprietários',
          description: 'Maximize a receita do seu alojamento. Gestão completa — marketing, reservas, limpeza, manutenção, concierge aos hóspedes.' },
    es: { title: 'Gestión de Propiedades Portugal | Portugal Active para Propietarios',
          description: 'Maximiza los ingresos de tu alquiler. Gestión integral — marketing, reservas, limpieza, mantenimiento, conserjería de huéspedes.' },
    fr: { title: 'Gestion Locative Portugal | Portugal Active pour Propriétaires',
          description: 'Maximisez vos revenus locatifs. Gestion complète — marketing, réservations, ménage, maintenance, conciergerie invités.' },
    de: { title: 'Immobilienverwaltung Portugal | Portugal Active für Eigentümer',
          description: 'Maximieren Sie Ihre Mieteinnahmen. Full-Service-Verwaltung — Marketing, Buchungen, Reinigung, Instandhaltung, Gäste-Concierge.' },
    it: { title: 'Gestione Immobiliare Portogallo | Portugal Active per Proprietari',
          description: 'Massimizza i tuoi ricavi da affitto. Gestione completa — marketing, prenotazioni, pulizie, manutenzione, concierge ospiti.' },
    nl: { title: 'Vastgoedbeheer Portugal | Portugal Active voor Eigenaren',
          description: 'Maximaliseer uw verhuurinkomsten. Volledig villabeheer — marketing, boekingen, schoonmaak, onderhoud, gastenconciërge.' },
    fi: { title: 'Kiinteistönhallinta Portugalissa | Portugal Active omistajille',
          description: 'Maksimoi vuokratulosi. Kokonaisvaltainen hallinta — markkinointi, varaukset, siivous, huolto, vieras-concierge.' },
    sv: { title: 'Fastighetsförvaltning Portugal | Portugal Active för Ägare',
          description: 'Maximera dina uthyrningsintäkter. Fullservice-förvaltning — marknadsföring, bokningar, städning, underhåll, gästconcierge.' },
  },
  '/blog': {
    en: { title: 'Portugal Travel Journal | Guides, Tips & Inspiration | Portugal Active',
          description: 'Insider guides to Portugal — best beaches, hidden restaurants, wine regions, and travel tips from our local concierge team.' },
    pt: { title: 'Diário de Viagem Portugal | Guias, Dicas e Inspiração | Portugal Active',
          description: 'Guias insider de Portugal — as melhores praias, restaurantes escondidos, regiões vinhateiras e dicas da nossa equipa local.' },
    es: { title: 'Diario de Viaje Portugal | Guías, Consejos e Inspiración | Portugal Active',
          description: 'Guías insider de Portugal — las mejores playas, restaurantes ocultos, regiones vinícolas y consejos de nuestro equipo local.' },
    fr: { title: 'Journal de Voyage Portugal | Guides, Conseils et Inspiration | Portugal Active',
          description: 'Guides d\'initiés du Portugal — meilleures plages, restaurants cachés, régions viticoles et conseils de notre équipe locale.' },
    de: { title: 'Portugal Reisejournal | Guides, Tipps & Inspiration | Portugal Active',
          description: 'Insider-Guides für Portugal — die besten Strände, versteckte Restaurants, Weinregionen und Reisetipps von unserem lokalen Team.' },
    it: { title: 'Diario di Viaggio Portogallo | Guide, Consigli e Ispirazione | Portugal Active',
          description: 'Guide da insider sul Portogallo — le migliori spiagge, ristoranti nascosti, regioni vinicole e consigli dal nostro team locale.' },
    nl: { title: 'Portugal Reisjournaal | Gidsen, Tips & Inspiratie | Portugal Active',
          description: 'Insider-gidsen van Portugal — beste stranden, verborgen restaurants, wijnregio\'s en reistips van ons lokale conciërgeteam.' },
    fi: { title: 'Portugal-matkapäiväkirja | Oppaat, Vinkit ja Inspiraatio | Portugal Active',
          description: 'Insider-oppaat Portugaliin — parhaat rannat, piilotetut ravintolat, viinialueet ja matkavinkit paikalliselta concierge-tiimiltämme.' },
    sv: { title: 'Portugal Resejournal | Guider, Tips & Inspiration | Portugal Active',
          description: 'Insider-guider till Portugal — bästa stränderna, dolda restauranger, vindistrikt och resetips från vårt lokala concierge-team.' },
  },
  '/faq': {
    en: { title: 'FAQ | Portugal Active',
          description: 'Answers to common questions about booking, cancellation, check-in, concierge services, and villa management with Portugal Active.' },
    pt: { title: 'Perguntas Frequentes | Portugal Active',
          description: 'Respostas às questões mais comuns sobre reservas, cancelamento, check-in, serviços de concierge e gestão de casas com a Portugal Active.' },
    es: { title: 'Preguntas Frecuentes | Portugal Active',
          description: 'Respuestas a preguntas comunes sobre reservas, cancelación, check-in, conserjería y gestión de villas con Portugal Active.' },
    fr: { title: 'FAQ | Portugal Active',
          description: 'Réponses aux questions courantes sur les réservations, annulation, arrivée, conciergerie et gestion de villas avec Portugal Active.' },
    de: { title: 'FAQ | Portugal Active',
          description: 'Antworten auf häufige Fragen zu Buchung, Stornierung, Check-in, Concierge-Services und Villa-Management mit Portugal Active.' },
    it: { title: 'Domande Frequenti | Portugal Active',
          description: 'Risposte alle domande comuni su prenotazioni, cancellazione, check-in, servizi concierge e gestione ville con Portugal Active.' },
    nl: { title: 'Veelgestelde Vragen | Portugal Active',
          description: 'Antwoorden op veelgestelde vragen over boeken, annuleren, inchecken, conciërgediensten en villabeheer met Portugal Active.' },
    fi: { title: 'UKK | Portugal Active',
          description: 'Vastaukset yleisimpiin kysymyksiin varauksista, peruutuksista, sisäänkirjautumisesta, concierge-palveluista ja huviloiden hallinnasta.' },
    sv: { title: 'Vanliga Frågor | Portugal Active',
          description: 'Svar på vanliga frågor om bokning, avbokning, incheckning, concierge-tjänster och villaförvaltning med Portugal Active.' },
  },
  '/careers': {
    en: { title: 'Careers at Portugal Active | Join Our Hospitality Team',
          description: 'Work in luxury hospitality across Portugal. Open roles in concierge, property management, and guest experience. Join the Portugal Active team.' },
    pt: { title: 'Carreiras na Portugal Active | Junta-te à Nossa Equipa',
          description: 'Trabalha na hotelaria de luxo em Portugal. Vagas em concierge, gestão de propriedades e experiência do hóspede. Junta-te à equipa Portugal Active.' },
  },
  '/concierge': {
    en: { title: 'Luxury Concierge Services | Private Chef, Spa, Transfers | Portugal Active',
          description: 'Elevate your villa stay with private chef, in-house spa, airport transfers, and bespoke experiences. Book alongside your villa.' },
    pt: { title: 'Serviços de Concierge de Luxo | Chef Privado, Spa, Transfers | Portugal Active',
          description: 'Eleve a sua estadia com chef privado, spa ao domicílio, transfers aeroporto e experiências à medida. Reserve junto com a sua casa.' },
    es: { title: 'Servicios de Conserjería de Lujo | Chef Privado, Spa, Traslados | Portugal Active',
          description: 'Eleva tu estancia con chef privado, spa a domicilio, traslados al aeropuerto y experiencias a medida. Reserva junto con tu villa.' },
    fr: { title: 'Conciergerie de Luxe | Chef Privé, Spa, Transferts | Portugal Active',
          description: 'Sublimez votre séjour avec chef privé, spa à domicile, transferts aéroport et expériences sur mesure. Réservez avec votre villa.' },
    de: { title: 'Luxus-Concierge-Services | Privatkoch, Spa, Transfers | Portugal Active',
          description: 'Veredeln Sie Ihren Aufenthalt mit Privatkoch, Haus-Spa, Flughafentransfers und individuellen Erlebnissen. Buchen Sie zusammen mit Ihrer Villa.' },
    it: { title: 'Servizi di Concierge di Lusso | Chef Privato, Spa, Trasferimenti | Portugal Active',
          description: 'Arricchisci il tuo soggiorno con chef privato, spa in villa, trasferimenti aeroporto ed esperienze su misura. Prenota insieme alla tua villa.' },
    nl: { title: 'Luxe Conciërgediensten | Privékok, Spa, Transfers | Portugal Active',
          description: 'Verhef je verblijf met privékok, in-house spa, luchthaventransfers en exclusieve ervaringen. Boek samen met je villa.' },
    fi: { title: 'Luksus-conciergepalvelut | Yksityiskokki, Kylpylä, Kuljetukset | Portugal Active',
          description: 'Kruunaa huvilalomasi yksityiskokilla, kotikylpylällä, lentokenttäkuljetuksilla ja räätälöidyillä elämyksillä. Varaa huvilan kanssa.' },
    sv: { title: 'Lyxiga Concierge-tjänster | Privat Kock, Spa, Transfer | Portugal Active',
          description: 'Lyft din vistelse med privat kock, hemspa, flygplatstransfer och skräddarsydda upplevelser. Boka tillsammans med din villa.' },
  },
  // The legal pages come from shared/legalPageMeta.ts, the same strings the
  // pages pass to usePageMeta: 9 languages, equal before and after hydration
  // and after a client-side navigation (auditoria 29 out, Regression:P6).
  '/legal/privacy': legalPageMetaEntries('/legal/privacy'),
  '/legal/terms': legalPageMetaEntries('/legal/terms'),
  '/best-rate-guarantee': {
    en: { title: 'Best Rate Guarantee | Portugal Active',
          description: 'Find the same home, dates and conditions cheaper on Airbnb or Booking.com no later than 24 hours after booking and Portugal Active matches the price. The terms, in plain words.' },
    pt: { title: 'Garantia de Melhor Preço | Portugal Active',
          description: 'Encontre a mesma casa, datas e condições mais baratas no Airbnb ou na Booking.com até 24 horas após a reserva e a Portugal Active iguala o preço. As condições, em palavras simples.' },
    es: { title: 'Garantía de Mejor Precio | Portugal Active',
          description: 'Encuentre la misma casa, fechas y condiciones más baratas en Airbnb o Booking.com en las 24 horas siguientes a la reserva y Portugal Active iguala el precio. Las condiciones, en palabras sencillas.' },
    fr: { title: 'Garantie du Meilleur Tarif | Portugal Active',
          description: 'Trouvez la même maison, les mêmes dates et conditions moins cher sur Airbnb ou Booking.com dans les 24 heures suivant la réservation et Portugal Active s\'aligne. Les conditions, en termes simples.' },
    it: { title: 'Garanzia del Miglior Prezzo | Portugal Active',
          description: 'Trovi la stessa casa, date e condizioni a meno su Airbnb o Booking.com entro 24 ore dalla prenotazione e Portugal Active pareggia il prezzo. Le condizioni, in parole semplici.' },
    de: { title: 'Bestpreisgarantie | Portugal Active',
          description: 'Finden Sie dasselbe Haus, dieselben Daten und Bedingungen innerhalb von 24 Stunden nach der Buchung günstiger auf Airbnb oder Booking.com, gleicht Portugal Active den Preis an. Die Bedingungen, einfach erklärt.' },
    nl: { title: 'Beste-prijsgarantie | Portugal Active',
          description: 'Vindt u hetzelfde huis, dezelfde data en voorwaarden binnen 24 uur na uw boeking goedkoper op Airbnb of Booking.com, dan past Portugal Active de prijs aan. De voorwaarden, in gewone taal.' },
    sv: { title: 'Bästa-pris-garanti | Portugal Active',
          description: 'Hittar du samma hem, datum och villkor billigare på Airbnb eller Booking.com inom 24 timmar från bokningen matchar Portugal Active priset. Villkoren, med enkla ord.' },
    fi: { title: 'Parhaan hinnan takuu | Portugal Active',
          description: 'Löydä sama koti, päivämäärät ja ehdot halvemmalla Airbnb:stä tai Booking.comista 24 tunnin kuluessa varauksesta, niin Portugal Active vastaa hintaan. Ehdot selkokielellä.' },
  },
  // Title and description from shared/cancellationPolicy.ts, the same strings
  // the page passes to usePageMeta; the description is Guesty's policy summary
  // (the single source, never restated here).
  '/legal/cancellation-policy': pageMetaEntries(cancellationPolicyPageMeta),
  '/legal/cookies': legalPageMetaEntries('/legal/cookies'),
};

/** Look up localized meta for a static path with graceful fallback to English. */
/** Marketing descriptions use the approved public figure, independent of live result counts. */
function fillBrandTokens(m: MetaEntry): MetaEntry {
  const fill = (t: string) => t.replace(/\{\{homes\}\}/g, HOME_COUNT_LABEL).replace(/\{\{ownHomes\}\}/g, HOME_COUNT_LABEL);
  return { title: fill(m.title), description: fill(m.description) };
}

function getPageMeta(path: string, lang: string): MetaEntry | null {
  // The catalogue and client navigation read the same nine locale files.
  if (path === '/homes') {
    const t = localeTranslator(lang);
    return {
      title: `${t('homes.metaTitle', 'Luxury Villas in Portugal')} | Portugal Active`,
      description: t('homes.metaDescription', 'Discover luxury villas and exclusive holiday homes in Portugal. Compare destinations, features and availability. Book with Portugal Active.'),
    };
  }
  const entry = PAGE_META[path];
  if (!entry) return null;
  const m = entry[lang] ?? entry.en ?? null;
  return m ? fillBrandTokens(m) : null;
}

/** Undo HTML entities a data source may already carry ("Guides &amp; Tips"),
 *  so the escaping below never doubles them (auditoria set/2026, N18). */
function decodeEntities(s: string): string {
  return String(s ?? '')
    .replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
}

// truncateWords / asSentence live in shared/propertyMeta.ts: the client's
// home-page meta must cut descriptions exactly as the server does.

const DEFAULT_OG_IMAGE = 'https://www.portugalactive.com/hero/home-mirante-tennis-og.jpg';

/** One place for what goes into <title>, description and Open Graph: absolute
 *  image URL (partner homes had a relative "/homes/photos/…"), secure_url equal to the
 *  real image, description cut by word at 155, entities decoded before
 *  escaping. */
function buildOg(meta: { title: string; description: string; image?: string; url: string; type?: string }) {
  const rawImage = meta.image && meta.image.trim() ? meta.image.trim() : DEFAULT_OG_IMAGE;
  const absImage = /^https?:\/\//i.test(rawImage) ? rawImage : `${BOT_BASE_URL}${rawImage.startsWith('/') ? '' : '/'}${rawImage}`;
  return {
    title: escText(decodeEntities(meta.title)),
    description: escAttr(truncateWords(decodeEntities(meta.description), 155)),
    image: escAttr(absImage),
    url: escAttr(meta.url),
    type: escAttr(meta.type ?? 'website'),
  };
}

function injectMeta(html: string, meta: {
  title: string;
  description: string;
  image?: string;
  url: string;
  type?: string;
}): string {
  const { title, description, image, url, type } = buildOg(meta);

  return html
    .replace(/(<title>)[^<]*(<\/title>)/, (_m, open, close) => `${open}${title}${close}`)
    // Marker for the client: the document already carries localized meta, so
    // usePageMeta must not overwrite it with English on hydration (N20/G5).
    .replace(/(<meta name="description" content=")[^"]*(")\s*\/?>/, (_m, open, close) => `${open}${description}${close} />`)
    .replace(/<meta name="pa-ssr-meta" content="1" \/>\s*/g, '')
    .replace(/(<meta name="description" content="[^"]*" \/>)/, '$1\n    <meta name="pa-ssr-meta" content="1" />')
    .replace(/(<link rel="canonical" href=")[^"]*(")/,                 (_m, open, close) => `${open}${url}${close}`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/,         (_m, open, close) => `${open}${title}${close}`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/,   (_m, open, close) => `${open}${description}${close}`)
    .replace(/(<meta property="og:image" content=")[^"]*(")/,         (_m, open, close) => `${open}${image}${close}`)
    .replace(/(<meta property="og:image:secure_url" content=")[^"]*(")/, (_m, open, close) => `${open}${image}${close}`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/,           (_m, open, close) => `${open}${url}${close}`)
    .replace(/(<meta property="og:type" content=")[^"]*(")/,          (_m, open, close) => `${open}${type}${close}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/,        (_m, open, close) => `${open}${title}${close}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/,  (_m, open, close) => `${open}${description}${close}`)
    .replace(/(<meta name="twitter:image" content=")[^"]*(")/,        (_m, open, close) => `${open}${image}${close}`);
}

/** Inject a JSON-LD <script> into <head>. The domId follows the client
 *  StructuredData convention (`sd-{id}`); the client component removes any
 *  element with that id before appending its own, so hydration cleanly
 *  replaces the server-rendered schema — zero duplication. */
function injectSchemaGraph(html: string, domId: string, graph: Record<string, unknown>): string {
  // Escape `<` to prevent the JSON payload from prematurely closing the script.
  const json = JSON.stringify(graph).replace(/</g, '\\u003c');
  const tag = `<script type="application/ld+json" id="${domId}">${json}</script>`;
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

const DESTINATION_NAME: Record<string, string> = {
  'minho': 'Minho Coast',
  'porto': 'Porto & Douro',
  'lisbon': 'Lisbon',
  'alentejo': 'Alentejo',
  'algarve': 'Algarve',
};

/** Shared with the hydrated PDP so client navigation cannot discard required fields. */
function buildPropertyGraph(prop: any, lang: string): Record<string, unknown> {
  const name = getDisplayName(prop) || 'Property';
  const amenities = (Array.isArray(prop.amenities) ? prop.amenities : Object.values(prop.amenities || {}).flat())
    .filter((a: unknown): a is string => typeof a === 'string');
  const vacationRental = vacationRentalSchema({
    ...prop, name, amenities,
    description: prop.tagline || prop.description,
    region: prop.address?.state || DESTINATION_NAME[prop.destination],
    latitude: prop.address?.lat ?? prop.latitude,
    longitude: prop.address?.lng ?? prop.longitude,
    checkinTime: prop.checkInTime,
    checkoutTime: prop.checkOutTime,
    // What the page shows (shared/reviewStats.ts): the real average of every
    // review, one decimal, only from three reviews.
    aggregateRating: (() => {
      const agg = displayedAggregate(prop);
      return agg.average === null ? null : { ratingValue: agg.average, reviewCount: agg.count };
    })(),
  }, lang);

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${BOT_BASE_URL}/${lang}` },
      { '@type': 'ListItem', position: 2, name: 'Homes', item: `${BOT_BASE_URL}/${lang}/homes` },
      { '@type': 'ListItem', position: 3, name },
    ],
  };

  // The visible "Good to know" list, built by the same function the page uses
  // (shared/pdpFaq.ts) from the same catalogues, in the page's language. It
  // used to be a server-only English/Portuguese FAQ with a "best rate" answer
  // on every home (partner homes included) and a July/August rule no home has
  // (auditoria out/2026, seo-health-faq-jsonld-drift).
  const faq = buildPdpFaq(
    { name: propertyPageName(prop) || name, checkInTime: prop.checkInTime, checkOutTime: prop.checkOutTime, petsAllowed: prop.petsAllowed },
    lang,
    localeTranslator(lang),
  );

  return { '@context': 'https://schema.org', '@graph': [vacationRental, breadcrumb, faqPageNode(faq)] };
}

/* ── i18n catalogues on the server ────────────────────────────────────────
   The client's locale files (client/src/i18n/locales/<lang>.json), read once.
   Used where the bot HTML must say exactly what the hydrated page says — the
   home-page FAQPage. Lookup order matches i18next's: the language, then
   English, then the inline fallback. */
const _localeCatalogues = new Map<string, Record<string, any> | null>();
function localeCatalogue(lang: string): Record<string, any> | null {
  if (!_localeCatalogues.has(lang)) {
    let data: Record<string, any> | null = null;
    try {
      data = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'client', 'src', 'i18n', 'locales', `${lang}.json`), 'utf8'));
    } catch { data = null; }
    _localeCatalogues.set(lang, data);
  }
  return _localeCatalogues.get(lang) ?? null;
}
function lookupKey(cat: Record<string, any> | null, key: string): string | undefined {
  let node: any = cat;
  for (const part of key.split('.')) {
    if (node == null || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}
function localeTranslator(lang: string): FaqTranslate {
  const l = ALL_LANGS.includes(lang) ? lang : 'en';
  return (key, fallback, vars) => {
    const raw = lookupKey(localeCatalogue(l), key) ?? (l !== 'en' ? lookupKey(localeCatalogue('en'), key) : undefined) ?? fallback;
    return interpolate(raw, vars);
  };
}

/** Safely convert any date-ish value to a YYYY-MM-DD string, or null. */
function safeDateISO(d: any): string | null {
  if (!d) return null;
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().split('T')[0];
}

/** Build the Product/TouristTrip/TouristAttraction + BreadcrumbList @graph for
 *  an experience page. Mirrors the client experienceGraph builder. */
function buildExperienceGraph(exp: any, lang: string, pagePath: string): Record<string, unknown> {
  const url = `${BOT_BASE_URL}/${lang}${pagePath}`;
  const name = exp.name || 'Experience';
  const rawImages = Array.isArray(exp.gallery) && exp.gallery.length > 0
    ? exp.gallery.slice(0, 6)
    : (exp.image ? [exp.image] : []);
  const images = rawImages
    .filter((g: any) => typeof g === 'string')
    .map((g: string) => (g.startsWith('http') ? g : `${BOT_BASE_URL}${g.startsWith('/') ? '' : '/'}${g}`));
  const priceFrom = Number(exp.priceFrom ?? 0);
  const desc = (typeof exp.description === 'string' ? exp.description
    : typeof exp.tagline === 'string' ? exp.tagline : '')
    .replace(/\s+/g, ' ').trim().slice(0, 300);

  // Google rejects a Product with none of offers/review/aggregateRating
  // ("Fragmentos do produto" in Search Console). An experience priced on
  // request (the yacht) is still a TouristTrip, just not a Product.
  const hasRating = !!(exp.aggregateRating && exp.aggregateRating.count > 0);
  const product: Record<string, unknown> = {
    '@type': priceFrom > 0 || hasRating
      ? ['Product', 'TouristTrip', 'TouristAttraction']
      : ['TouristTrip', 'TouristAttraction'],
    '@id': url,
    productID: `EXP-${exp.slug}`,
    name,
    ...(desc && { description: desc }),
    ...(images.length > 0 && { image: images }),
    url,
    touristType: ['Adventure', 'Nature', 'Sport'],
    // Brand, not Organization: the merchant-listing validator rejects the
    // latter with "invalid object type for field brand".
    brand: { '@type': 'Brand', name: 'Portugal Active', url: BOT_BASE_URL },
    provider: { '@type': 'Organization', name: 'Portugal Active', url: BOT_BASE_URL },
    ...(priceFrom > 0 && {
      offers: {
        '@type': 'Offer',
        price: priceFrom,
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
        url,
        validFrom: new Date().toISOString().split('T')[0],
      },
    }),
    ...(exp.duration && { duration: exp.duration }),
    ...(exp.meetingPoint && typeof exp.meetingPoint.lat === 'number' && {
      contentLocation: {
        '@type': 'Place',
        name: exp.meetingPoint.address || name,
        geo: {
          '@type': 'GeoCoordinates',
          latitude: exp.meetingPoint.lat,
          longitude: exp.meetingPoint.lng,
        },
      },
    }),
    ...(hasRating && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: exp.aggregateRating.value,
        reviewCount: exp.aggregateRating.count,
        bestRating: exp.aggregateRating.bestRating || 5,
        worstRating: 1,
      },
    }),
  };

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${BOT_BASE_URL}/${lang}` },
      { '@type': 'ListItem', position: 2, name: 'Experiences', item: `${BOT_BASE_URL}/${lang}/experiences` },
      { '@type': 'ListItem', position: 3, name },
    ],
  };

  return { '@context': 'https://schema.org', '@graph': [product, breadcrumb] };
}

/** Build the BlogPosting + BreadcrumbList @graph for a blog article. */
function buildBlogGraph(post: any, lang: string): Record<string, unknown> {
  const url = `${BOT_BASE_URL}/${lang}/blog/${post.slug}`;
  const published = safeDateISO(post.publishedAt || post.publishDate || post.createdAt || post.date);
  const modified = safeDateISO(reviewedArticleDate(post,lang) || post.updatedAt) || published;
  const authorName = (typeof post.author === "object" ? post.author?.name : post.author) || "Portugal Active";

  const article: Record<string, unknown> = {
    '@type': 'BlogPosting',
    '@id': url,
    headline: String(post.title || '').slice(0, 110),
    ...((post.excerpt || post.seoDescription) && {
      description: String(post.excerpt || post.seoDescription).slice(0, 250),
    }),
    ...((post.coverImage || post.featuredImage) && {
      // Cover first, then the real home photos in the body (Google Images).
      image: [...new Set([post.coverImage || post.featuredImage, ...articlePhotos(post.content).map((p) => p.src)]
        .map((src) => new URL(src, BOT_BASE_URL).href))],
    }),
    inLanguage: lang,
    ...(published && { datePublished: published }),
    ...(modified && { dateModified: modified }),
    author: { '@type': post.author?.type || 'Person', name: authorName },
    publisher: {
      '@type': 'Organization',
      name: 'Portugal Active',
      url: BOT_BASE_URL,
      logo: {
        '@type': 'ImageObject',
        url: 'https://www.portugalactive.com/brand/pa-logo-white.webp',
      },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
  };

  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${BOT_BASE_URL}/${lang}` },
      { '@type': 'ListItem', position: 2, name: 'Journal', item: `${BOT_BASE_URL}/${lang}/blog` },
      { '@type': 'ListItem', position: 3, name: String(post.title || '') },
    ],
  };

  return { '@context': 'https://schema.org', '@graph': [article, breadcrumb] };
}

/* ── Server-rendered crawlable body content ────────────────────────────────
   The SPA body is empty until JS runs, so JS-less crawlers (AI bots) see no
   content. These builders emit a semantic HTML block injected into a
   #seo-content div; an inline script removes it before React mounts, so JS
   users never see it — flash-free, no duplicate content — while crawlers
   that don't run JS read the full prose from the raw HTML. */

type SeoLabelSet = {
  home: string; homes: string; experiences: string; journal: string;
  amenities: string; destinations: string; about: string; contact: string;
};
const SEO_LABELS: Record<string, SeoLabelSet> = {
  en: { home: 'Home', homes: 'Homes', experiences: 'Experiences', journal: 'Journal', amenities: 'Amenities', destinations: 'Destinations', about: 'About', contact: 'Contact' },
  pt: { home: 'Início', homes: 'Casas', experiences: 'Experiências', journal: 'Blog', amenities: 'Comodidades', destinations: 'Destinos', about: 'Sobre', contact: 'Contacto' },
  es: { home: 'Inicio', homes: 'Casas', experiences: 'Experiencias', journal: 'Blog', amenities: 'Comodidades', destinations: 'Destinos', about: 'Nosotros', contact: 'Contacto' },
  fr: { home: 'Accueil', homes: 'Maisons', experiences: 'Expériences', journal: 'Blog', amenities: 'Équipements', destinations: 'Destinations', about: 'À propos', contact: 'Contact' },
  de: { home: 'Startseite', homes: 'Häuser', experiences: 'Erlebnisse', journal: 'Blog', amenities: 'Ausstattung', destinations: 'Reiseziele', about: 'Über uns', contact: 'Kontakt' },
  it: { home: 'Home', homes: 'Case', experiences: 'Esperienze', journal: 'Blog', amenities: 'Servizi', destinations: 'Destinazioni', about: 'Chi siamo', contact: 'Contatti' },
  nl: { home: 'Home', homes: 'Huizen', experiences: 'Ervaringen', journal: 'Blog', amenities: 'Voorzieningen', destinations: 'Bestemmingen', about: 'Over ons', contact: 'Contact' },
  fi: { home: 'Etusivu', homes: 'Kodit', experiences: 'Elämykset', journal: 'Blogi', amenities: 'Mukavuudet', destinations: 'Kohteet', about: 'Tietoa', contact: 'Yhteystiedot' },
  sv: { home: 'Hem', homes: 'Boenden', experiences: 'Upplevelser', journal: 'Blogg', amenities: 'Bekvämligheter', destinations: 'Destinationer', about: 'Om oss', contact: 'Kontakt' },
};

/** Derive a clean page heading from a meta title — the first segment before
 *  a " | " or " — " separator (drops the brand/qualifier tail). */
function pageHeadingFromTitle(title: string): string {
  return title.split(/\s+[|—]\s+/)[0].trim() || 'Portugal Active';
}

/** Build a lean crawlable body for a static route: H1 + description + the
 *  sitewide nav link graph. Static pages have hand-written React content that
 *  can't be mirrored generically, but this gives JS-less crawlers a real H1,
 *  a descriptive sentence, and the internal links to every main section. */
function buildStaticSeoBody(lang: string, title: string, description: string): string {
  const L = SEO_LABELS[lang] ?? SEO_LABELS.en;
  const h1 = `<h1>${escText(pageHeadingFromTitle(title))}</h1>`;
  const desc = description ? `<p>${escText(description)}</p>` : '';
  const link = (path: string, label: string) => `<a href="/${lang}${path}">${escText(label)}</a>`;
  const nav = `<nav aria-label="Site">` +
    link('', L.home) + link('/homes', L.homes) + link('/experiences', L.experiences) +
    link('/destinations', L.destinations) + link('/blog', L.journal) +
    link('/about', L.about) + link('/contact', L.contact) +
    `</nav>`;
  return `<article>${h1}${desc}${nav}</article>`;
}

/** Match the visible destination facts and FAQs if SSR temporarily falls back.
 *  Normal SSR continues to render the existing guide and live home cards. */
function buildDestinationSeoBody(lang: string, dest: any): string {
  const copy = destinationSearchCopy(dest.slug, lang);
  const t = localeTranslator(lang);
  const localHomes = copy ? `<h2>${escText(copy.heading)}</h2><p>${escText(copy.description)}</p><a href="/${lang}${escAttr(destinationHomesHref(dest))}">${escText(t('destinationDetail.viewAllHomes', 'View all homes'))}</a>` : '';
  const faqs = (dest.faqs ?? []).map((f: { question: string; answer: string }) =>
    `<h3>${escText(f.question)}</h3><p>${escText(f.answer)}</p>`).join('');
  return buildStaticSeoBody(lang, dest.name, dest.heroSubtitle || dest.description || '').replace('</article>', `${localHomes}${faqs ? `<h2>${escText(t('destinationDetail.guide.faqsTitle', 'Frequently asked questions'))}</h2>${faqs}` : ''}</article>`);
}

/** Match the catalogue's visible editorial copy if SSR temporarily falls back. */
function buildHomesSeoBody(lang: string, title: string, description: string): string {
  const translate = localeTranslator(lang);
  const copy = homesSeoContent(key => translate(key, key));
  const links = copy.regions.map(region => `<li><a href="/${lang}/destinations/${region.slug}">${escText(region.name)}</a></li>`).join('');
  const questions = copy.faqs.map(faq => `<h3>${escText(faq.question)}</h3><p>${escText(faq.answer)}</p>`).join('');
  return buildStaticSeoBody(lang, title, description).replace('</article>', `<p>${escText(copy.intro)}</p><h2>${escText(copy.regionsTitle)}</h2><ul>${links}</ul><h2>${escText(copy.faqTitle)}</h2>${questions}</article>`);
}

/** Split free text into escaped <p> paragraphs, capped at maxTotal chars. */
function renderParagraphs(text: string, maxTotal = 3500): string {
  if (!text || typeof text !== 'string') return '';
  const parts = text.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 0);
  let total = 0;
  const out: string[] = [];
  for (const part of parts) {
    if (total >= maxTotal) break;
    const slice = part.slice(0, maxTotal - total);
    out.push(`<p>${escText(slice)}</p>`);
    total += slice.length;
  }
  return out.join('');
}

function buildPropertySeoBody(prop: any, lang: string): string {
  const L = SEO_LABELS[lang] ?? SEO_LABELS.en;
  const name = getDisplayName(prop) || 'Property';
  const hero = Array.isArray(prop.images) && prop.images[0] ? String(prop.images[0]) : '';
  let amenities: string[] = [];
  if (Array.isArray(prop.amenities)) {
    amenities = prop.amenities.filter((a: any) => typeof a === 'string');
  } else if (prop.amenities && typeof prop.amenities === 'object') {
    amenities = Object.values(prop.amenities).flat().filter((a: any) => typeof a === 'string') as string[];
  }
  const breadcrumb = `<nav aria-label="Breadcrumb"><a href="/${lang}">${escText(L.home)}</a> &rsaquo; <a href="/${lang}/homes">${escText(L.homes)}</a> &rsaquo; <span>${escText(name)}</span></nav>`;
  const loc = prop.locality ? `<p>${escText(String(prop.locality))}, Portugal</p>` : '';
  const img = hero ? `<img src="${escAttr(hero)}" alt="${escAttr(name)}" width="1200" height="800" />` : '';
  const tagline = prop.tagline ? `<p>${escText(String(prop.tagline))}</p>` : '';
  const desc = renderParagraphs(String(prop.description || ''));
  const amenityList = amenities.length > 0
    ? `<h2>${escText(L.amenities)}</h2><ul>${amenities.slice(0, 30).map(a => `<li>${escText(a)}</li>`).join('')}</ul>`
    : '';
  return `<article>${breadcrumb}<h1>${escText(name)}</h1>${loc}${img}${tagline}${desc}${amenityList}</article>`;
}

/** The English record with the language's override laid over it — the same
 *  deep merge the page does (shared/propertyLocalization.ts). */
function localizePropertyForLang(prop: any, lang: string): any {
  if (!prop || lang === 'en') return prop;
  return mergePropertyOverrides(prop, loadI18nOverrides('properties', lang)) ?? prop;
}

/** Meta, JSON-LD and crawlable body of /{lang}/homes/{slug}. Title and
 *  description come from shared/propertyMeta.ts, which the hydrated page
 *  calls with the same record — so the browser has nothing to rewrite. */
function buildPropertyDynamicMeta(rawProp: any, lang: string): DynamicMeta {
  const prop = localizePropertyForLang(rawProp, lang);
  // The curated display name goes into title, og and the body — never the raw
  // Guesty seoTitle ("<OTA title> — Portugal Active"), which produced the
  // double brand (auditoria set/2026, N9). Imported Guesty SEO snippets can
  // still carry retired names and inclusions, so they are not used either.
  const meta = propertyPageMeta(prop, lang);
  return {
    title: meta.title,
    description: meta.description,
    image: meta.image,
    url: `${BOT_BASE_URL}/${lang}${meta.path}`,
    type: 'place',
    // Server-render VacationRental + BreadcrumbList JSON-LD. domId matches the
    // client `<StructuredData id={`property-${slug}`}>`.
    schemaDomId: `sd-property-${prop.slug}`,
    schemaGraph: buildPropertyGraph(prop, lang),
    bodyHtml: buildPropertySeoBody(prop, lang),
  };
}

/** SSR prefetch of a home page: the English record (what the tRPC query
 *  returns, so client refetches agree with the cache) plus this home's
 *  override for the page's language, which the page applies on its first
 *  render — the server HTML is then in the page's language, not English
 *  under a translated heading (auditoria out/2026). Read-only. */
function buildPropertyPrefetch(slug: string, prop: any, lang: string): Record<string, unknown> {
  const out: Record<string, unknown> = { propertyBySlug: { slug, data: prop } };
  if (prop && lang !== 'en') {
    const ov = propertyOverrideFor(prop, loadI18nOverrides('properties', lang));
    const key = propertyOverrideKey(prop);
    if (ov && key) out.propertyOverrides = { lang, slug, data: { [key]: ov } };
  }
  return out;
}

function buildExperienceSeoBody(exp: any, lang: string): string {
  const L = SEO_LABELS[lang] ?? SEO_LABELS.en;
  const name = exp.name || 'Experience';
  const raw = exp.image || (Array.isArray(exp.gallery) ? exp.gallery[0] : '');
  const hero = raw
    ? (String(raw).startsWith('http') ? String(raw) : `${BOT_BASE_URL}${String(raw).startsWith('/') ? '' : '/'}${raw}`)
    : '';
  const breadcrumb = `<nav aria-label="Breadcrumb"><a href="/${lang}">${escText(L.home)}</a> &rsaquo; <a href="/${lang}/experiences">${escText(L.experiences)}</a> &rsaquo; <span>${escText(name)}</span></nav>`;
  const img = hero ? `<img src="${escAttr(hero)}" alt="${escAttr(name)}" width="1200" height="800" />` : '';
  const tagline = exp.tagline ? `<p>${escText(String(exp.tagline))}</p>` : '';
  let descText = '';
  if (Array.isArray(exp.aboutParagraphs) && exp.aboutParagraphs.length > 0) {
    descText = exp.aboutParagraphs.filter((s: any) => typeof s === 'string').join('\n\n');
  } else if (typeof exp.description === 'string') {
    descText = exp.description;
  }
  return `<article>${breadcrumb}<h1>${escText(name)}</h1>${tagline}${img}${renderParagraphs(descText)}</article>`;
}

function buildBlogSeoBody(post: any, lang: string): string {
  const L = SEO_LABELS[lang] ?? SEO_LABELS.en;
  const title = String(post.title || '');
  const breadcrumb = `<nav aria-label="Breadcrumb"><a href="/${lang}">${escText(L.home)}</a> &rsaquo; <a href="/${lang}/blog">${escText(L.journal)}</a> &rsaquo; <span>${escText(title)}</span></nav>`;
  const img = post.coverImage ? `<img src="${escAttr(String(post.coverImage))}" alt="${escAttr(title)}" width="1200" height="800" />` : '';
  const excerpt = post.excerpt ? `<p>${escText(String(post.excerpt))}</p>` : '';
  let body = '';
  if (typeof post.content === 'string' && post.content) {
    const plain = stripPhotoLines(post.content).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    body = renderParagraphs(plain, 4000);
  }
  return `<article>${breadcrumb}<h1>${escText(title)}</h1>${img}${excerpt}${body}</article>`;
}

/** Anchor-only index of property links, for the routes whose grid is built
 *  client-side.
 *
 *  The listing grid reads trpc.properties.listForSite, and that query is
 *  deliberately NOT SSR-prefetched: the full list dehydrates to ~1.3 MB, far
 *  too heavy to embed (see buildPrefetch). The unintended side effect was that
 *  /homes and the destination hubs shipped zero <a href="/{lang}/homes/{slug}">
 *  in the raw HTML — the sitemap listed every property, but no page linked to
 *  one, so a crawler that does not run JS had no internal path to a PDP.
 *
 *  This emits the anchors alone (~7 KB for the whole portfolio): the links
 *  Google needs, without the payload we rejected. Same #seo-content lifecycle
 *  as the CSR fallback — removed during parse, before React mounts — so it is
 *  invisible to users and cannot desync hydration. */
const _linkIndexCache = new Map<string, { html: string; at: number }>();
const LINK_INDEX_TTL_MS = 10 * 60 * 1000;

/** "Viana do Castelo" → "viana-do-castelo", accents folded, so a destination
 *  slug can be compared against a property's locality. */
function slugifyPlace(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function buildPropertyLinkIndex(strippedPath: string, lang: string): Promise<string> {
  let place: string | null = null;
  if (strippedPath !== "/homes") {
    const m = strippedPath.match(/^\/destinations\/([^/]+)$/);
    if (!m) return "";
    place = m[1].toLowerCase();
  }

  const key = `${lang}:${strippedPath}`;
  const hit = _linkIndexCache.get(key);
  if (hit && Date.now() - hit.at < LINK_INDEX_TTL_MS) return hit.html;

  try {
    const { getPropertiesForSite, catalogProperties } = await import("../services/properties-store");
    const all = catalogProperties(await getPropertiesForSite());
    // Match the destination slug against BOTH fields. Properties are tagged by
    // commercial region ("minho"), while the destination pages include
    // city-level spokes ("viana-do-castelo", "caminha", "esposende"). Matching
    // only `destination` left those city pages linking to nothing — and
    // /destinations/viana-do-castelo, which has 43 homes in it, is the
    // highest-impression page on the site.
    const list = all.filter((pr: any) => {
      if (!pr?.slug) return false;
      if (place === null) return true;
      return slugifyPlace(pr.destination) === place || slugifyPlace(pr.locality) === place;
    });
    if (!list.length) return "";
    const items = list
      .map(
        (pr: any) =>
          `<li><a href="/${lang}/homes/${pr.slug}">${escText(getDisplayName(pr) || String(pr.slug))}</a></li>`,
      )
      .join("");
    const html = `<nav aria-label="Homes"><ul>${items}</ul></nav>`;
    _linkIndexCache.set(key, { html, at: Date.now() });
    return html;
  } catch {
    return "";
  }
}

/** Inject a crawlable body block after #root, plus an inline script that
 *  removes it during HTML parse — before the React module executes — so JS
 *  users never see it (no flash, no duplicate content). */
function injectSeoBody(html: string, bodyHtml: string): string {
  if (!bodyHtml) return html;
  const block =
    `<div id="seo-content">${bodyHtml}</div>` +
    `<script>(function(){var e=document.getElementById('seo-content');if(e&&e.parentNode)e.parentNode.removeChild(e);})();</script>`;
  return html.replace('<div id="root"></div>', `<div id="root"></div>\n    ${block}`);
}

/** Title template for a destination landing page, per language. */
const DESTINATION_TITLE: Record<string, (name: string) => string> = {
  en: n => `${n} Portugal | Luxury Villas and Experiences | Portugal Active`,
  pt: n => `${n}, Portugal | Casas de Luxo e Experiências | Portugal Active`,
  es: n => `${n}, Portugal | Villas de Lujo y Experiencias | Portugal Active`,
  fr: n => `${n}, Portugal | Villas de Luxe et Expériences | Portugal Active`,
  de: n => `${n}, Portugal | Luxusvillen und Erlebnisse | Portugal Active`,
  it: n => `${n}, Portogallo | Ville di Lusso ed Esperienze | Portugal Active`,
  nl: n => `${n}, Portugal | Luxevilla\'s en Ervaringen | Portugal Active`,
  fi: n => `${n}, Portugali | Luksushuvilat ja Elämykset | Portugal Active`,
  sv: n => `${n}, Portugal | Lyxvillor och Upplevelser | Portugal Active`,
};

/** Destination descriptions, per destination × language. */
const DESTINATION_DESCRIPTION: Record<string, Record<string, string>> = {
  minho: {
    en: 'Luxury villas on the Minho Coast, Portugal. Wild beaches, green valleys, and historic quintas — the undiscovered north.',
    pt: 'Casas de luxo na Costa do Minho, Portugal. Praias selvagens, vales verdes e quintas históricas — o norte por descobrir.',
    es: 'Villas de lujo en la Costa del Miño, Portugal. Playas salvajes, valles verdes y quintas históricas — el norte por descubrir.',
    fr: 'Villas de luxe sur la Côte du Minho, Portugal. Plages sauvages, vallées vertes et quintas historiques — le nord à découvrir.',
    de: 'Luxusvillen an der Minho-Küste, Portugal. Wilde Strände, grüne Täler und historische Quintas — der unentdeckte Norden.',
    it: 'Ville di lusso sulla Costa del Minho, Portogallo. Spiagge selvagge, valli verdi e quintas storiche — il nord da scoprire.',
    nl: 'Luxevilla\'s aan de Minho-kust, Portugal. Wilde stranden, groene valleien en historische quintas — het ongekende noorden.',
    fi: 'Luksushuvilat Minhon rannikolla, Portugalissa. Villejä rantoja, vihreitä laaksoja ja historiallisia quinta-kartanoita — tuntematon pohjoinen.',
    sv: 'Lyxvillor längs Minhokusten, Portugal. Vilda stränder, gröna dalar och historiska quintas — det oupptäckta norra.',
  },
  porto: {
    en: 'Luxury villas in Porto and the Douro Valley, Portugal. Wine estates, city breaks, and river views.',
    pt: 'Casas de luxo no Porto e no Vale do Douro, Portugal. Quintas de vinho, escapadas urbanas e vistas de rio.',
    es: 'Villas de lujo en Oporto y el Valle del Duero, Portugal. Quintas vinícolas, escapadas urbanas y vistas al río.',
    fr: 'Villas de luxe à Porto et dans la Vallée du Douro, Portugal. Domaines viticoles, city breaks et vues fluviales.',
    de: 'Luxusvillen in Porto und im Douro-Tal, Portugal. Weingüter, Städtereisen und Flussblicke.',
    it: 'Ville di lusso a Porto e nella Valle del Douro, Portogallo. Tenute vinicole, city break e viste sul fiume.',
    nl: 'Luxevilla\'s in Porto en de Douro-vallei, Portugal. Wijnlandgoederen, stedentrips en uitzicht op de rivier.',
    fi: 'Luksushuvilat Portossa ja Douron laaksossa, Portugalissa. Viinitilat, kaupunkilomat ja jokimaisemat.',
    sv: 'Lyxvillor i Porto och Dourodalen, Portugal. Vingårdar, citybreaks och flodutsikter.',
  },
  lisbon: {
    en: 'Luxury villas near Lisbon, Portugal. Sintra, Cascais, and the Atlantic coast — cultural capital meets beach escape.',
    pt: 'Casas de luxo perto de Lisboa, Portugal. Sintra, Cascais e a costa atlântica — capital cultural encontra fuga de praia.',
    es: 'Villas de lujo cerca de Lisboa, Portugal. Sintra, Cascais y la costa atlántica — capital cultural y escapada de playa.',
    fr: 'Villas de luxe près de Lisbonne, Portugal. Sintra, Cascais et la côte atlantique — capitale culturelle et escapade balnéaire.',
    de: 'Luxusvillen bei Lissabon, Portugal. Sintra, Cascais und die Atlantikküste — Kulturhauptstadt trifft Strandflucht.',
    it: 'Ville di lusso vicino a Lisbona, Portogallo. Sintra, Cascais e la costa atlantica — capitale culturale e fuga al mare.',
    nl: 'Luxevilla\'s vlakbij Lissabon, Portugal. Sintra, Cascais en de Atlantische kust — culturele hoofdstad ontmoet strandvakantie.',
    fi: 'Luksushuvilat lähellä Lissabonia, Portugalissa. Sintra, Cascais ja Atlantin rannikko — kulttuuripääkaupunki kohtaa rantaloman.',
    sv: 'Lyxvillor nära Lissabon, Portugal. Sintra, Cascais och Atlantkusten — kulturhuvudstad möter strandsemester.',
  },
  alentejo: {
    en: 'Luxury villas in Alentejo, Portugal. Endless plains, cork forests, and slow-travel at its finest.',
    pt: 'Casas de luxo no Alentejo, Portugal. Planícies infinitas, montados de sobro e o melhor do slow travel.',
    es: 'Villas de lujo en Alentejo, Portugal. Llanuras infinitas, bosques de alcornoques y slow travel en su máxima expresión.',
    fr: 'Villas de luxe dans l\'Alentejo, Portugal. Plaines infinies, forêts de chêne-liège et slow travel par excellence.',
    de: 'Luxusvillen im Alentejo, Portugal. Endlose Ebenen, Korkeichenwälder und Slow Travel in Bestform.',
    it: 'Ville di lusso nell\'Alentejo, Portogallo. Pianure infinite, foreste di sughero e slow travel al suo meglio.',
    nl: 'Luxevilla\'s in Alentejo, Portugal. Eindeloze vlaktes, kurkeikbossen en slow travel op zijn best.',
    fi: 'Luksushuvilat Alentejossa, Portugalissa. Loputtomia lakeuksia, korkkitammimetsiä ja rauhallista matkailua parhaimmillaan.',
    sv: 'Lyxvillor i Alentejo, Portugal. Oändliga slätter, korkekskogar och slow travel när den är som bäst.',
  },
  algarve: {
    en: 'Luxury villas in the Algarve, Portugal. Clifftop retreats, golden beaches, and year-round sunshine.',
    pt: 'Casas de luxo no Algarve, Portugal. Retiros à beira-mar, praias douradas e sol todo o ano.',
    es: 'Villas de lujo en el Algarve, Portugal. Retiros en acantilados, playas doradas y sol todo el año.',
    fr: 'Villas de luxe en Algarve, Portugal. Retraites en haut de falaise, plages dorées et soleil toute l\'année.',
    de: 'Luxusvillen an der Algarve, Portugal. Klippen-Refugien, goldene Strände und Sonne das ganze Jahr.',
    it: 'Ville di lusso in Algarve, Portogallo. Rifugi a picco sul mare, spiagge dorate e sole tutto l\'anno.',
    nl: 'Luxevilla\'s in de Algarve, Portugal. Kliftoppen, gouden stranden en zon het hele jaar door.',
    fi: 'Luksushuvilat Algarvessa, Portugalissa. Kalliopaikat, kultaiset rannat ja aurinkoa ympäri vuoden.',
    sv: 'Lyxvillor i Algarve, Portugal. Klippretreater, gyllene stränder och sol året runt.',
  },
  /* ── Spoke destinations added per the May 2026 destinations strategy doc.
     Region hubs (above) stay; these are the city-level spokes the editorial
     hub now points to. Non-EN languages fall back to EN via the lookup so a
     spoke is never meta-less; full per-language copy lands when the Cowork
     deep-research output is in. */
  'viana-do-castelo': {
    en: 'Viana do Castelo: Northern Portugal\'s Atlantic capital. A complete guide to the third most welcoming city in the world, plus our curated villas in the Minho.',
    pt: 'Viana do Castelo, a capital atlântica do norte de Portugal. Guia completo da terceira cidade mais acolhedora do mundo e das nossas casas de luxo no Minho.',
  },
  caminha: {
    en: 'Caminha, Portugal: walled border town facing Galicia across the Minho estuary. A guide to the old town, Moledo beach, the Camarido pines and the Coura valley.',
    pt: 'Caminha, Portugal: vila muralhada na fronteira com a Galiza, no estuário do Minho. Guia do centro histórico, da praia de Moledo, do Camarido e do vale do Coura.',
  },
  esposende: {
    en: 'Esposende, Portugal: Litoral Norte natural park, Atlantic dunes and the Cávado estuary. A guide to the quietest coastline 40 minutes north of Porto.',
    pt: 'Esposende, Portugal: o Parque Natural do Litoral Norte, dunas atlânticas e o estuário do Cávado. Guia da costa mais sossegada a 40 minutos a norte do Porto.',
  },
  douro: {
    en: 'Douro Valley, Portugal: UNESCO World Heritage vineyards, port quintas, Pinhão, Régua and the river. A guide to the valley, when to go and where to stay.',
    pt: 'Vale do Douro, Portugal: vinhas Património Mundial da UNESCO, quintas do vinho do Porto, Pinhão, Régua e o rio. Guia do vale, quando ir e onde ficar.',
  },
};

/* ── Localized templates for dynamic DB-driven routes ─────────────────────
   Property, experience, service and blog pages pull titles/descriptions
   from Drizzle. Only English SEO text lives in DB, so we wrap the English
   brand name / post title with per-language framing to localize meta for
   the 8 other languages. Proper names (property "Casa do Minho", post
   titles) stay in the original language — only the framing is translated.

   Home pages: PROPERTY_TITLE / PROPERTY_DESCRIPTION come from
   shared/propertyMeta.ts, the builder the hydrated page uses too.

   Places inside a sentence come from shared/regionPhrases.ts, with the
   article and preposition each language needs ("no Minho", "dans le Minho",
   "an der Algarve"); the old label table interpolated "Minho Coast" after a
   fixed preposition ("em Costa do Minho", "à Côte du Minho", "in Minho-Küste")
   and called inland homes and activities coastal (auditoria out/2026,
   i18n-copy-08). */

/** "{name} in the Minho" — the region phrase for a slug, or '' without one. */
function inPlace(destination: string | null | undefined, lang: string): string {
  return destination ? placePhrases(destination, lang).in : '';
}

/** Localised experience names usually say where they are already ("Canyoning
 *  no Gerês", "…na Serra d'Arga"); adding the destination again produced
 *  "…na Serra d'Arga em Costa do Minho, Portugal" (auditoria set/2026). */
const NAME_HAS_PLACE = /\s(em|no|na|nos|nas|en|por|in|à|au|im|nel|nella)\s+(?:la\s+|el\s+|the\s+)?[A-ZÁÉÍÓÚÂÊÔ]/;
function experienceTitle(lang: string, e: { name: string; destination?: string | null; seoTitle?: string }): string {
  if (e.seoTitle) return `${e.seoTitle.replace(/(?:\s*\|\s*Portugal Active)+$/i, '')} | Portugal Active`;
  if (NAME_HAS_PLACE.test(e.name)) return `${e.name} | Portugal Active`;
  return (EXPERIENCE_TITLE[lang] ?? EXPERIENCE_TITLE.en)(e);
}

/** Experience title template. */
const COUNTRY: Record<string, string> = { it: 'Portogallo', fi: 'Portugali' };
const EXPERIENCE_TITLE: Record<string, (e: { name: string; destination?: string | null }) => string> = Object.fromEntries(
  ALL_LANGS.map((lang) => [lang, ({ name, destination }: { name: string; destination?: string | null }) => {
    if (!destination) return `${name} | Portugal Active`;
    // Finnish inflects the place itself; the dash keeps the name untouched.
    const where = lang === 'fi' ? `– ${placePhrases(destination, lang).name}` : inPlace(destination, lang);
    return `${name} ${where}, ${COUNTRY[lang] ?? 'Portugal'} | Portugal Active`;
  }]),
);

/** Experience description: preserve tagline if present; otherwise generate. */
const EXPERIENCE_DESCRIPTION: Record<string, (e: { name: string; tagline?: string | null; duration?: string | null; destination?: string | null }) => string> = {
  en: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'en')}` : ''}. Guided by local experts. Book direct with Portugal Active.`,
  pt: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'pt')}` : ''}. Guiado por especialistas locais. Reserve diretamente com a Portugal Active.`,
  es: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'es')}` : ''}. Guiado por expertos locales. Reserve directamente con Portugal Active.`,
  fr: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'fr')}` : ''}. Guidé par des experts locaux. Réservation directe avec Portugal Active.`,
  de: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'de')}` : ''}. Geführt von lokalen Experten. Direkt bei Portugal Active buchen.`,
  it: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'it')}` : ''}. Guidato da esperti locali. Prenoti direttamente con Portugal Active.`,
  nl: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'nl')}` : ''}. Begeleid door lokale experts. Direct boeken bij Portugal Active.`,
  fi: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` – ${placePhrases(destination, 'fi').name}` : ''}. Paikallisten asiantuntijoiden opastama. Varaa suoraan Portugal Activesta.`,
  sv: ({ name, tagline, duration, destination }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}${destination ? ` ${inPlace(destination, 'sv')}` : ''}. Guidad av lokala experter. Boka direkt med Portugal Active.`,
};

/** Service title. */
const SERVICE_TITLE: Record<string, (s: { name: string }) => string> = {
  en: ({ name }) => `${name} | Luxury Villa Concierge Service | Portugal Active`,
  pt: ({ name }) => `${name} | Serviço de Concierge para Casas de Luxo | Portugal Active`,
  es: ({ name }) => `${name} | Servicio de Conserjería para Villas de Lujo | Portugal Active`,
  fr: ({ name }) => `${name} | Conciergerie pour Villas de Luxe | Portugal Active`,
  de: ({ name }) => `${name} | Concierge-Service für Luxusvillen | Portugal Active`,
  it: ({ name }) => `${name} | Concierge per Ville di Lusso | Portugal Active`,
  nl: ({ name }) => `${name} | Conciërgedienst voor Luxevilla's | Portugal Active`,
  fi: ({ name }) => `${name} | Luksushuviloiden Concierge-palvelu | Portugal Active`,
  sv: ({ name }) => `${name} | Concierge-tjänst för Lyxvillor | Portugal Active`,
};

const SERVICE_DESCRIPTION: Record<string, (s: { name: string; tagline?: string | null; duration?: string | null }) => string> = {
  en: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Add to any Portugal Active villa stay. Book alongside your villa.`,
  pt: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Acrescente a qualquer estadia Portugal Active. Reserve junto com a sua casa.`,
  es: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Añade a cualquier estancia Portugal Active. Reserva junto con tu villa.`,
  fr: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Ajoutez à tout séjour Portugal Active. Réservez avec votre villa.`,
  de: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Zu jedem Portugal-Active-Aufenthalt hinzufügen. Zusammen mit Ihrer Villa buchen.`,
  it: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Aggiungi a qualsiasi soggiorno Portugal Active. Prenota insieme alla tua villa.`,
  nl: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Voeg toe aan elk Portugal Active-verblijf. Boek samen met je villa.`,
  fi: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Lisää mihin tahansa Portugal Active -huvilalomaan. Varaa huvilasi kanssa.`,
  sv: ({ name, tagline, duration }) => (tagline && asSentence(tagline)) || `${name}${duration ? ` — ${duration}` : ''}. Lägg till vid valfri Portugal Active-vistelse. Boka tillsammans med din villa.`,
};

/** Blog title suffix — blog content is written in English, so we keep the
 *  post title as-written but swap the suffix/description framing. */
const BLOG_SUFFIX: Record<string, string> = {
  en: ' | Portugal Active Journal',
  pt: ' | Diário Portugal Active',
  es: ' | Diario Portugal Active',
  fr: ' | Journal Portugal Active',
  de: ' | Portugal Active Journal',
  it: ' | Journal Portugal Active',
  nl: ' | Portugal Active Journal',
  fi: ' | Portugal Active -päiväkirja',
  sv: ' | Portugal Active-journalen',
};

// Dynamic content prefixes: if a slug under these paths doesn't match any
// record in the data source, we return 404 (not 200 = soft 404).
// Destinations joined in out/2026: "/en/destinations/<anything>" answered
// 200, "index, follow", with the homepage title (seo-health-soft-404).
const DYNAMIC_CONTENT_PREFIXES = ["/homes/", "/collections/", "/blog/", "/services/", "/experiences/", "/activities/", "/destinations/"];

/** The shell's robots meta, rewritten to keep the page out of the index. */
function forceNoindex(html: string): string {
  return html.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="noindex, nofollow"');
}

/** A missing page has no language versions: its "alternates" are 404s too.
 *  injectLocaleTags runs before the status is known and wrote the full
 *  hreflang block on every 404; the language card read it and offered
 *  "Auf Deutsch ansehen" on "Experience not found", spending the visit's one
 *  card on a dead page (verificação final de 29 out 2026, P7). */
export function stripHreflang(html: string): string {
  return html.replace(/\s*<link\s+rel="alternate"\s+hreflang="[^"]*"[^>]*\/?>\s*/g, '\n');
}

export function serveStatic(app: Express, opts: { distPath?: string } = {}) {
  // opts.distPath: tests serve a small fixture build (perf-ssr-html.test.ts).
  const distPath = opts.distPath ?? (
    process.env.NODE_ENV === "development"
      ? path.resolve(import.meta.dirname, "../..", "dist", "public")
      : path.resolve(import.meta.dirname, "public"));
  if (!fs.existsSync(distPath)) {
    console.error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`
    );
  }

  // setStaticFileHeaders: imagens, vídeo, fontes, JS e CSS com
  // Cross-Origin-Resource-Policy: cross-origin (logótipo dos emails, fotos
  // ligadas de outros sites); o HTML fica same-origin (lib/security-headers.ts).
  app.use("/assets", express.static(path.join(distPath, "assets"), {
    maxAge: "1y",
    immutable: true,
    setHeaders: setStaticFileHeaders,
  }));

  // /.well-known/ (llms.txt) is public on purpose. Every other dot-path of the
  // build is not: dist/public/.vite/manifest.json is the map of the source
  // modules (admin pages included) that server/lib/routeAssets.ts reads from
  // disk, and send only hides a dot-FILE by default, not a dot-folder (review
  // of PR #177). dotfiles: "ignore" below lets those paths fall through to the
  // 404 page; send decodes the path first, so /%2Evite/… is covered too.
  app.use("/.well-known", express.static(path.join(distPath, ".well-known"), {
    maxAge: "1h",
    setHeaders: setStaticFileHeaders,
    index: false,
    redirect: false,
  }));

  // A partner home's photos are published as /homes/photos/<slug>/… and sit
  // on disk in a folder named after the supplier's reference: the alias sends
  // the request on to that folder and the handler below serves the file, with
  // the same headers as any other (lib/partnerPhotos.ts).
  app.use("/homes/photos", partnerPhotoAlias(partnerPhotoFolder));

  app.use(express.static(distPath, {
    maxAge: "1h",
    setHeaders: setStaticFileHeaders,
    dotfiles: "ignore",
    // Do NOT let express.static serve index.html for directory requests.
    // Otherwise "/" is served as the raw shell with a 200 before the
    // bare-path redirect middleware runs — forcing a client-side
    // LocaleRouter redirect to /en (a full second app boot, ~4s on mobile).
    // With index:false, "/" reaches the minimal automatic-language entry.
    index: false,
    // Nor add a slash to a bare page path that happens to match a folder of
    // client/public (/homes, /destinations, /experiences…): that was an extra
    // 301 (/homes?gclid=… → /homes/?gclid=… → /en/homes/?gclid=…), with no
    // Cache-Control, carrying the visitor's click id. The path now falls
    // through to the bare-path redirect below: one hop, and noStoreIfTracked.
    redirect: false,
  }));

  const SUPPORTED_LANGS = ['en', 'pt', 'fr', 'es', 'it', 'fi', 'de', 'nl', 'sv'];

  // Which paths are pages of the app: lib/clientRoutes.ts (clientPageStatus).

  /** Strip locale prefix from path: /pt/homes → /homes */
  function stripLocale(pathname: string): string {
    const segments = pathname.split('/').filter(Boolean);
    if (segments[0] && SUPPORTED_LANGS.includes(segments[0].toLowerCase())) {
      return '/' + segments.slice(1).join('/') || '/';
    }
    return pathname;
  }

  // First visits use navigator.languages; explicit URLs are never redirected.
  // A tiny entry page also sees existing localStorage language choices, which
  // a server-only Accept-Language redirect would otherwise override.
  app.use("*", async (req, res, next) => {
    const p = req.originalUrl.split("?")[0];
    if (!shouldSelectLanguage(p)) return next();
    const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    res.set({
      'Cache-Control': 'private, no-store',
      'CDN-Cache-Control': 'no-store',
      'Cloudflare-CDN-Cache-Control': 'no-store',
      'Vary': 'Accept-Language, Cookie, User-Agent',
    });
    // Preserve the established crawler/x-default destination. Localized page
    // canonical/hreflang tags and HTML caching remain unchanged.
    if (BOT_UA_RE.test(req.headers['user-agent'] || '')) {
      return res.redirect(301, `/en${p === '/' ? '' : p}${query}`);
    }
    // A path the app has no page for in any language says so here already:
    // /zz-anything (and /404) answered 200 on this hop and only the
    // /{lang}/… it forwards to answered 404. The entry page is the same, so
    // the visitor still lands on the "not found" screen in their language.
    // Content sections (/homes/<slug>…) stay 200: whether the record exists
    // is decided on the localized URL.
    const entryStatus = clientPageStatus(normalisePagePath(p));
    return res.type('html').status(entryStatus).end(languageEntryHtml(p, query, req.headers['accept-language'], req.headers.cookie));
  });

  /** Extract the locale prefix from a path. Returns 'en' as fallback. */
  function extractLang(pathname: string): string {
    const first = pathname.split('/').filter(Boolean)[0]?.toLowerCase();
    return first && SUPPORTED_LANGS.includes(first) ? first : 'en';
  }

  // ── Redirect /{lang}/journal/* → /{lang}/blog/* (TAREFA 3A) ─────────────
  // Legacy journal URLs with locale prefix need to redirect to the blog
  // equivalent. Bare /journal/* is already handled by legacyRedirects.
  app.use("*", (req, res, next) => {
    const p = req.originalUrl.split("?")[0];
    const segments = p.split('/').filter(Boolean);
    if (segments.length >= 2 && SUPPORTED_LANGS.includes(segments[0].toLowerCase()) && segments[1] === 'journal') {
      const lang = segments[0].toLowerCase();
      const rest = segments.slice(2).join('/');
      const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
      // Redirect /{lang}/journal/slug → /{lang}/blog/slug
      noStoreIfTracked(res, query);
      return res.redirect(301, `/${lang}/blog${rest ? `/${rest}` : ''}${query}`);
    }
    return next();
  });

  // ── SSR (gated by SSR_ENABLED) ───────────────────────────────────────────
  type SsrRender = (
    url: string,
    opts?: { prefetch?: Record<string, unknown> },
  ) => Promise<{ appHtml: string; dehydratedState: string }>;

  // Lazily load the separately-built SSR bundle (dist/server/entry-server.js).
  let _ssrRender: SsrRender | null = null;
  let _ssrUnavailable = false;

  // Memoise the SSR render output per locale-prefixed URL. Keyed by the URL
  // WITHOUT tracking parameters (utm_*, gclid, fbclid… — lib/trackingParams.ts):
  // they never change the markup, and keying on them meant every ad click (a
  // unique gclid each) rendered the page from scratch and evicted a real page
  // from this FIFO (auditoria out/2026, performance-01-html-edge-cache). The
  // page is also RENDERED from that clean URL, so no visitor's click id can end
  // up in markup that is shared. Other parameters (dates, guests, filters) do
  // change the page and stay in the key. Without this cache every edge miss
  // re-runs the full React render on the origin. 5-min TTL keeps content fresh
  // after a Guesty sync.
  const SSR_RENDER_TTL_MS = 5 * 60 * 1000;
  const SSR_RENDER_CACHE_MAX = 400;
  /** Destination slugs whose page must not be indexed: status !== "active" or comingSoon. */
  let _draftDestinations: Set<string> | null = null;
  function isDraftDestination(pathname: string): boolean {
    const m = pathname.match(/^\/destinations\/([^/?#]+)\/?$/);
    if (!m) return false;
    if (_draftDestinations === null) {
      _draftDestinations = new Set();
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "client", "src", "data", "destinations.json"), "utf-8"));
        for (const d of Array.isArray(raw) ? raw : []) {
          if (d?.slug && (d.status !== "active" || d.comingSoon)) _draftDestinations.add(d.slug);
        }
      } catch { /* no data — nothing is a draft */ }
    }
    return _draftDestinations.has(m[1]);
  }

// Teto de entradas E de bytes: cada página pesa 100-480 KB (HTML + estado), e
// 400 páginas num crawl chegavam aos 150-200 MB que faltaram a 28 out.
const _ssrRenderCache = new BoundedMap<string, {
  appHtml: string;
  dehydratedState: string;
  at: number;
  /** When this render may no longer be served (5 min; 60 s when `unpriced`). */
  expiresAt: number;
  /** The listing a property page was rendered WITHOUT a price for (lib/ssrFromPrices.ts unpricedPdpListing). */
  unpriced?: string;
}>(
  400,
  40 * 1024 * 1024,
  (e) => (e.appHtml.length + e.dehydratedState.length) * 2,
);
  // A calendar the job stored, or read back from the DB, prices a home that a
  // cached render says has no price: those renders go at once, so the next
  // request carries the price (revisão do PR #190). Priced renders stay.
  onListingPriceChanged((listingId) => {
    for (const [key, e] of _ssrRenderCache) if (e.unpriced === listingId) _ssrRenderCache.delete(key);
  });
  async function getSsrRender(): Promise<SsrRender | null> {
    if (_ssrRender) return _ssrRender;
    if (_ssrUnavailable) return null;
    try {
      const ssrEntry = path.resolve(distPath, "..", "server", "entry-server.js");
      const mod = await import(pathToFileURL(ssrEntry).href);
      if (typeof mod.render !== "function") throw new Error("entry-server exports no render()");
      _ssrRender = mod.render as SsrRender;
      console.info("[SSR] entry-server loaded — server-side rendering active");
      return _ssrRender;
    } catch (err) {
      _ssrUnavailable = true;
      console.error("[SSR] could not load entry-server, staying on CSR:", (err as Error).message);
      return null;
    }
  }

  /** Build the react-query prefetch payload for an SSR route, using the same
   *  data the tRPC procedures return (the procedures are thin wrappers around
   *  getPropertiesForSite), so the seeded cache matches the client exactly.
   *
   *  Only property-detail pages are prefetched: their single record is small
   *  (~12 KB dehydrated) and they ARE the money pages. listForSite is NOT
   *  prefetched — the full 66-property list dehydrates to ~1.3 MB, far too
   *  heavy to embed; the homepage LCP is the static hero (already SSR'd), so
   *  the property carousel / listing grid fill in client-side instead. */
  async function buildPrefetch(strippedPath: string, lang: string): Promise<{ prefetch?: Record<string, unknown>; unpriced?: string }> {
    const m = strippedPath.match(/^\/homes\/([^/]+)$/);
    if (m) {
      const prop = await getPropertyBySlugCached(m[1]);
      const out = buildPropertyPrefetch(m[1], prop, lang);
      if (prop?.guestyId) {
        const { getPropertyGroupUnits } = await import('../services/property-group-units');
        const units = await getPropertyGroupUnits(prop.guestyId);
        if (units.length) out.groupUnits = { input: { parentGuestyId: prop.guestyId }, data: units };
      }
      // The booking card's "From €X" (lib/ssrFromPrices.ts): our homes from
      // lowest-nightly's memory, partner homes from the calendar the job
      // stored (never a Tripwix call) — the same budget for both. A page
      // rendered WITHOUT its price (seed missing or null) says so, and
      // injectBody keeps that render only briefly.
      const fromPrices = await readPdpFromPriceForSsr(prop);
      return { prefetch: fromPrices ? { ...out, fromPrices } : out, unpriced: unpricedPdpListing(prop, fromPrices) };
    }
    return { prefetch: await buildListPrefetch(strippedPath, lang) };
  }

  /** The prefetch of the blog, destination and catalogue routes (see buildPrefetch). */
  async function buildListPrefetch(strippedPath: string, lang: string): Promise<Record<string, unknown> | undefined> {
    const locale = journalLocale(lang);
    if (strippedPath === '/blog') {
      return { journalIndex: { input: { locale }, data: await getJournalIndex(locale) } };
    }
    // Blog articles: seed the handful of homes shown under the article, so
    // those links are in the served HTML. This is the whole point of the
    // block — an article that only links to homes after hydration passes no
    // authority to the property pages and helps no crawler.
    const blogMatch = strippedPath.match(/^\/blog\/([^/]+)$/);
    if (blogMatch) {
      const input = { locale, slug: blogMatch[1] };
      const data = await getJournalArticlePage(input.slug, input.locale);
      const out: Record<string, unknown> = { journalArticle: { input, data } };
      try {
        const post = data.article;
        if (post && post.commercialIntent !== 'corporate') {
          const input = { destinationTag: post.destinationTag ?? null, limit: 4, articleSlug: post.slug };
          const { getRelatedHomes } = await import("../services/related-homes");
          out.relatedHomes = { input, data: await getRelatedHomes(input.destinationTag, input.limit, input.articleSlug) };
        }
      } catch {
        // A failed recommendation lookup must not remove the article's SSR data.
      }
      return out;
    }

    // Destination pages: seed the homes the page lists (slim cards), so the
    // count and the cards are in the served HTML (auditoria set/2026, I2).
    const destMatch = strippedPath.match(/^\/destinations\/([^/]+)$/);
    if (destMatch) {
      try {
        const { getPropertiesForDestination } = await import("../services/properties-store");
        const input = { slug: destMatch[1] };
        const homes = await getPropertiesForDestination(input.slug);
        const fromPrices = await readFromPricesForSsr(guestyIdsOf(homes));
        return { destinationHomes: { input, data: homes }, ...(fromPrices ? { fromPrices } : {}) };
      } catch {
        return undefined;
      }
    }

    // Pages carrying the search widget: seed the destination options (~15
    // entries) so the picker is populated in the SSR HTML. Without this it
    // rendered empty until the ~1.3 MB property list arrived — on mobile that
    // meant tapping "Destination" opened a blank list.
    if (strippedPath === "/" || strippedPath === "/homes" || strippedPath.startsWith("/collections/")) {
      try {
        const { getSiteLocalities, getPropertiesForSite, catalogProperties } = await import("../services/properties-store");
        const { toCatalogCard, recentGuestFeedback } = await import("../services/property-catalog");
        const [localities, properties] = await Promise.all([getSiteLocalities(), getPropertiesForSite().then(catalogProperties)]);
        const catalogForSite = properties.map(toCatalogCard);
        // "From €X" on the cards, in the server HTML (lib/ssrFromPrices.ts).
        const fromPrices = await readFromPricesForSsr(guestyIdsOf(catalogForSite));
        return {
          localities,
          catalogForSite,
          // Homepage reviews in the page's language first; the input must match
          // the client's useQuery({ locale }) so the seeded cache hydrates.
          ...(strippedPath === "/" ? { guestFeedback: { input: { locale: lang }, data: recentGuestFeedback(properties, lang) } } : {}),
          ...(fromPrices ? { fromPrices } : {}),
        };
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  /** Vite's build manifest, read once (null when absent: dev, old build). */
  let _manifest: ViteManifest | null | undefined;
  function getManifest(): ViteManifest | null {
    if (_manifest === undefined) {
      try {
        _manifest = JSON.parse(fs.readFileSync(path.join(distPath, ".vite", "manifest.json"), "utf-8")) as ViteManifest;
      } catch {
        _manifest = null;
      }
    }
    return _manifest;
  }

  /** What the page needs before it can render and hydrate (lib/routeAssets.ts):
   *  in the <head>, the route's CSS and a preconnect to Guesty's image CDN
   *  when the LCP photo is there; at the end of <body>, the script that
   *  modulepreloads its language, content catalogues and page chunk once the
   *  LCP photo has loaded. Not on private pages; error pages get the language
   *  file only. */
  function withRouteAssets(html: string, strippedPath: string, lang: string, status: number): string {
    if (isPrivateHtmlPath(strippedPath)) return html;
    const head: string[] = [];
    const rootAt = html.indexOf('<div id="root">');
    if (status === 200 && rootAt !== -1 && needsGuestyPreconnect(html.slice(rootAt, rootAt + 20_000))) {
      head.push(`<link rel="preconnect" href="${GUESTY_IMAGE_ORIGIN}">`);
    }
    const manifest = getManifest();
    let bodyEnd = "";
    if (manifest) {
      const assets = routeAssets(manifest, lang, status === 200 ? strippedPath : "/404");
      const styles = routeStyleTags(assets);
      if (styles) head.push(styles);
      bodyEnd = routeModulePreloadScript(assets);
    }
    return injectBeforeBodyEnd(injectIntoHead(html, head.join("\n    ")), bodyEnd);
  }

  /** Embed a string as a safe JS string literal inside a <script> tag. */
  function scriptString(s: string): string {
    return JSON.stringify(s).replace(/</g, "\\u003c");
  }

  /** Auth-gated routes that must say noindex in their own markup. A subset of
   *  NEVER_CACHE_PREFIXES (lib/htmlCache.ts): /checkout has its own block, and
   *  /booking carries real confirmation pages that are handled separately. */
  const AUTH_NOINDEX_PREFIXES = ["/login", "/account", "/owners-portal", "/admin"];

  /** Cache headers for the HTML document — the policy and its reasons live in
   *  lib/htmlCache.ts (browser Cache-Control unchanged; CDN-Cache-Control gives
   *  Cloudflare the same 60 s plus stale-if-error). */
  function setHtmlCacheHeaders(res: any, strippedPath: string, status: number) {
    for (const [name, value] of Object.entries(htmlCacheHeaders(strippedPath, status))) res.setHeader(name, value);
  }

  /** Fill <div id="root"> with real SSR markup when SSR is enabled; otherwise
   *  inject the lightweight crawlable #seo-content block. An SSR failure falls
   *  back to the seo-body so a render error can never break the page. */
  async function injectBody(
    html: string,
    reqPath: string,
    strippedPath: string,
    seoBodyHtml?: string,
  ): Promise<string> {
    if (SSR_ENABLED) {
      const render = await getSsrRender();
      if (render) {
        try {
          const renderUrl = ssrRenderUrl(reqPath);
          let entry = _ssrRenderCache.get(renderUrl);
          if (!entry || Date.now() >= entry.expiresAt) {
            const { prefetch, unpriced } = await buildPrefetch(strippedPath, extractLang(renderUrl.split("?")[0]));
            const out = await render(renderUrl, prefetch ? { prefetch } : undefined);
            const at = Date.now();
            // A property page rendered without its price is kept only as long
            // as the edge keeps the HTML, and dropped the moment its price
            // arrives (onListingPriceChanged above). Kept the full 5 min, the
            // HTML said "Price on request" for a home whose calendar the job
            // stored seconds after the render (revisão do PR #190).
            entry = {
              appHtml: out.appHtml,
              dehydratedState: out.dehydratedState,
              at,
              expiresAt: at + (unpriced ? SSR_UNPRICED_RENDER_TTL_MS : SSR_RENDER_TTL_MS),
              ...(unpriced ? { unpriced } : {}),
            };
            // Simple FIFO cap — evict the oldest entry when full.
            if (_ssrRenderCache.size >= SSR_RENDER_CACHE_MAX) {
              const oldest = _ssrRenderCache.keys().next().value;
              if (oldest !== undefined) _ssrRenderCache.delete(oldest);
            }
            _ssrRenderCache.set(renderUrl, entry);
          }
          const rqScript = `<script>window.__RQ_STATE__=${scriptString(entry.dehydratedState)}</script>`;
          // Catalogue routes include real cards in SSR; no duplicate hidden link index.
          return html.replace(
            '<div id="root"></div>',
            `<div id="root">${entry.appHtml}</div>\n    ${rqScript}`,
          );
        } catch (err) {
          console.error(`[SSR] render failed for ${reqPath}, falling back to CSR:`, (err as Error).message);
        }
      }
    }
    return seoBodyHtml ? injectSeoBody(html, seoBodyHtml) : html;
  }

  app.use("*", async (req, res) => {
    const rawPath = req.originalUrl.split("?")[0];
    const p = stripLocale(rawPath);
    const lang = extractLang(rawPath);
    // Initial status (lib/clientRoutes.ts) — refined for dynamic content below
    let status: number = clientPageStatus(p);
    const indexPath = path.resolve(distPath, "index.html");

    /** Every HTML answer leaves through here. A 404 always says noindex: the
     *  cache-hit branch below used to return before that rewrite, so an
     *  unknown URL said "index, follow" from its second request on (review
     *  of PR #177). And it carries no hreflang alternates (stripHreflang).
     *  Reads `status` when called, after the branches refine it. */
    const sendHtml = (body: string) => {
      if (status === 404) body = stripHreflang(forceNoindex(body));
      // Editorial seasonal previews are not published or localized yet.
      if (isSeasonalSlug(p.match(/^\/collections\/([^/]+)$/)?.[1])) {
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        body = stripHreflang(forceNoindex(body));
      }
      body = withRouteAssets(body, p, lang, status);
      setHtmlCacheHeaders(res, p, status);
      return res.status(status).set("Content-Type", "text/html").send(body);
    };

    // Load the shell (cached after first read).
    let html: string;
    try {
      if (_cachedIndexHtml === null) {
        _cachedIndexHtml = fs.readFileSync(indexPath, "utf-8");
      }
      html = _cachedIndexHtml;
    } catch {
      return res.status(status).sendFile(indexPath);
    }

    // Always inject locale tags — hreflang alternates, canonical, og:url,
    // og:locale, and <html lang>. This is the critical SEO fix: every
    // /{lang}/{path} response tells Google it's a distinct indexable version.
    const blogSlug = p.match(/^\/blog\/([^/]+)$/)?.[1];
    let blogPost;
    try {
      blogPost = blogSlug ? await getBlogArticleBySlugCached(blogSlug, lang) : null;
    } catch (error) {
      // A temporary content/translation read failure is not a missing article.
      // Leave before the metadata/render caches so recovery is visible at once.
      console.error('[Journal] Content temporarily unavailable:', (error as Error).message);
      return res.status(503)
        .set('Cache-Control', 'no-store')
        .set('CDN-Cache-Control', 'no-store')
        .set('Retry-After', '60')
        .set('Content-Type', 'text/html')
        .send(injectLocaleTags(html, { lang, pagePath: p }));
    }
    if (blogPost?.status === 'published') {
      const redirect = blogLanguageRedirect(blogPost, lang);
      if (redirect) {
        const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
        noStoreIfTracked(res, query);
        return res.redirect(302, redirect + query);
      }
    }
    html = injectLocaleTags(html, { lang, pagePath: p, languages: blogPost ? blogLanguages(blogPost) : undefined });

    // Non-production hosts (dev, previews) must not be indexed. The
    // X-Robots-Tag header already says so; this stops the markup saying the
    // opposite. Same helper as the middleware, so the two cannot drift.
    // Must happen HERE, with the checkout rewrite: several branches below
    // return early on cache hits.
    if (isNonIndexableHost(req.headers.host)) {
      html = html.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="noindex, nofollow"');
    }

    // Checkout and booking pages are transactional capability URLs — never
    // indexable (confirmation, thank-you, balance, payment returns).
    // Must happen HERE: several branches below return early (cache hits).
    if (p.startsWith("/checkout/") || p.startsWith("/booking/")) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      html = html.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="noindex, nofollow"');
    }

    // Auth pages: a sign-in form has nothing to offer a search result.
    //
    // These used to be kept out by robots.txt alone, and that is precisely how
    // they ended up as "Indexada, mas bloqueada pelo ficheiro robots.txt":
    // Disallow stops Google FETCHING a page, it does not remove one already in
    // the index — and because it never fetched them, it never saw that the
    // markup said "index, follow". The pages sat in results with no snippet
    // and no way out. Same trap as the legacy /properties/ paths.
    //
    // So they say noindex themselves, and robots.txt lets Google in to read it.
    // Once they have dropped out of the index the Disallow could come back,
    // but there is no reason to: an auth page costs nothing to crawl.
    if (AUTH_NOINDEX_PREFIXES.some(pre => p === pre || p.startsWith(pre + "/"))) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      html = html.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="noindex, nofollow"');
    }

    // Tripwix partner homes still carry the supplier's own published copy,
    // which is byte-identical to their canonical pages on tripwix.com. Being
    // judged a duplicate once is far harder to undo than being judged well the
    // first time, so these stay out of the index until the descriptions are
    // rewritten. They are already absent from sitemap.xml (it reads only
    // properties.json); this covers discovery via internal links.
    //
    // Matched against the actual partner slug list rather than a URL pattern:
    // the slugs used to end in the supplier reference, and when that was
    // dropped a pattern check would have silently stopped matching and quietly
    // let these pages into the index. Remove this block (and
    // PARTNER_HOMES_NOINDEX in PropertyDetail.tsx) once the copy is validated,
    // then submit the URLs in Search Console.

    // Draft destinations (copy still "[TBD]") and coming-soon entries are
    // reachable but never indexed — the sitemap skips them too (I2/N11).
    if (isDraftDestination(p)) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      html = html.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="noindex, nofollow"');
    }

    // ── ALWAYS inject per-route meta for static routes (instant lookup, no DB).
    // This ensures OG tags are correct even when a CDN caches the response,
    // or when social crawlers bypass bot detection.
    const localized = getPageMeta(p, lang);
    if (localized) {
      if (p === '/corporate-retreats') {
        const copy = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'client/src/i18n/locales', `${lang}.json`), 'utf8')).corporate;
        html = injectSchemaGraph(html, 'sd-corporate', { '@context': 'https://schema.org', '@graph': corporateSchema(copy, lang) });
      }
      html = injectMeta(html, {
        title: localized.title,
        description: localized.description,
        url: `${BOT_BASE_URL}/${lang}${p === '/' ? '' : p}`,
      });
      // Body: real SSR markup when enabled, else the lean crawlable
      // #seo-content block (H1 + description + sitewide nav).
      const homesCatalogue = p === '/homes' && !new URLSearchParams(req.originalUrl.split('?')[1] ?? '').has('collection');
      const fallbackBody = homesCatalogue
        ? buildHomesSeoBody(lang, localized.title, localized.description)
        : buildStaticSeoBody(lang, localized.title, localized.description);
      html = await injectBody(html, req.originalUrl, p, fallbackBody);
    }

    // ── Dynamic route meta: inject for ALL requests using in-memory cache.
    // Cache avoids lookups on every page load (10 min TTL).
    // Properties are the most shared content, so their OG tags must be correct
    // regardless of whether the requester is a bot or human.
    const dynamicCacheKey = `${lang}:${p}`;
    const cachedMeta = getCachedDynamicMeta(dynamicCacheKey);

    if (cachedMeta !== undefined) {
      // Cache hit (may be null = no record found, which is fine)
      if (cachedMeta) {
        html = injectMeta(html, cachedMeta);
        if (cachedMeta.schemaDomId && cachedMeta.schemaGraph) {
          html = injectSchemaGraph(html, cachedMeta.schemaDomId, cachedMeta.schemaGraph);
        }
        html = await injectBody(html, req.originalUrl, p, cachedMeta.bodyHtml);
      } else if (DYNAMIC_CONTENT_PREFIXES.some(pre => p.startsWith(pre))) {
        // Cached null on a dynamic content route → content doesn't exist → 404
        status = 404;
      }
      return sendHtml(html);
    }

    // If static route was already handled, no dynamic lookup needed
    if (localized) return sendHtml(html);

    // Dynamic route — look up content, cache result, inject meta
    try {
      let dynamicMeta: DynamicMeta | null = null;

      // /homes/:slug — uses JSON properties-store (NOT DB)
      // Properties come from Guesty sync file or static JSON fallback.
      const homesMatch = p.match(/^\/homes\/([^/]+)$/);
      if (homesMatch) {
        const prop = await getPropertyBySlugCached(homesMatch[1]);
        if (prop) dynamicMeta = buildPropertyDynamicMeta(prop, lang);
      }

      // /blog/:slug — from blog.json + per-locale overrides (NOT the DB, where
      // these static articles don't exist — that was returning generic meta).
      if (!dynamicMeta) {
        const blogMatch = p.match(/^\/blog\/([^/]+)$/);
        if (blogMatch) {
          const post = await getBlogArticleBySlugCached(blogMatch[1], lang);
          if (post) {
            const suffix = BLOG_SUFFIX[lang] ?? BLOG_SUFFIX.en;
            dynamicMeta = {
              title: post.seoTitle || `${post.title}${suffix}`,
              description: truncateWords((post.seoDescription || post.excerpt || ''), 155),
              image: post.coverImage ?? post.featuredImage ?? undefined,
              url: `${BOT_BASE_URL}/${lang}/blog/${post.slug}`,
              type: 'article',
              schemaDomId: `sd-article-${post.slug}`,
              schemaGraph: buildBlogGraph(post, lang),
              bodyHtml: buildBlogSeoBody(post, lang),
            };
          }
        }
      }

      // /collections/:slug — localized definitions in collections.json.
      const collMatch = p.match(/^\/collections\/([^/]+)$/);
      if (collMatch && isSeasonalSlug(collMatch[1])) {
        const copy = SEASONAL_COLLECTIONS[collMatch[1]];
        dynamicMeta = {
          title: copy.title + ' | Portugal Active', description: copy.description,
          image: BOT_BASE_URL + copy.hero,
          url: `${BOT_BASE_URL}/${lang}/collections/${copy.slug}`,
          bodyHtml: buildStaticSeoBody(lang, copy.headline, copy.lead),
        };
      } else if (collMatch) {
        try {
          const raw = fs.readFileSync(path.resolve(process.cwd(), "client", "src", "data", "collections.json"), "utf-8");
          const defs = JSON.parse(raw) as Array<any>;
          const def = defs.find((c) => c.slug === collMatch[1]);
          if (def) {
            const copy = def[lang] ?? def.en;
            dynamicMeta = {
              title: `${copy.title} | Portugal Active`,
              description: copy.metaDescription,
              url: `${BOT_BASE_URL}/${lang}/collections/${def.slug}`,
              bodyHtml: (COLLECTION_EDITORIAL_SLUGS as readonly string[]).includes(def.slug)
                ? buildStaticSeoBody(lang, copy.title, [copy.intro, copy.planningIntro].filter(Boolean).join(' ')).replace('</article>', `${(copy.faq ?? []).map((q: any) => `<h2>${escText(q.q)}</h2><p>${escText(q.a)}</p>`).join('')}${defs.filter(c => c.slug !== def.slug).map(c => `<p><a href="/${lang}/collections/${c.slug}">${escText((c[lang] ?? c.en).title)}</a></p>`).join('')}</article>`)
                : buildStaticSeoBody(lang, copy.title, copy.intro),
            };
          }
        } catch { /* fall through to 404 handling */ }
      }

      // /destinations/:slug — from destinations.json + i18n overrides, falling
      // back to the built-in maps (which lacked most non-EN descriptions).
      if (!dynamicMeta) {
        const destMatch = p.match(/^\/destinations\/([^/]+)$/);
        if (destMatch) {
          const slug = destMatch[1];
          const titleFn = DESTINATION_TITLE[lang] ?? DESTINATION_TITLE.en;
          const resolved = await getDestinationBySlugCached(slug, lang);
          const name = resolved?.name || DESTINATION_NAME[slug];
          const desc = resolved?.desc || DESTINATION_DESCRIPTION[slug]?.[lang] || DESTINATION_DESCRIPTION[slug]?.en;
          if (name && desc) {
            const { getPropertiesForDestination } = await import('../services/properties-store');
            const homes = await getPropertiesForDestination(slug);
            // The curated seoTitle in destinations.json (and its per-locale
            // overrides) wins over the generic template. Every destination has
            // one, in all nine languages, and every one of them was being
            // discarded — "/destinations/viana-do-castelo" went out as
            // "Luxury Villas and Experiences" against 22,092 impressions of
            // people searching the town's name, and converted at 0.8%.
            // The template stays as the fallback for a destination added
            // without a title of its own.
            dynamicMeta = {
              title: resolved?.seoTitle || titleFn(name),
              description: desc,
              image: resolved?.coverImage,
              ...(resolved && {
                schemaDomId: `sd-destination-${slug}`,
                schemaGraph: { '@context': 'https://schema.org', '@graph': buildDestinationGraph(resolved, homes, BOT_BASE_URL, lang) },
                ...(resolved.status === 'active' && !resolved.comingSoon && { bodyHtml: buildDestinationSeoBody(lang, resolved) }),
              }),
              url: `${BOT_BASE_URL}/${lang}/destinations/${slug}`,
            };
          }
        }
      }

      // /services/:slug — tries JSON first (services.json), then DB as fallback
      if (!dynamicMeta) {
        const serviceMatch = p.match(/^\/services\/([^/]+)$/);
        if (serviceMatch) {
          let svc = await getServiceBySlugCached(serviceMatch[1], lang);
          if (!svc) {
            try {
              const { getServiceBySlug } = await import("../db");
              svc = await getServiceBySlug(serviceMatch[1]);
            } catch { /* DB not available, that's OK */ }
          }
          if (svc) {
            const planning = servicePlanning(svc.slug, lang);
            const titleFn = SERVICE_TITLE[lang] ?? SERVICE_TITLE.en;
            const descFn = SERVICE_DESCRIPTION[lang] ?? SERVICE_DESCRIPTION.en;
            // Resolve relative image to full URL for social sharing
            let svcImage = svc.image ?? undefined;
            if (svcImage && !svcImage.startsWith('http')) {
              svcImage = `${BOT_BASE_URL}${svcImage.startsWith('/') ? '' : '/'}${svcImage}`;
            }
            dynamicMeta = {
              title: planning?.seoTitle ?? titleFn({ name: svc.name }),
              description: planning?.seoDescription ?? truncateWords(descFn({ name: svc.name, tagline: svc.tagline, duration: svc.duration }), 155),
              image: svcImage,
              url: `${BOT_BASE_URL}/${lang}/services/${svc.slug}`,
            };
          }
        }
      }

      // /experiences/:slug and /activities/:slug — tries JSON first, then DB
      if (!dynamicMeta) {
        const expMatch = p.match(/^\/(?:experiences|activities)\/([^/]+)$/);
        if (expMatch) {
          // Try JSON data first (curated experiences from experienceDetails.json)
          let exp = await getExperienceBySlugCached(expMatch[1]);
          // Fallback to DB if JSON doesn't have it
          if (!exp) {
            try {
              const { getExperienceBySlug } = await import("../db");
              exp = await getExperienceBySlug(expMatch[1]);
            } catch { /* DB not available, that's OK */ }
          }
          if (exp) {
            exp = localizeExperienceForMeta(exp, lang);
            const searchCopy = experienceSearchCopy(exp.slug, lang);

            const descFn = EXPERIENCE_DESCRIPTION[lang] ?? EXPERIENCE_DESCRIPTION.en;
            const destination = exp.destination || (Array.isArray(exp.destinations) ? exp.destinations[0] : '');
            // Ensure image is a full URL for social sharing
            let expImage = exp.image ?? (Array.isArray(exp.gallery) ? exp.gallery[0] : undefined);
            if (expImage && !expImage.startsWith('http')) {
              expImage = `${BOT_BASE_URL}${expImage.startsWith('/') ? '' : '/'}${expImage}`;
            }
            dynamicMeta = {
              title: experienceTitle(lang, { name: exp.name, destination, seoTitle: searchCopy?.seoTitle }),
              description: truncateWords(searchCopy?.seoDescription || exp.seoDescription || descFn({ name: exp.name, tagline: exp.tagline, duration: exp.duration, destination }), 155),
              image: expImage,
              url: `${BOT_BASE_URL}/${lang}${p}`,
              schemaDomId: `sd-experience-${exp.slug}`,
              schemaGraph: buildExperienceGraph(exp, lang, p),
              bodyHtml: buildExperienceSeoBody(exp, lang),
            };
          }
        }
      }

      // Cache the result (even null = "no record found") and inject
      setCachedDynamicMeta(dynamicCacheKey, dynamicMeta);
      if (dynamicMeta) {
        html = injectMeta(html, dynamicMeta);
        if (dynamicMeta.schemaDomId && dynamicMeta.schemaGraph) {
          html = injectSchemaGraph(html, dynamicMeta.schemaDomId, dynamicMeta.schemaGraph);
        }
        html = await injectBody(html, req.originalUrl, p, dynamicMeta.bodyHtml);
      } else if (DYNAMIC_CONTENT_PREFIXES.some(pre => p.startsWith(pre))) {
        // Dynamic content route with no matching record → proper 404 (not soft 404)
        status = 404;
      }
    } catch (err) {
      console.error("[Meta] Error injecting dynamic meta:", err);
    }

    // Any 404 says noindex (sendHtml), so Google doesn't index dead pages.
    sendHtml(html);
  });
}

/* ── Test hooks ───────────────────────────────────────────────────────────
   Expose the SSR injection internals so vitest can lock in their behaviour
   without booting the Express server (which needs Drizzle + env vars). This
   mirrors the `__testing` pattern in `server/lib/redirects.ts`. */
export const __testing = {
  buildPropertyGraph,
  buildBlogGraph,
  buildHreflangBlock,
  getBlogArticleBySlugCached,
  getServiceBySlugCached,
  getPageMeta,
  buildStaticSeoBody,
  buildHomesSeoBody,
  buildDestinationSeoBody,
  getDestinationBySlugCached,
  buildPropertySeoBody,
  buildExperienceSeoBody,
  buildBlogSeoBody,
  injectSeoBody,
  injectMeta,
  injectSchemaGraph,
  PROPERTY_DESCRIPTION,
  PROPERTY_TITLE,
  DESTINATION_DESCRIPTION,
  truncateWords,
  asSentence,
  localizeExperienceForMeta,
  experienceTitle,
  EXPERIENCE_DESCRIPTION,
  DESTINATION_TITLE,
  buildPropertyDynamicMeta,
  buildPropertyPrefetch,
  localizePropertyForLang,
  localeTranslator,
  DYNAMIC_CONTENT_PREFIXES,
  BOOKING_ROUTE,
};

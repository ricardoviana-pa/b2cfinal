import "./preview-bootstrap";
import { blockPreviewWrites, isPreviewDeployment, PREVIEW_CSP } from "../lib/preview-isolation";
import { isNewsletterSandboxEnabled, newsletterSandboxRouter } from "../routes/newsletter-sandbox";
import { blogLanguages } from "../../shared/blogPublication";
import express from "express";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { BALANCE_RATE_LIMIT_PER_MIN, balanceTrpcLimiter } from "../lib/balance-rate-limit";
import { PARTNER_PAY_RATE_LIMIT_PER_MIN, partnerPayTrpcLimiter } from "../lib/partner-pay-rate-limit";
import { LEAD_RATE_LIMIT_PER_MIN, leadTrpcLimiter } from "../lib/lead-rate-limit";
import {
  CHARGE_PROCEDURES,
  CHECKOUT_CHARGE_RATE_LIMIT_PER_MIN,
  CHECKOUT_SAVE_RATE_LIMIT_PER_MIN,
  SAVE_PROCEDURES,
  weightedTrpcLimiter,
} from "../lib/checkout-write-rate-limit";
import { visitorRateLimitKey } from "../lib/rate-limit-key";
import { createServer } from "http";
import net from "net";
import fs from "fs";
import path from "path";
import { serviceRouteSlug } from '@shared/serviceRoutes';
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerDevAuthRoutes } from "./devAuth";
import { registerGoogleAuthRoutes } from "./googleAuth";
import { registerBookingRoutes, registerGuestyWebhookRoute } from "../routes/booking";
import { redirectLegacyRecoveryEmail } from "../routes/checkout-recovery-redirect";
import { registerRecoveryOptoutRoute } from "../routes/checkout-recovery-optout";
import { registerStripePayPalWebhookRoute } from "../routes/stripe-paypal-webhook";
import { registerStripeKlarnaWebhookRoute } from "../routes/stripe-klarna-webhook";
import { registerStripeCardWebhookRoute } from "../routes/stripe-card-webhook";
import { registerVitalsRoute } from "../routes/vitals";
import { registerCookieBannerMetricsRoute } from "../routes/cookie-banner-metrics";
import { registerHealthRoutes } from "../routes/health";
import { registerOwnerEnquiryRoutes } from "../routes/owner-enquiries";
import { initialiseOwnerIntakeSchema } from "../services/owner-intake/store";
import { isOwnerIntakeProduction } from "../services/owner-intake/email";
import { startOwnerNotificationSweep } from "../services/owner-intake/service";
import { registerOwnerV4Routes } from "../routes/owner-enquiries-v4";
import { registerOwnerEmailPhotoRoutes } from "../routes/owner-email-photos";
import { registerOwnerEmailEventRoutes } from "../routes/owner-email-events";
import { initialiseV4Schema } from "../services/owner-intake-v4/store";
import { startV4Sweep } from "../services/owner-intake-v4/service";
import { startOwnerCrmSweep } from "../services/owner-crm/service";
import { permissionsPolicyHeader, registerSecurityTxtRoutes } from "../lib/security-headers";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { redirectTarget } from "../lib/redirects";
import { STATIC_SITEMAP_PAGES } from "../lib/sitemap-static";
import { localizedArticleSitemapDates } from "../lib/sitemap-blog";
import { getJournalArticle } from "../services/journal";
import { isGuestyConfigured, warmUpOAuthTokens } from "../lib/guesty";
import { runSync } from "../services/guesty-sync";
import { runDatesOpenedAlerts } from "../services/dates-opened-alert";
import { applyCleaningFeeFix } from "../services/cleaning-fee-sync";
import { runTwoPartsMigrations, scheduleTwoPartsSchemaRetry, TwoPartsSchemaError, verifyTwoPartsColumns } from "../services/two-parts-migrations";
import cron from "node-cron";
import { legacyRedirects } from "../lib/redirects.js";
import { isNonIndexableHost } from "../lib/hosts.js";
import { noStoreIfTracked } from "../lib/trackingParams.js";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Com `true`, o req.ip é o primeiro valor do X-Forwarded-For, que o cliente
  // pode escrever. Serve para o protocolo e o host atrás do proxy; para contar
  // pedidos por visitante usa-se visitorRateLimitKey (server/lib/rate-limit-key.ts).
  app.set("trust proxy", true);
  app.use(redirectLegacyRecoveryEmail);
  // Exact DEV service only; synthetic-only isolated router. All other writes remain blocked.
  if (isNewsletterSandboxEnabled()) app.use("/api/dev/newsletter-sandbox", newsletterSandboxRouter());
  app.use(blockPreviewWrites);

  // Canonical domain redirects — only fires for the exact production bare domain.
  // Uses X-Forwarded-Host directly so dev/stg subdomains are never affected.
  app.use((req, res, next) => {
    const proto = req.headers['x-forwarded-proto'] as string | undefined;
    const fwdHost = (req.headers['x-forwarded-host'] as string | undefined)
      ?.split(',')[0].trim().split(':')[0];

    // Non-www production → www (portug**al**active.com only, not dev/stg/www)
    if (fwdHost === 'portug' + 'alactive.com') {
      noStoreIfTracked(res, req.originalUrl);
      return res.redirect(301, `https://www.portug` + `alactive.com${req.originalUrl}`);
    }

    // HTTP → HTTPS for production domains only
    if (proto === 'http' && fwdHost && (fwdHost === 'portug' + 'alactive.com' || fwdHost === 'www.portug' + 'alactive.com')) {
      noStoreIfTracked(res, req.originalUrl);
      return res.redirect(301, `https://${fwdHost}${req.originalUrl}`);
    }

    next();
  });

  // Gzip/Brotli compression — reduces HTML/CSS/JS payload ~60-80%
  app.use(compression({
    level: 6,                         // balanced speed vs ratio
    threshold: 1024,                  // skip tiny responses (<1KB)
    filter: (req, res) => {
      // Don't compress server-sent events
      if (req.headers.accept === 'text/event-stream') return false;
      return compression.filter(req, res);
    },
  }));

  app.use(helmet({
    // Content-Security-Policy is intentionally disabled. The site runs Google
    // Tag Manager, which injects marketing tags (Facebook Pixel, Microsoft
    // Clarity, Google Ads, …) from domains that change over time. A script-src
    // allowlist breaks those tags on every change — an earlier CSP attempt
    // silently broke FB Pixel + Clarity in production. A correct CSP here needs
    // a dedicated effort (Report-Only monitoring first); until then `false`.
    // The other Helmet protections below (HSTS, X-Frame-Options, nosniff,
    // Referrer-Policy) stay on — they add value without breaking anything.
    contentSecurityPolicy: isPreviewDeployment() ? PREVIEW_CSP : false,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  // Permissions-Policy (desliga câmara, microfone, USB… que o site não usa) e
  // o CORP cross-origin dos estáticos (setStaticFileHeaders em vite.ts):
  // server/lib/security-headers.ts.
  app.use(permissionsPolicyHeader);
  // Liveness para o Render e o monitor de uptime: antes de tudo o resto, sem BD.
  registerHealthRoutes(app);

  // Todos os limites por IP contam pela mesma chave: o endereço que o
  // Cloudflare indica (CF-Connecting-IP), que o cliente não consegue forjar, e
  // o req.ip quando o pedido não veio pelo Cloudflare. Sem ela, um
  // X-Forwarded-For inventado dava um contador novo a cada pedido
  // (server/lib/rate-limit-key.ts explica o que se viu em produção).
  const authLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Too many login attempts. Please try again later." } });
  const apiLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
  const leadLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60 * 1000, max: LEAD_RATE_LIMIT_PER_MIN, standardHeaders: true, legacyHeaders: false, message: { error: "Too many submissions. Please wait a moment." } });

  app.use("/api/auth/google", authLimiter);
  app.use("/api/auth/dev-login", authLimiter);
  app.use("/api/reservations", apiLimiter);
  // Formulários públicos: decide pelo nome do procedimento, para o limite
  // contar também quando o leads.create vem num batch (server/lib/lead-rate-limit.ts).
  app.use("/api/trpc", leadTrpcLimiter(leadLimiter));
  // booking.* e checkout.*: só o que grava, cobra ou envia, pelo nome do
  // procedimento e contando cada chamada de um batch. As leituras (preços da
  // listagem, calendário, cotações, a barra de campanha de todas as páginas)
  // não contam. Antes havia aqui um app.use("/api/trpc/booking", apiLimiter)
  // e outro para "/checkout" que nunca apanharam pedido nenhum
  // (server/lib/checkout-write-rate-limit.ts explica porquê e os números).
  // singleCount: false porque um batch conta uma vez por chamada, de propósito.
  const checkoutChargeLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60 * 1000, max: CHECKOUT_CHARGE_RATE_LIMIT_PER_MIN, standardHeaders: true, legacyHeaders: false, validate: { singleCount: false } });
  const checkoutSaveLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60 * 1000, max: CHECKOUT_SAVE_RATE_LIMIT_PER_MIN, standardHeaders: true, legacyHeaders: false, validate: { singleCount: false } });
  app.use("/api/trpc", weightedTrpcLimiter(checkoutChargeLimiter, CHARGE_PROCEDURES));
  app.use("/api/trpc", weightedTrpcLimiter(checkoutSaveLimiter, SAVE_PROCEDURES));
  // Página da 2.ª parte (pagamento em duas partes): os pedidos tRPC chegam
  // como /api/trpc/balance.view (ou num batch "a.b,balance.help"), que um
  // app.use("/api/trpc/balance") nunca apanha; o matcher decide pelo nome.
  const balanceLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60 * 1000, max: BALANCE_RATE_LIMIT_PER_MIN, standardHeaders: true, legacyHeaders: false });
  app.use("/api/trpc", balanceTrpcLimiter(balanceLimiter));
  // Pagamento das casas parceiras: mesmo motivo, decide pelo nome do procedimento.
  const partnerPayLimiter = rateLimit({ keyGenerator: visitorRateLimitKey, windowMs: 60 * 1000, max: PARTNER_PAY_RATE_LIMIT_PER_MIN, standardHeaders: true, legacyHeaders: false, message: { error: "Too many submissions. Please wait a moment." } });
  app.use("/api/trpc", partnerPayTrpcLimiter(partnerPayLimiter));

  // Guesty webhook needs raw body for signature validation
  registerGuestyWebhookRoute(app);
  registerStripePayPalWebhookRoute(app); // must be before express.json() — needs raw body
  registerStripeKlarnaWebhookRoute(app);
  registerStripeCardWebhookRoute(app); // must be before express.json() — needs raw body
  // Apple Pay: ficheiro de verificação de domínio da Apple (exigido pelo
  // Stripe payment_method_domains; sem ele o botão nunca aparece em Safari)
  app.get("/.well-known/apple-developer-merchantid-domain-association", (_req, res) => {
    res.type("text/plain");
    res.sendFile(path.resolve(process.cwd(), "server", "config", "apple-developer-merchantid-domain-association"));
  });
  // Contacto de segurança (RFC 9116)
  registerSecurityTxtRoutes(app);
  // Separate bounded parser/rate limiter; private files never become public assets.
  registerOwnerV4Routes(app);
  registerOwnerEmailPhotoRoutes(app);
  registerOwnerEmailEventRoutes(app);
  registerOwnerEnquiryRoutes(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // REST booking endpoints (frontend booking flow)
  registerBookingRoutes(app);
  // Bloco 2: opt-out dos lembretes de recuperação (link no rodapé dos emails)
  registerRecoveryOptoutRoute(app);
  registerVitalsRoute(app);
  registerCookieBannerMetricsRoute(app);
  // Saúde do motor da 2.ª parte (pagamento em duas partes) para um monitor
  // externo: 503 se estiver ligado e sem passagem há mais de 30 min. Desligado
  // responde 200 com enabled:false. Não expõe dados de reservas.
  app.get("/api/health/balance-scheduler", async (_req, res) => {
    try {
      const { balanceHealth } = await import("../services/checkout-balance");
      const h = await balanceHealth();
      res.setHeader("Cache-Control", "no-store");
      res.status(h.ok ? 200 : 503).json(h);
    } catch (err: any) {
      res.status(503).json({ ok: false, error: "health check failed" });
    }
  });
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  registerDevAuthRoutes(app);
  registerGoogleAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  // 301 redirects for legacy URLs (Webflow / WP / Joomla migration).
  // Replaces ~30 ad-hoc app.get(...) calls with a centralised, table-driven middleware.
  // Source: Wayback Machine inventory + properties.json slug mapping.
  // See server/lib/redirects.ts for full coverage and tests.
  // Keep non-production hosts out of the index.
  //
  // dev.portugalactive.com serves the same pages as www with the same
  // "index, follow" meta, which makes it a second crawlable copy of the whole
  // catalogue competing with the real site. The canonical points at www, which
  // limits the damage but does not stop the crawling. A header is used rather
  // than the meta tag so it also covers non-HTML responses, and it is driven by
  // the request Host so no per-environment config can drift out of sync.
  app.use((req, res, next) => {
    if (isNonIndexableHost(req.headers.host)) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    }
    next();
  });

  app.use(legacyRedirects);

  /** Destination slugs that are published (status active, not coming soon). */
  function publishedDestinationSlugs(): string[] {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "client", "src", "data", "destinations.json"), "utf-8"));
      return (Array.isArray(raw) ? raw : [])
        .filter((d: any) => d?.slug && d.status === "active" && !d.comingSoon)
        .map((d: any) => d.slug as string);
    } catch {
      return ["minho", "porto", "lisbon", "alentejo", "algarve"];
    }
  }

  // Dynamic sitemap.xml with multi-language support
  const SITEMAP_LANGS = ['en', 'pt', 'fr', 'es', 'it', 'fi', 'de', 'nl', 'sv'];

  app.get("/sitemap.xml", async (_req, res) => {
    try {
      const { getPropertiesForSite } = await import("../services/properties-store");
      const { listBlogPosts, listServices } = await import("../db");
      const properties = await getPropertiesForSite();
      // As duas tabelas estão vazias (o conteúdo vem dos JSON): com a BD em
      // baixo não podem deitar o sitemap abaixo (500 sem cache na edge).
      const blogPosts = await listBlogPosts({ status: "published" }).catch(() => []);
      const serviceItems = await listServices({ activeOnly: true }).catch(() => []);
      const base = "https://www.portugalactive.com";
      const now = new Date().toISOString().split("T")[0];

      // Pages whose content only moves when we deploy (static routes, and the
      // curated JSON collections that ship inside the bundle) are dated by the
      // build itself. Using today's date instead would claim a change that did
      // not happen, and a <lastmod> that is always "today" is one a crawler
      // learns to ignore.
      let deployDate = now;
      try {
        deployDate = fs.statSync(process.argv[1]).mtime.toISOString().split("T")[0];
      } catch { /* fall back to today */ }

      const staticPages = [
        ...STATIC_SITEMAP_PAGES,
        // Every published destination, from the data — drafts ("[TBD]" copy)
        // and coming-soon entries stay out (auditoria set/2026, I2/N19).
        ...publishedDestinationSlugs().map((slug) => ({ loc: `/destinations/${slug}`, priority: "0.9", changefreq: "monthly" })),
      ];

      /** Generate a <url> entry with hreflang alternates for all languages */
      // Photos of a page, as image-sitemap entries (absolute, XML-escaped).
      const imageTags = (images: string[] | undefined) => (images ?? [])
        .map((src) => (src.startsWith("/") ? `${base}${src}` : src))
        .filter((src) => /^https:\/\//.test(src))
        .map((src) => `    <image:image><image:loc>${src.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</image:loc></image:image>`)
        .join("\n");

      const url = (pagePath: string, lang: string, lastmod: string, changefreq: string, priority: string, languages = SITEMAP_LANGS, images?: string[]) => {
        const loc = `${base}/${lang}${pagePath === '/' ? '' : pagePath}`;
        const alternates = languages.map(l =>
          `    <xhtml:link rel="alternate" hreflang="${l}" href="${base}/${l}${pagePath === '/' ? '' : pagePath}" />`
        ).join('\n');
        const xDefault = `    <xhtml:link rel="alternate" hreflang="x-default" href="${base}/en${pagePath === '/' ? '' : pagePath}" />`;
        const imgs = imageTags(images);
        return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n${alternates}\n${xDefault}${imgs ? `\n${imgs}` : ""}\n  </url>`;
      };

      const allUrls: string[] = [];

      // Static pages × all languages
      // A sitemap lists final URLs only: skip anything the legacy redirect
      // table would 301 (a slug renamed in Guesty, a retired route).
      const servedAsIs = (pagePath: string, lang: string) =>
        !redirectTarget(`/${lang}${pagePath === '/' ? '' : pagePath}`);

      for (const lang of SITEMAP_LANGS) {
        for (const p of staticPages) {
          if (!servedAsIs(p.loc, lang)) continue;
          allUrls.push(url(p.loc, lang, deployDate, p.changefreq, p.priority));
        }
      }

      // Dynamic pages × all languages
      const dynamicPages: { path: string; lastmod: string | ((language: string) => string); changefreq: string; priority: string; languages?: string[]; images?: string[] }[] = [];

      for (const p of properties.filter((p: any) => p.slug)) {
        // lastModified is stamped by the Guesty sync from a fingerprint of the
        // page-defining fields, so an untouched home keeps its old date and a
        // real change stands out. Homes synced before that shipped have no
        // stamp yet and fall back to the deploy date.
        const lastmod = (p as any).lastModified || deployDate;
        // The first photos of each home go in as an image sitemap: they live on
        // our own domain (partner homes) or our CDN, and Google Images is a
        // search surface we were not asking for (sitemap audit, 26 Nov 2026).
        const images = Array.isArray((p as any).images) ? ((p as any).images as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 10) : [];
        dynamicPages.push({ path: `/homes/${(p as any).slug}`, lastmod, changefreq: "weekly", priority: "0.9", images });
      }

      // Blog: articles live in client/src/data/blog.json, NOT the blogPosts
      // table (see getBlogArticleBySlugCached in _core/vite.ts). Querying only
      // the DB silently emitted zero /blog/* URLs while 39 published articles
      // were live and returning 200 — orphaned from the sitemap. Union both so
      // the file-based articles are covered and any future DB post still is.
      const blogSlugs = new Set<string>();
      try {
        const blogPath = path.join(process.cwd(), "client", "src", "data", "blog.json");
        const blogFile = JSON.parse(fs.readFileSync(blogPath, "utf-8"));
        for (const a of (blogFile.articles || [])) {
          if (!a?.slug || a.status !== "published") continue;
          blogSlugs.add(a.slug);
          const languages = blogLanguages(a);
          // Use the same localized record as the visible review date and Article
          // schema. A translated edition can be revised after its English source.
          const reviewDates = await localizedArticleSitemapDates(a, languages, now, getJournalArticle);
          const lastmod = (lang: string) => reviewDates.get(lang)!;
          dynamicPages.push({ path: `/blog/${a.slug}`, lastmod, changefreq: "monthly", priority: "0.8", languages });
        }
      } catch (e) {
        console.warn("[Sitemap] could not load blog.json", e);
      }

      for (const p of blogPosts.filter((p: any) => p.slug && !blogSlugs.has((p as any).slug))) {
        const mod = (p as any).updatedAt || (p as any).publishedAt || (p as any).createdAt;
        const lastmod = mod ? new Date(mod).toISOString().split("T")[0] : now;
        dynamicPages.push({ path: `/blog/${(p as any).slug}`, lastmod, changefreq: "monthly", priority: "0.8" });
      }

      // Services: same split as the blog — the live pages are driven by
      // client/src/data/services.json while listServices() reads an empty
      // table, so every /services/* URL was missing from the sitemap despite
      // returning 200. Union both, file first.
      const serviceSlugs = new Set<string>();
      try {
        const svcPath = path.join(process.cwd(), "client", "src", "data", "services.json");
        const svcFile = JSON.parse(fs.readFileSync(svcPath, "utf-8"));
        for (const sv of (svcFile.services || svcFile || [])) {
          if (!sv?.slug) continue;
          serviceSlugs.add(sv.slug);
          dynamicPages.push({ path: `/services/${sv.slug}`, lastmod: deployDate, changefreq: "monthly", priority: "0.8" });
        }
        const publishedProducts = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'client', 'src', 'data', 'products.json'), 'utf-8'));
        for (const product of publishedProducts) {
          if (product.type !== 'service' || !product.isActive || !product.slug) continue;
          const slug = serviceRouteSlug(product.slug);
          if (serviceSlugs.has(slug)) continue;
          serviceSlugs.add(slug);
          dynamicPages.push({ path: `/services/${slug}`, lastmod: deployDate, changefreq: 'monthly', priority: '0.8' });
        }
      } catch (e) {
        console.warn("[Sitemap] could not load services.json", e);
      }

      for (const s of serviceItems.filter((s: any) => s.slug && !serviceSlugs.has((s as any).slug))) {
        dynamicPages.push({ path: `/services/${(s as any).slug}`, lastmod: deployDate, changefreq: "monthly", priority: "0.8" });
      }

      // Experience detail pages (from static JSON — these are curated activity PDPs)
      try {
        // process.cwd(), not __dirname: the server is bundled to dist/index.js,
        // where "../.." resolved to the parent of the project root and this
        // read failed with ENOENT on every request — the catch below turned
        // that into a warning, so the sitemap shipped with no experience URLs.
        const expPath = path.join(process.cwd(), "client", "src", "data", "experienceDetails.json");
        const expData = JSON.parse(fs.readFileSync(expPath, "utf-8"));
        for (const exp of (expData.experiences || [])) {
          if (exp.slug) {
            dynamicPages.push({ path: `/experiences/${exp.slug}`, lastmod: deployDate, changefreq: "monthly", priority: "0.8" });
          }
        }
      } catch (e) {
        console.warn("[Sitemap] could not load experienceDetails.json", e);
      }

      for (const lang of SITEMAP_LANGS) {
        for (const dp of dynamicPages) {
          if (dp.languages && !dp.languages.includes(lang)) continue;
          if (!servedAsIs(dp.path, lang)) continue;
          const lastmod = typeof dp.lastmod === "function" ? dp.lastmod(lang) : dp.lastmod;
          allUrls.push(url(dp.path, lang, lastmod, dp.changefreq, dp.priority, dp.languages, dp.images));
        }
      }

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${allUrls.join("\n")}
</urlset>`;

      res.setHeader("Content-Type", "application/xml");
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.send(xml);
    } catch (err) {
      console.error("[Sitemap] Error generating sitemap:", err);
      res.status(500).send("Error generating sitemap");
    }
  });

  // ── IndexNow: notify Bing/Yandex when content changes ──────────────
  // POST /api/indexnow { urls: ["/homes/new-villa-slug"] }
  // Protected by admin key. Call after property sync or blog publish.
  // Key + submission live in services/indexnow.ts so the Guesty sync and this
  // route cannot drift apart on the key or the endpoint contract.
  const { INDEXNOW_KEY, submitUrls } = await import("../services/indexnow");

  // Serve the key verification file
  app.get(`/${INDEXNOW_KEY}.txt`, (_req, res) => {
    res.type('text/plain').send(INDEXNOW_KEY);
  });

  app.post('/api/indexnow', async (req, res) => {
    const adminKey = req.headers['x-admin-key'];
    if (!adminKey || adminKey !== process.env.ADMIN_API_KEY) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const { urls } = req.body as { urls?: string[] };
    if (!urls || !urls.length) return res.status(400).json({ error: 'urls[] required' });

    const result = await submitUrls(urls);
    if (!result.ok) return res.status(502).json({ error: result.error ?? `IndexNow returned ${result.status}` });
    res.json({ status: result.status, submitted: result.submitted });
  });

  // Admin email trigger endpoints
  const adminAuth = (req: any, res: any, next: any) => {
    const key = req.headers["x-admin-key"];
    const expected = process.env.ADMIN_API_KEY;
    if (!expected || key !== expected) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    next();
  };

  app.post("/api/admin/send-pre-arrival/:tripId", adminAuth, async (req, res) => {
    try {
      const { sendPreArrival } = await import("../services/transactional-email");
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return res.status(500).json({ error: "Database not available" });
      const [rows] = await (db as any).execute("SELECT * FROM customer_trips WHERE id = ?", [req.params.tripId]);
      const trip = (rows as any[])?.[0];
      if (!trip) return res.status(404).json({ error: "Trip not found" });
      const [userRows] = await (db as any).execute("SELECT email, name FROM users WHERE id = ?", [trip.userId]);
      const user = (userRows as any[])?.[0];
      if (!user?.email) return res.status(400).json({ error: "No guest email found" });
      await sendPreArrival({
        guestName: user.name || "Guest",
        guestEmail: user.email,
        propertyName: trip.propertyName || "Portugal Active Home",
        checkIn: trip.checkIn,
      });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/admin/send-post-stay/:tripId", adminAuth, async (req, res) => {
    try {
      const { sendPostStay } = await import("../services/transactional-email");
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) return res.status(500).json({ error: "Database not available" });
      const [rows] = await (db as any).execute("SELECT * FROM customer_trips WHERE id = ?", [req.params.tripId]);
      const trip = (rows as any[])?.[0];
      if (!trip) return res.status(404).json({ error: "Trip not found" });
      const [userRows] = await (db as any).execute("SELECT email, name FROM users WHERE id = ?", [trip.userId]);
      const user = (userRows as any[])?.[0];
      if (!user?.email) return res.status(400).json({ error: "No guest email found" });
      await sendPostStay({
        guestName: user.name || "Guest",
        guestEmail: user.email,
        propertyName: trip.propertyName || "Portugal Active Home",
      });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Prerender.io — serve pre-rendered HTML to search engine + AI bots.
  // Only active when PRERENDER_TOKEN env var is set (production).
  // Without it, JS-less crawlers (notably AI crawlers) get the empty SPA
  // shell. Server-side meta + JSON-LD still describe the page, but the body
  // prose only becomes crawlable once this is enabled.
  if (process.env.PRERENDER_TOKEN) {
    try {
      const prerender = (await import('prerender-node')).default;
      prerender.set('prerenderToken', process.env.PRERENDER_TOKEN);
      // prerender-node's default UA list predates the AI crawlers, which are
      // exactly the ones that DON'T execute JS and most need pre-rendering.
      const aiCrawlers = [
        'gptbot', 'oai-searchbot', 'chatgpt-user', 'perplexitybot',
        'perplexity-user', 'claudebot', 'claude-web', 'anthropic-ai',
        'google-extended', 'ccbot', 'meta-externalagent', 'bytespider',
        'amazonbot', 'applebot-extended', 'diffbot',
      ];
      for (const ua of aiCrawlers) {
        if (!(prerender as any).crawlerUserAgents.includes(ua)) {
          (prerender as any).crawlerUserAgents.push(ua);
        }
      }
      app.use(prerender);
      console.info(`[prerender] Active — ${(prerender as any).crawlerUserAgents.length} crawler UAs (incl. AI bots)`);
    } catch {
      console.warn('[prerender] prerender-node not installed, skipping bot pre-rendering');
    }
  } else {
    console.warn('[prerender] PRERENDER_TOKEN not set — bots receive the CSR shell (meta + JSON-LD only, no body prose).');
  }

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.info(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  // Owner enquiries: additive schema must be ready before acknowledging requests.
  if (isOwnerIntakeProduction()) {
    try {
      if (!await initialiseOwnerIntakeSchema()) console.warn("[Owner intake] schema unavailable; readiness remains closed");
      if (!await initialiseV4Schema()) console.warn("[Owner intake v4] schema unavailable; readiness remains closed");
    } catch {
      console.warn("[Owner intake] schema unavailable; readiness remains closed");
    }
  }

  // Auto-migrate: ensure new tables exist (idempotent, safe to run on every deploy)
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (db) {
      await (db as any).execute(`
        CREATE TABLE IF NOT EXISTS \`property_referrals\` (
          \`id\` int AUTO_INCREMENT NOT NULL,
          \`referrerId\` int NOT NULL,
          \`ownerName\` varchar(255) NOT NULL,
          \`ownerEmail\` varchar(320),
          \`ownerPhone\` varchar(50),
          \`propertyAddress\` varchar(500),
          \`propertyCity\` varchar(100),
          \`propertyRegion\` varchar(100),
          \`propertyBedrooms\` int,
          \`propertyType\` varchar(100),
          \`propertyDescription\` text,
          \`notes\` text,
          \`tier\` enum('select','luxury'),
          \`status\` enum('submitted','contacted','under_review','signed','rejected') NOT NULL DEFAULT 'submitted',
          \`rewardAmount\` int NOT NULL DEFAULT 0,
          \`rewardPaid\` boolean NOT NULL DEFAULT false,
          \`adminNotes\` text,
          \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY(\`id\`),
          INDEX \`idx_property_referrals_referrer\` (\`referrerId\`),
          INDEX \`idx_property_referrals_status\` (\`status\`)
        )
      `);
      console.info("[Migration] property_referrals table OK");
    }
  } catch (migErr: any) {
    console.warn("[Migration] property_referrals:", migErr.message);
  }

  // Field Core Web Vitals (server/routes/vitals.ts). Anonymous rows, kept 90 days.
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (db) {
      await (db as any).execute(`
        CREATE TABLE IF NOT EXISTS \`web_vitals\` (
          \`id\` int AUTO_INCREMENT NOT NULL,
          \`metric\` varchar(8) NOT NULL,
          \`value\` double NOT NULL,
          \`rating\` varchar(20) NOT NULL,
          \`page\` varchar(80) NOT NULL,
          \`lang\` varchar(2) NOT NULL DEFAULT '',
          \`device\` varchar(10) NOT NULL,
          \`conn\` varchar(8),
          \`target\` varchar(200),
          \`detail\` text,
          \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY(\`id\`),
          INDEX \`idx_web_vitals_metric_created\` (\`metric\`, \`createdAt\`)
        )
      `);
      await (db as any).execute("DELETE FROM `web_vitals` WHERE `createdAt` < NOW() - INTERVAL 90 DAY");
      console.info("[Migration] web_vitals table OK");
    }
  } catch (migErr: any) {
    console.warn("[Migration] web_vitals:", migErr.message);
  }

  // Anonymous cookie banner daily counters.
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (db) {
      await (db as any).execute(`
        CREATE TABLE IF NOT EXISTS cookie_banner_daily (
          day DATE NOT NULL,
          device VARCHAR(10) NOT NULL,
          event VARCHAR(12) NOT NULL,
          total BIGINT UNSIGNED NOT NULL DEFAULT 0,
          PRIMARY KEY (day, device, event)
        )
      `);
      console.info("[Migration] cookie_banner_daily table OK");
      await (db as any).execute("CREATE TABLE IF NOT EXISTS management_cookie_banner_daily LIKE cookie_banner_daily");
      console.info("[Migration] management_cookie_banner_daily table OK");
    }
  } catch {
    console.warn("[Migration] cookie_banner_daily failed");
  }

  // Checkout 2.0 (Fase 1): booking_intents — server-side checkout state.
  // Same idempotent boot-migration pattern as property_referrals above.
  let twoPartsSchemaVerified = false;
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (db) {
      await (db as any).execute(`
        CREATE TABLE IF NOT EXISTS \`booking_intents\` (
          \`id\` varchar(36) NOT NULL,
          \`listingId\` varchar(64) NOT NULL,
          \`propertyName\` varchar(255),
          \`propertySlug\` varchar(255),
          \`destination\` varchar(255),
          \`guestyQuoteId\` varchar(64),
          \`checkIn\` varchar(10) NOT NULL,
          \`checkOut\` varchar(10) NOT NULL,
          \`guests\` int NOT NULL,
          \`ratePlanId\` varchar(64),
          \`ratePlanType\` enum('flexible','non_refundable','other'),
          \`email\` varchar(320),
          \`guestFirstName\` varchar(100),
          \`guestLastName\` varchar(100),
          \`guestPhone\` varchar(50),
          \`nif\` varchar(20),
          \`quote\` json,
          \`extras\` json,
          \`reception\` json,
          \`flex\` boolean NOT NULL DEFAULT false,
          \`recovery_stage\` int NOT NULL DEFAULT 0,
          \`status\` enum('draft','contact_captured','payment_pending','paid','expired') NOT NULL DEFAULT 'draft',
          \`locale\` varchar(5),
          \`reservationId\` varchar(64),
          \`confirmationCode\` varchar(64),
          \`createdAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updatedAt\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          \`expiresAt\` timestamp NULL,
          PRIMARY KEY(\`id\`),
          INDEX \`idx_booking_intents_status\` (\`status\`),
          INDEX \`idx_booking_intents_email\` (\`email\`)
        )
      `);
      // Fase 2 added the `reception` column — add it to tables created before
      // that (CREATE TABLE IF NOT EXISTS above is a no-op on existing tables).
      // A duplicate-column error just means it's already there.
      try {
        await (db as any).execute("ALTER TABLE `booking_intents` ADD COLUMN `reception` json");
        console.info("[Migration] booking_intents.reception column added");
      } catch (alterErr: any) {
        if (!/duplicate column|exists/i.test(alterErr?.message || "")) {
          console.warn("[Migration] booking_intents.reception:", alterErr.message);
        }
      }
      // Fase 4: recovery_stage tracks the abandonment emails already sent
      // (0 = none, 1 = 1h, 2 = 20h) — same add-column pattern as reception.
      try {
        await (db as any).execute("ALTER TABLE `booking_intents` ADD COLUMN `recovery_stage` int NOT NULL DEFAULT 0");
        console.info("[Migration] booking_intents.recovery_stage column added");
      } catch (alterErr: any) {
        if (!/duplicate column|exists/i.test(alterErr?.message || "")) {
          console.warn("[Migration] booking_intents.recovery_stage:", alterErr.message);
        }
      }
      // Bloco 2: opt-out dos lembretes de recuperação (link no rodapé dos
      // emails) — mesmo padrão idempotente de add-column.
      try {
        await (db as any).execute("ALTER TABLE `booking_intents` ADD COLUMN `recovery_optout` boolean NOT NULL DEFAULT false");
        console.info("[Migration] booking_intents.recovery_optout column added");
      } catch (alterErr: any) {
        // drizzle wraps driver errors ("Failed query: …" with the MySQL error
        // in .cause) — check both, and never abort the remaining ALTERs.
        if (!/duplicate column|exists/i.test(`${alterErr?.message || ""} ${alterErr?.cause?.message || ""}`)) {
          console.warn("[Migration] booking_intents.recovery_optout:", alterErr.message);
        }
      }
      try {
        await (db as any).execute("ALTER TABLE `booking_intents` ADD COLUMN `payment_intent_id` varchar(64)");
        console.info("[Migration] booking_intents.payment_intent_id column added");
      } catch (alterErr: any) {
        if (!/duplicate column|exists/i.test(`${alterErr?.message || ""} ${alterErr?.cause?.message || ""}`)) {
          console.warn("[Migration] booking_intents.payment_intent_id:", alterErr.message);
        }
      }
      // Funil de recuperação (set/2026): Flex oferecido e alerta ao concierge
      for (const [col, ddl] of [
        ["flex_gift_until", "ALTER TABLE `booking_intents` ADD COLUMN `flex_gift_until` timestamp NULL"],
        ["concierge_alerted", "ALTER TABLE `booking_intents` ADD COLUMN `concierge_alerted` boolean NOT NULL DEFAULT false"],
        // Contacto 3 do funil (nov/2026): desconto oferecido até esta data
        ["discount_gift_until", "ALTER TABLE `booking_intents` ADD COLUMN `discount_gift_until` timestamp NULL"],
      ] as const) {
        try {
          await (db as any).execute(ddl);
          console.info(`[Migration] booking_intents.${col} column added`);
        } catch (alterErr: any) {
          if (!/duplicate column|exists/i.test(`${alterErr?.message || ""} ${alterErr?.cause?.message || ""}`)) {
            console.warn(`[Migration] booking_intents.${col}:`, alterErr.message);
          }
        }
      }
      // Pagamento em duas partes (Fase 1, dormente): colunas novas em
      // booking_intents e as tabelas do motor (services/two-parts-migrations.ts).
      // Cada passo é independente e tolera "já existe".
      const executeTwoParts = (q: string) => (db as any).execute(q);
      const twoParts = await runTwoPartsMigrations(executeTwoParts);
      console.info(
        `[Migration] two-parts: added=[${twoParts.added.join(", ")}] ` +
          `existing=${twoParts.existing.length} failed=${twoParts.failed.length}`,
      );
      for (const f of twoParts.failed) console.warn(`[Migration] two-parts ${f.step}:`, f.error);
      // O select de getBookingIntent passa a pedir as colunas novas: se
      // faltarem, partem TODOS os checkouts. Lança TwoPartsSchemaError, que
      // o catch abaixo transforma em saída antes do listen.
      twoPartsSchemaVerified = await verifyTwoPartsColumns(executeTwoParts);
      console.info("[Migration] booking_intents table OK");
      // Índices de leitura (quota do TiDB, 28 out 2026): os crons de 10 min
      // deixam de ler booking_intents/leads inteiras. Fail-soft.
      try {
        const { ensureReadIndexes } = await import("../services/db-indexes");
        const idx = await ensureReadIndexes(executeTwoParts);
        console.info(`[Migration] read indexes: added=[${idx.added.join(", ")}] existing=${idx.existing.length} failed=${idx.failed.length}`);
        for (const f of idx.failed) console.warn(`[Migration] read index ${f.index}:`, f.error);
      } catch (idxErr: any) {
        console.warn("[Migration] read indexes:", idxErr?.message);
      }
    }
  } catch (migErr: any) {
    if (migErr instanceof TwoPartsSchemaError) {
      // Fail-closed, como o preview-isolation: este arranque morre antes do
      // server.listen, o health check falha e o Render mantém no ar a versão
      // anterior (que não pede estas colunas). Nunca servir com o esquema a
      // meio.
      console.error(`[Migration] FATAL: ${migErr.message}. Arranque abortado para não partir o checkout.`);
      process.exit(1);
    }
    console.warn("[Migration] booking_intents:", migErr.message);
  }
  // BD em baixo no arranque: as migrações não correram ou não se confirmaram.
  // Repetem-se em segundo plano até o esquema estar confirmado, para o select
  // de getBookingIntent não ficar a pedir colunas que não existem.
  if (!twoPartsSchemaVerified && process.env.DATABASE_URL) {
    scheduleTwoPartsSchemaRetry(
      async () => {
        const { getDb } = await import("../db");
        const db = await getDb();
        return db ? (q: string) => (db as any).execute(q) : null;
      },
      (() => {
        const alert = (lines: string[]) =>
          import("../services/transactional-email")
            .then(({ sendOpsAlert }) =>
              sendOpsAlert("CHECKOUT EM RISCO: colunas do pagamento em duas partes por confirmar", lines, { copyToSales: true }),
            )
            .catch(() => {});
        return {
          onSchemaMissing: (err: Error) => void alert([
            `O servidor arrancou com a BD em baixo e, quando ela voltou, a migração de booking_intents não ficou feita.`,
            `Enquanto as colunas faltarem, abrir ou pagar um checkout falha. Fazer um novo deploy (ou reiniciar o serviço) resolve se a BD estiver de pé.`,
            `Erro: ${err.message}`,
          ]),
          onGiveUp: (attempts: number) => void alert([
            `O servidor arrancou com a BD em baixo e, ao fim de ${attempts} tentativas, ainda não confirmou as colunas de booking_intents.`,
            `Se a BD já estiver de pé, abrir ou pagar um checkout pode estar a falhar: fazer um novo deploy (ou reiniciar o serviço).`,
          ]),
          // A BD voltou: os índices de leitura que falharam no arranque.
          onConfirmed: async (execute: (q: string) => Promise<unknown>) => {
            const { ensureReadIndexes } = await import("../services/db-indexes");
            const idx = await ensureReadIndexes(execute);
            console.info(`[Migration] read indexes (BD de volta): added=[${idx.added.join(", ")}] existing=${idx.existing.length} failed=${idx.failed.length}`);
          },
        };
      })(),
    );
  }

  // Origem da visita (UTM, tipo de clique, domínio de origem, página de
  // entrada) de cada intent. Tabela à parte e bloco à parte: se falhar, só a
  // linha "Origem:" da nota fica em falta; os intents não mudam. Os toques
  // valem 30 dias; passados 31 o registo sai daqui (minimização), na limpeza
  // periódica arrancada depois do listen (startIntentOriginPurge).
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (db) {
      await (db as any).execute(`
        CREATE TABLE IF NOT EXISTS \`booking_intent_origins\` (
          \`intent_id\` varchar(36) NOT NULL,
          \`origin\` json NOT NULL,
          \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY(\`intent_id\`),
          INDEX \`idx_booking_intent_origins_updated\` (\`updated_at\`)
        )
      `);
      console.info("[Migration] booking_intent_origins table OK");
    }
  } catch (migErr: any) {
    console.warn("[Migration] booking_intent_origins:", migErr.message);
  }

  // Sinais da Meta por intent (CAPI): só existem com "Aceitar tudo"; saem 31
  // dias depois (services/ad-signals-store.ts, limpeza arrancada no listen).
  try {
    const { getDb } = await import("../db");
    const db = await getDb();
    if (db) {
      await (db as any).execute(`
        CREATE TABLE IF NOT EXISTS \`booking_intent_ad_signals\` (
          \`intent_id\` varchar(36) NOT NULL,
          \`fbp\` varchar(255) NULL,
          \`fbc\` varchar(512) NULL,
          \`oppref\` varchar(1024) NULL,
          \`obref\` varchar(1024) NULL,
          \`openai_measurement\` boolean NOT NULL DEFAULT FALSE,
          \`user_agent\` varchar(512) NULL,
          \`client_ip\` varchar(64) NULL,
          \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY(\`intent_id\`),
          INDEX \`idx_booking_intent_ad_signals_updated\` (\`updated_at\`)
        )
      `);
      for (const [column, sqlType] of [["oppref", "varchar(1024) NULL"], ["obref", "varchar(1024) NULL"], ["openai_measurement", "boolean NOT NULL DEFAULT FALSE"]]) {
        try {
          await (db as any).execute(`ALTER TABLE \`booking_intent_ad_signals\` ADD COLUMN \`${column}\` ${sqlType}`);
        } catch (err: any) {
          if (!/duplicate column/i.test(String(err?.message))) throw err;
        }
      }
      console.info("[Migration] booking_intent_ad_signals table OK");
    }
  } catch (migErr: any) {
    console.warn("[Migration] booking_intent_ad_signals:", migErr.message);
  }

  server.listen(port, () => {
    console.info(`Server running on http://localhost:${port}/`);
    startOwnerNotificationSweep();
    startV4Sweep();
    startOwnerCrmSweep();

    // Apple Pay: garante o domínio registado na conta Stripe da plataforma
    // (idempotente; dev regista dev., produção regista o domínio live)
    import("../services/apple-pay-domain")
      .then((m) => m.ensureApplePayDomain())
      .catch((e) => console.warn("[ApplePay] boot:", e?.message));

    // Rede de segurança do cartão 2b: auto-regista o webhook no Stripe e
    // guarda o signing secret na app_config (sem passos manuais nem env).
    import("../services/stripe-card-webhook-setup")
      .then((m) => m.ensureCardWebhookEndpoint())
      .catch((e) => console.warn("[CardWebhook] boot:", e?.message));

    // Deploy novo → purga a CDN passados 90 s (auditoria set/2026, N2). Só em
    // produção e só com CLOUDFLARE_API_TOKEN; ver services/cdn-purge.ts.
    import("../services/cdn-purge")
      .then((m) => m.scheduleBootPurge())
      .catch((e) => console.warn("[CDN] boot:", e?.message));

    // Checkout 2.0 (Fase 4): abandonment recovery emails (1h + 20h).
    // Fail-soft — the sweep no-ops when the DB is unavailable.
    try {
      import("../services/checkout-recovery")
        .then(({ startCheckoutRecoveryScheduler }) => startCheckoutRecoveryScheduler())
        .catch((e) => console.warn("[Recovery] Scheduler not started:", e?.message ?? e));
    } catch (e: any) {
      console.warn("[Recovery] Scheduler not started:", e?.message ?? e);
    }

    // Origem da visita: apaga os registos com mais de 31 dias, 1 min depois
    // do arranque e a cada 6 h (services/visit-origin-store.ts).
    import("../services/visit-origin-store")
      .then(({ startIntentOriginPurge }) => startIntentOriginPurge())
      .catch((e) => console.warn("[VisitOrigin] limpeza não arrancou:", e?.message ?? e));
    import("../services/ad-signals-store")
      .then(({ startAdSignalsPurge }) => startAdSignalsPurge())
      .catch((e) => console.warn("[AdSignals] limpeza não arrancou:", e?.message ?? e));

    // Casas parceiras (Tripwix): os calendários vêm da BD e de um job a ritmo
    // fixo (≤ 35 leituras/h; o limite deles é 100/h). Os pedidos dos
    // hóspedes já não chamam a Tripwix (services/tripwix-calendar.ts).
    import("../services/tripwix-refresh")
      .then(({ startTripwixRefresh }) => startTripwixRefresh())
      .catch((e) => console.warn("[Tripwix] refresh dos calendários não arrancou:", e?.message ?? e));

    // Casas parceiras com valor retido no cartão: confere os pedidos abertos
    // com o Stripe de 5 em 5 minutos, para o caso de um evento não chegar.
    import("../services/partner-pay")
      .then(({ startPartnerPaymentSweep }) => startPartnerPaymentSweep())
      .catch((e) => console.warn("[Partner pay] a passagem não arrancou:", e?.message ?? e));

    // Pagamento em duas partes (Fase 2): motor da 2.ª parte e digest diário às
    // 09:00 de Lisboa. O motor só corre com CHECKOUT_BALANCE=true no serviço
    // de produção (canRunBalanceEngine). O digest é agendado no serviço de
    // produção mesmo com o motor desligado (o kill switch): é aí que a equipa
    // vê as linhas abertas que ninguém está a cobrar nem a cancelar. Quem
    // decide se sai é sendDailyBalanceDigest.
    import("../services/checkout-balance")
      .then(({ startBalanceEngine, isBalanceProductionService, sendDailyBalanceDigest }) => {
        startBalanceEngine();
        if (isBalanceProductionService()) {
          cron.schedule(
            "0 9 * * *",
            () => void sendDailyBalanceDigest().catch((e) => console.warn("[Balance] digest falhou:", e?.message)),
            { timezone: "Europe/Lisbon" },
          );
        }
      })
      .catch((e) => console.warn("[Balance] motor não arrancou:", e?.message ?? e));

    // Spec §14: retry persistente de pagamentos capturados sem reserva criada
    // (o setTimeout do webhook morre num restart; este sweep vive da BD).
    try {
      import("../services/checkout-card-charge")
        .then(({ startCardSettleSweep }) => startCardSettleSweep())
        .catch((e) => console.warn("[Card2b] Settle sweep not started:", e?.message ?? e));
    } catch (e: any) {
      console.warn("[Card2b] Settle sweep not started:", e?.message ?? e);
    }

    // Vigilância dos folios de venda direta (services/folio-guard.ts): ronda
    // diária; os webhooks do Guesty agendam verificações por reserva.
    import("../services/folio-guard")
      .then(({ startFolioGuard }) => startFolioGuard())
      .catch((e) => console.warn("[FolioGuard] nao arrancou:", e?.message ?? e));

    // booking.portugalactive.com forwards here: map every published home's
    // Guesty id to its page, from the live store rather than the snapshot.
    const refreshRedirectHomes = async () => {
      try {
        const [{ getPropertiesForSite }, { registerLiveHomes, setLiveHomesLoader }] = await Promise.all([
          import("../services/properties-store"),
          import("../lib/redirects"),
        ]);
        setLiveHomesLoader(getPropertiesForSite);
        registerLiveHomes(await getPropertiesForSite());
      } catch (e: any) {
        console.warn("[Redirects] live homes not loaded:", e?.message ?? e);
      }
    };
    refreshRedirectHomes();
    setInterval(refreshRedirectHomes, 30 * 60 * 1000).unref?.();

    // Guesty sync: pull listings (photos, texts, pricing).
    // DISABLED on startup to prevent OAuth rate-limit exhaustion during deploys.
    // Static fallback JSON (auto-committed to GitHub by previous syncs) covers the gap.
    // Cron fires at 07:00 and 19:00 Lisbon time for regular updates.
    // Pre-fetch OAuth tokens so the first visitor doesn't wait for token negotiation
    if (isGuestyConfigured()) {
      warmUpOAuthTokens().catch(() => {/* non-blocking */});
    }

    if (isGuestyConfigured()) {
      cron.schedule("0 7,19 * * *", () => {
        console.info("[Cron] Running scheduled Guesty sync...");
        runSync()
          .then((p) => console.info(`[Cron] Guesty sync complete → ${p}`))
          .catch((e) => {
            // Surface the real HTTP status + Guesty error body so failures are
            // diagnosable without source access (401 = bad secret, 403 = missing
            // scope, 400 = invalid_scope/grant). A GuestyClientError carries
            // status/endpoint/details; plain errors fall back to the message.
            const status = e?.status ?? "n/a";
            const endpoint = e?.endpoint ?? "n/a";
            let details = e?.details;
            if (details && typeof details !== "string") {
              try { details = JSON.stringify(details); } catch { details = String(details); }
            }
            console.warn(
              `[Cron] Guesty sync failed: ${e?.message ?? e} ` +
              `(status=${status}, endpoint=${endpoint}, details=${details ?? "none"})`
            );
          });
      }, { timezone: "Europe/Lisbon" });
      console.info("[Cron] Guesty sync scheduled — 07:00 and 19:00 Europe/Lisbon (no startup sync)");

      // "Your dates opened" alerts — 40 min after each sync, so the calendars
      // the sweep reads reflect the fresh availability. One email per lead ever
      // (stamped in metadata); see services/dates-opened-alert.ts.
      cron.schedule("40 7,19 * * *", () => {
        runDatesOpenedAlerts()
          .then((r) => console.info(`[Cron] Dates-opened sweep → ${r}`))
          .catch((e) => console.warn(`[Cron] Dates-opened sweep failed: ${e?.message ?? e}`));
      }, { timezone: "Europe/Lisbon" });
      console.info("[Cron] Dates-opened alerts scheduled — 07:40 and 19:40 Europe/Lisbon");

      // Cleaning-fee drift sync — forces every rate plan's cleaning fee to
      // match its listing's cleaningFee field. Runs 15 min after each Guesty
      // pull so the audit uses fresh data. Gated by CLEANING_FEE_SYNC_ENABLED
      // until manual dry-run validates write capability — see
      // scripts/cleaning-fees.ts.
      const cleaningSyncMode = process.env.CLEANING_FEE_SYNC_ENABLED;
      if (cleaningSyncMode === "dryrun" || cleaningSyncMode === "apply") {
        const dryRun = cleaningSyncMode !== "apply";
        cron.schedule("15 7,19 * * *", () => {
          console.info(`[Cron] Cleaning-fee sync (${dryRun ? "DRY-RUN" : "APPLY"})...`);
          applyCleaningFeeFix({ dryRun, onStep: (m) => console.info(`[Cron]  ${m}`) })
            .then((r) =>
              console.info(
                `[Cron] Cleaning-fee sync done: scanned=${r.scannedRatePlans}, drift=${r.outOfSync.length}, ` +
                  `${dryRun ? "would-update" : "updated"}=${r.succeeded}, failed=${r.failed.length}`,
              ),
            )
            .catch((e) => console.warn(`[Cron] Cleaning-fee sync failed: ${e?.message ?? e}`));
        }, { timezone: "Europe/Lisbon" });
        console.info(`[Cron] Cleaning-fee sync scheduled — 07:15 and 19:15 Europe/Lisbon (${dryRun ? "dry-run" : "APPLY"})`);
      } else {
        console.info("[Cron] Cleaning-fee sync DISABLED (set CLEANING_FEE_SYNC_ENABLED=dryrun or apply)");
      }
    }
  });
}

startServer().catch(console.error);

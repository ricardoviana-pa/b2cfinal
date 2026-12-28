/* ==========================================================================
   BLOG ARTICLE — Single article view with editorial layout
   ========================================================================== */

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { getDisplayName } from '@shared/displayName';
import { articleContents, reviewedArticleDate } from '@shared/articleNavigation';
import { pushDL, pushEcommerce } from '@/lib/datalayer';
import { useParams, Link, useSearch } from 'wouter';
import { withEditorialTrip } from '@shared/editorialTripContext';
import ArticleBody from '@/components/blog/ArticleBody';
import EditorialGallery, { hasEditorialGallery } from '@/components/blog/EditorialGallery';
import { stripPhotoLines } from '@shared/articlePhotos';
import { journalLocale } from '@shared/journal';
import { useTranslation } from 'react-i18next';
import { blogAuthorName, blogAuthorRole, blogCategoryLabel } from '@/lib/blogLabels';
import { usePageMeta } from '@/hooks/usePageMeta';
import { cdnResize, cdnSrcSet } from '@/lib/images';
import { ArrowLeft, Clock, Calendar, Share2, ArrowRight, Play, ExternalLink } from 'lucide-react';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { StructuredData, buildArticleSchema, buildBreadcrumbSchema } from '@/components/seo/StructuredData';
import AnswerCapsule from '@/components/seo/AnswerCapsule';
import JournalRequestState from '@/components/blog/JournalRequestState';
import { trpc } from '@/lib/trpc';

// These reviewed planning guides have a specific search and destination page.
// Keep Esposende local rather than inheriting the broader Minho article tag.
const GUIDE_DESTINATIONS: Partial<Record<string, { slug: string; name?: string; homesHref: string }>> = {
  'viana-do-castelo-guide': { slug: 'viana-do-castelo', name: 'Viana do Castelo', homesHref: '/homes?location=viana-do-castelo' },
  'complete-guide-north-portugal': { slug: 'minho', homesHref: '/homes?destination=minho' },
  'esposende-guide': { slug: 'esposende', name: 'Esposende', homesHref: '/homes?location=esposende' },
};

/* ── Video embed: supports Vimeo (primary) and YouTube (fallback) ── */
function VideoEmbed({ vimeoId, videoId, title }: { vimeoId?: string; videoId?: string; title: string }) {
  const [embedFailed, setEmbedFailed] = useState(false);
  const handleError = useCallback(() => setEmbedFailed(true), []);

  const isVimeo = !!vimeoId;
  const embedSrc = isVimeo
    ? `https://player.vimeo.com/video/${vimeoId}?badge=0&autopause=0&player_id=0&app_id=58479&byline=0&title=0&portrait=0`
    : `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`;
  const watchUrl = isVimeo
    ? `https://vimeo.com/${vimeoId}`
    : `https://www.youtube.com/watch?v=${videoId}`;
  const thumbUrl = isVimeo
    ? undefined // Vimeo doesn't have a simple thumbnail URL pattern
    : `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
  const platformLabel = isVimeo ? 'Vimeo' : 'YouTube';

  if (embedFailed) {
    return (
      <section className="pb-8">
        <div className="container max-w-4xl mx-auto">
          <a href={watchUrl} target="_blank" rel="noopener noreferrer"
            className="group relative block w-full aspect-video bg-[#1A1A18] rounded-sm overflow-hidden">
            {thumbUrl && (
              <img src={thumbUrl} alt={title} className="absolute inset-0 w-full h-full object-cover opacity-70 group-hover:opacity-80 transition-opacity" />
            )}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
              <div className="w-16 h-16 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                <Play className="w-7 h-7 text-[#1A1A18] ml-1" fill="#1A1A18" />
              </div>
              <span className="flex items-center gap-2 text-white/90 text-sm font-medium">
                Watch on {platformLabel} <ExternalLink className="w-3.5 h-3.5" />
              </span>
            </div>
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="pb-8">
      <div className="container max-w-4xl mx-auto">
        <div className="relative w-full aspect-video bg-black rounded-sm overflow-hidden">
          <iframe
            src={embedSrc}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            className="absolute inset-0 w-full h-full"
            loading="lazy"
            onError={handleError}
            referrerPolicy="origin"
          />
        </div>
      </div>
    </section>
  );
}

export default function BlogArticle() {
  const { t, i18n } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const search = useSearch();
  // The server sends just this localized article and three light related cards.
  // Each locale/slug has its own cache entry, with no previous-language placeholder.
  const articleQuery = trpc.blog.siteArticle.useQuery(
    { locale: journalLocale(i18n.language), slug: slug ?? '' },
    { staleTime: 5 * 60 * 1000, retry: 1, enabled: !!slug },
  );
  const article = articleQuery.data?.article;
  const alignedEditorial = Boolean(article && hasEditorialGallery(article.slug));
  const rawArticle = article; // The service preserves source routing/publication fields.
  const redirect = articleQuery.data?.redirect;
  const relatedArticles = articleQuery.data?.relatedArticles ?? [];
  const reviewed = article ? reviewedArticleDate(article,i18n.language) : undefined;
  const contents = useMemo(() => article ? articleContents(article.content) : [], [article]);
  const editorialCta = reviewed ? article?.cta : undefined;
  const guideDestination = article ? GUIDE_DESTINATIONS[article.slug] : undefined;
  const destinationGuide = guideDestination ?? (article?.destinationTag === 'minho-coast' ? GUIDE_DESTINATIONS['complete-guide-north-portugal'] : undefined);
  const introHomesCta = guideDestination && (
    editorialCta?.action === 'homes'
      ? editorialCta
      : article?.slug === 'complete-guide-north-portugal'
        ? { href: guideDestination.homesHref, label: t('blogArticle.ctaExplore') }
        : undefined
  );
  useEffect(() => { if (redirect) window.location.replace(redirect + window.location.search); }, [redirect]);
  usePageMeta({
    title: article?.seoTitle || article?.title,
    description: article?.seoDescription || article?.excerpt,
    publishedLocales: article?.publishedLocales,
    image: article?.coverImage || article?.featuredImage,
    url: article ? `/blog/${article.slug}` : undefined,
    type: 'article',
    // Only a confirmed missing article is a 404; loading/network errors are not.
    noindex: articleQuery.isSuccess && !article && !redirect,
  });

  const articleSchema = useMemo(() => {
    if (!article) return null;
    const body = (article.content && stripPhotoLines(article.content)) || article.excerpt;
    return buildArticleSchema({
      title: article.title,
      slug: article.slug,
      description: article.excerpt,
      image: article.featuredImage || (article as any).coverImage,
      publishDate: article.publishDate,
      modifiedDate: reviewed || article.publishDate,
      authorName: article.author.name,
      authorType: article.author.type,
      language: i18n.language,
      articleBody: body,
      wordCount: body ? body.split(/\s+/).filter(Boolean).length : null,
      readTimeMinutes: article.readTime ?? null,
    });
  }, [article, i18n.language, reviewed]);

  // Language-independent destinationTag/slug match the query embedded by SSR.
  const { data: relatedHomesData } = trpc.properties.relatedHomes.useQuery(
    { destinationTag: (rawArticle as any)?.destinationTag ?? null, limit: 4, articleSlug: rawArticle?.slug },
    { enabled: Boolean(rawArticle) && !redirect && rawArticle?.commercialIntent !== 'corporate' },
  );
  const relatedHomes = relatedHomesData ?? [];

  if (redirect) return null;

  if (!articleQuery.data) return <JournalRequestState failed={articleQuery.isError} retry={() => { void articleQuery.refetch(); }} />;

  if (!article) {
    return (
      <div className="min-h-screen bg-[#FAFAF7]">
        <Header variant="solid" />
        <div className="pt-32 pb-20 text-center container">
          <h1 className="text-[#1A1A18] mb-4">{t('blogArticle.notFound')}</h1>
          <Link href={withEditorialTrip("/blog",search)} className="btn btn-ghost">{t('blogArticle.backToJournal')}</Link>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAF7]">
      {articleSchema && <StructuredData id={`article-${article.slug}`} data={[
        articleSchema,
        buildBreadcrumbSchema([
          { name: 'Home', item: '/' },
          { name: 'Journal', item: '/blog' },
          { name: article.title },
        ]),
      ]} />}
      <Header variant="solid" />

      {/* Article Header */}
      <section className="pt-28 md:pt-36 pb-8">
        <div className="container max-w-3xl mx-auto">
          <Link href={withEditorialTrip("/blog",search)} className="inline-flex items-center gap-2 text-[15px] text-pa-stone hover:text-[#1A1A18] transition-colors mb-8">
            <ArrowLeft className="w-4 h-4" /> {t('blogArticle.backToJournal')}
          </Link>
          <p className="eyebrow mb-4">{blogCategoryLabel(article.category, t)}</p>
          <h1 className="text-[#1A1A18] mb-6">{article.title}</h1>
          {reviewed && <p className="body-lg mb-6">{article.excerpt}</p>}
          {introHomesCta && (
            <Link href={withEditorialTrip(introHomesCta.href, search)}
              className="inline-flex min-h-11 items-center text-sm text-pa-gold-aa underline underline-offset-4 mb-6"
              onClick={() => pushDL({ event: 'editorial_guide', article_slug: article.slug, language: journalLocale(i18n.language), section: 'intro', action: 'homes', target_path: introHomesCta.href.split(/[?#]/)[0] })}>
              {introHomesCta.label}
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-4 text-sm text-pa-stone">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {reviewed ? t('planning.updated') + ' ' : ''}{new Date(reviewed || article.publishDate).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric',timeZone:'UTC' })}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {article.readTime} {t('blogArticle.minRead')}
            </span>
            <button
              onClick={() => navigator.clipboard.writeText(window.location.href)}
              className="flex items-center gap-1.5 hover:text-[#1A1A18] transition-colors"
              style={{ minHeight: 'auto', minWidth: 'auto' }}
            >
              <Share2 className="w-3.5 h-3.5" /> {t('blogArticle.share')}
            </button>
          </div>
        </div>
      </section>

      {/* Featured Image */}
      <section className="pb-12">
        <div className={alignedEditorial ? "container max-w-3xl mx-auto" : "container max-w-4xl mx-auto"}>
          <img
            src={cdnResize((article as any).coverImage || (article as any).featuredImage || '/images/destinations/minho-coast.webp', 1280)}
            srcSet={cdnSrcSet((article as any).coverImage || (article as any).featuredImage || '/images/destinations/minho-coast.webp', [640, 960, 1280])}
            sizes="(min-width: 896px) 896px, 100vw"
            alt={article.title}
            className={alignedEditorial ? "w-full h-auto object-contain" : "w-full aspect-[16/9] object-cover rounded-xl"}
            width={1200} height={alignedEditorial && article.slug === "easter-holidays-portugal-2027" ? 800 : 675} fetchPriority="high"
          />
          {article.imageCaption && <p className="text-xs text-pa-earth mt-3">{article.imageCaption}</p>}
        </div>
      </section>

      {/* Video Embed */}
      {((article as any).vimeoId || (article as any).videoId) && (
        <VideoEmbed vimeoId={(article as any).vimeoId} videoId={(article as any).videoId} title={article.title} />
      )}

      {/* Answer capsule — citable TL;DR for AI engines */}
      {article.excerpt && !reviewed && (
        <section className="pb-10">
          <div className="container max-w-3xl">
            <AnswerCapsule
              question={article.title}
              answer={article.excerpt}
              lastUpdated={article.publishDate}
              author={article.author?.name || 'Portugal Active'}
              hideQuestion
              emitSchema={article.commercialIntent !== 'corporate'}
              schemaId={`qa-blog-${article.slug}`}
            />
          </div>
        </section>
      )}

      {/* Article Content */}
      <section className="pb-16">
        <div className="container max-w-3xl mx-auto">
          {reviewed && !alignedEditorial && contents.length > 0 && <nav aria-label={t('planning.inThisGuide')} className="bg-pa-warm border-y border-pa-sand p-6 mb-10"><h2 className="text-base font-medium mb-3">{t('planning.inThisGuide')}</h2><ol className="grid sm:grid-cols-2 gap-x-7 gap-y-1">{contents.map(h=><li key={h.id}><a href={`#${h.id}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4" onClick={()=>pushDL({event:'editorial_guide',article_slug:article.slug,language:i18n.language.split('-')[0],section:h.id,action:'chapter'})}>{h.title}</a></li>)}</ol></nav>}
          <ArticleBody content={article.content} alignedEditorial={alignedEditorial} tablePropertyCtas={article.slug === 'portugal-villa-holidays-2027'} onLink={(action,targetPath)=>pushDL({event:'editorial_guide',article_slug:article.slug,language:i18n.language.split('-')[0],section:'body',action,...(targetPath ? {target_path:targetPath} : {})})} />
          {alignedEditorial && <EditorialGallery slug={article.slug} language={i18n.language} onHome={targetPath=>pushDL({event:'editorial_guide',article_slug:article.slug,language:journalLocale(i18n.language),section:'gallery',action:'homes',target_path:targetPath})} />}
        </div>
      </section>

      {/* Author */}
      <section className="border-t border-[#E8E4DC] py-12">
        <div className="container max-w-3xl mx-auto">
          <div className="flex items-center gap-4">
            {article.author.photo ? (
              <img src={article.author.photo} alt={blogAuthorName(article.author, t)} className="w-12 h-12 rounded-full object-cover" loading="lazy" width={48} height={48} />
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#F5F1EB] flex items-center justify-center">
                <span className="text-pa-gold-aa font-display text-lg">{blogAuthorName(article.author, t).charAt(0)}</span>
              </div>
            )}
            <div>
              <p className="text-[15px] font-medium text-[#1A1A18]">{blogAuthorName(article.author, t)}</p>
              <p className="text-xs text-pa-stone">{blogAuthorRole(article.author, t)}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Contextual CTA */}
      <section className="py-12 lg:py-16" style={{ backgroundColor: '#1A1A18' }}>
        <div className="container max-w-2xl mx-auto text-center">
          <p className="eyebrow mb-3" style={{ color: '#C4A87C' }}>{t('blogArticle.ctaSubtitle')}</p>
          <h3 className="headline-md mb-4" style={{ color: '#FAFAF7' }}>
            {editorialCta?.title ?? (article.commercialIntent === 'corporate' ? t('corporate.title') : t('blogArticle.ctaTitle'))}
          </h3>
          <p className="body-md mb-6" style={{ color: 'rgba(255,255,255,0.8)' }}>
            {editorialCta?.body ?? (article.commercialIntent === 'corporate' ? t('corporate.brief') : t('blogArticle.ctaBody'))}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href={withEditorialTrip(editorialCta?.href ?? (article.commercialIntent === 'corporate' ? '/contact?subject=events&intent=corporate' : destinationGuide?.homesHref ?? '/homes'), search)} onClick={()=>pushDL({event:'editorial_guide',article_slug:article.slug,language:i18n.language.split('-')[0],section:'cta',action:editorialCta?.action ?? 'homes'})} className="btn-white inline-flex items-center gap-2" style={{ textTransform: 'none' }}>
              {editorialCta?.label ?? (article.commercialIntent === 'corporate' ? t('destinationGrowth.corporateCta') : t('blogArticle.ctaExplore'))} <ArrowRight size={14} />
            </Link>
            <a href="https://wa.me/351927161771" target="_blank" rel="noopener noreferrer" className="btn-ghost-light inline-flex items-center gap-2" style={{ textTransform: 'none' }}>
              {t('blogArticle.ctaConcierge')}
            </a>
          </div>
          {article.commercialIntent !== 'corporate' && destinationGuide && <Link
            href={withEditorialTrip(`/destinations/${destinationGuide.slug}`, search)}
            onClick={() => pushDL({event:'destination_planning',destination:destinationGuide.slug,language:i18n.language.split('-')[0],section:'journal',action:'guide'})}
            className="inline-flex min-h-11 items-center gap-2 mt-5 text-sm text-white underline underline-offset-4">
            {t('destinationGrowth.guide')} · {destinationGuide.name ?? t('destinations.minho')}<ArrowRight size={14} />
          </Link>}
        </div>
      </section>

      {/* Related Homes — the article's link into the portfolio. Prefetched on
          the server (see buildPrefetch) so these anchors are in the served
          HTML rather than appearing only after hydration. */}
      {article.commercialIntent !== 'corporate' && relatedHomes.length > 0 && (
        <section className="section-padding bg-[#FAFAF7]">
          <div className="container">
            <h2 className="text-[#1A1A18] mb-2">{t('blogArticle.relatedHomes')}</h2>
            <p className="text-pa-stone-aa mb-8">{t('blogArticle.relatedHomesSub')}</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {relatedHomes.map((home, index) => (
                <Link key={home.slug} href={withEditorialTrip(`/homes/${home.slug}`,search)} className="group block"
                  onClick={() => {
                    pushDL({ event: 'editorial_guide', article_slug: article.slug, language: i18n.language.split('-')[0], section: 'related_homes', action: 'homes', target_path: `/homes/${home.slug}` });
                    pushEcommerce({ event: 'select_item', ecommerce: { item_list_id: `journal_${article.slug}`, item_list_name: article.title,
                      items: [{ item_id: `PROP-${home.catalogId}`, item_name: home.name, item_category: 'villa', item_category2: home.locality || home.destination || '', index }] } });
                  }}>
                  <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#F5F1EB] mb-3">
                    {home.image && (
                      <img
                        src={cdnResize(home.image, 640)}
                        srcSet={cdnSrcSet(home.image, [320, 480, 640])}
                        sizes="(min-width: 768px) 22vw, 45vw"
                        alt={getDisplayName(home)}
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                        loading="lazy"
                        width={640}
                        height={480}
                        decoding="async"
                      />
                    )}
                  </div>
                  <h3 className="text-base font-display text-[#1A1A18] group-hover:text-pa-gold-aa transition-colors line-clamp-2">
                    {getDisplayName(home)}
                  </h3>
                  {(home.locality || home.bedrooms || home.maxGuests) && (
                    /* A dot list: a line breaks between facts and none starts
                       or ends with the dot. */
                    <p className="pa-dots text-sm text-pa-stone-aa mt-1">
                      {[home.locality, home.bedrooms ? t('blogArticle.bedroomCount', { count: home.bedrooms }) : null,
                        home.maxGuests ? t('search.guestsCount', { count: home.maxGuests }) : null]
                        .filter((part): part is string => !!part)
                        .map((part) => <span key={part} className="whitespace-nowrap">{part}</span>)}
                    </p>
                  )}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Related Articles */}
      {relatedArticles.length > 0 && (
        <section className="section-padding bg-white">
          <div className="container">
            <h2 className="text-[#1A1A18] mb-8">{t('blogArticle.relatedStories')}</h2>
            <div className="grid md:grid-cols-3 gap-8">
              {relatedArticles.map(a => (
                <Link key={a.id} href={withEditorialTrip(`/blog/${a.slug}`,search)} className="group block">
                  <div className="aspect-[4/3] overflow-hidden rounded-xl bg-[#F5F1EB] mb-4">
                    <img
                      src={cdnResize((a as any).coverImage || (a as any).featuredImage || '/images/destinations/minho-coast.webp', 768)}
                      srcSet={cdnSrcSet((a as any).coverImage || (a as any).featuredImage || '/images/destinations/minho-coast.webp', [400, 640, 768])}
                      sizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 90vw"
                      alt={a.title}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      loading="lazy"
                      width={800}
                      height={600}
                      decoding="async"
                    />
                  </div>
                  <p className="eyebrow mb-2">{blogCategoryLabel(a.category, t)}</p>
                  <h3 className="text-lg font-display text-[#1A1A18] group-hover:text-pa-gold-aa transition-colors line-clamp-2">
                    {a.title}
                  </h3>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <Footer />
    </div>
  );
}

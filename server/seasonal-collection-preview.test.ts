import React from 'react';
import { describe, expect, it } from 'vitest';
import { render } from '../client/src/entry-server';
import { SEASONAL_COLLECTIONS } from '../shared/seasonalCollections';
import { STATIC_SITEMAP_PAGES } from './lib/sitemap-static';
import properties from '../client/src/data/properties.json';
import partnerHomes from '../client/src/data/tripwix-properties.json';
(globalThis as any).React = React;

describe('seasonal previews', () => {
  it.each(Object.values(SEASONAL_COLLECTIONS))('renders $title with real catalogue links, not fake availability', async copy => {
    const catalogue = [...properties, ...partnerHomes];
    const {appHtml} = await render('/en/collections/'+copy.slug, {prefetch: {catalogForSite: catalogue}});
    expect(appHtml).toContain(copy.headline);
    expect(appHtml).toContain(copy.cta);
    expect(appHtml).toContain('id="seasonal-search"');
    expect(appHtml).toContain('/press/forbes.webp');
    expect(appHtml).toContain('/videos/private-chef-poster.webp');
    expect(appHtml).toContain('/en/homes/'+copy.featured[0]);
    expect(appHtml).not.toContain('Book now at a discount');
    expect(STATIC_SITEMAP_PAGES.some(p => p.loc === '/collections/'+copy.slug)).toBe(false);
  });
});

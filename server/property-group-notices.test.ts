import React from 'react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render } from '../client/src/entry-server';
import {
  PROPERTY_GROUPS,
  getGroupOfChildUnit,
  getGroupOfListing,
  isChildUnit,
} from '../client/src/config/propertyGroups';
import { getPropertiesForSite } from './services/properties-store';

(globalThis as any).React = React;

const LOCALES = ['en', 'pt', 'es', 'fr', 'de', 'it', 'nl', 'fi', 'sv'];
const locale = (l: string) => JSON.parse(readFileSync(`client/src/i18n/locales/${l}.json`, 'utf8'));

const PARADA = PROPERTY_GROUPS.find((g) => g.name === 'Quinta de Parada do Vez')!;
const MANOR = '696533d64b583900135d00cc'; // The Luxury Manor (7br)
const VILLA = '696533d8753fb0001424b10d'; // Nature Villa (2br)

describe('multi-unit groups: config', () => {
  it.each(PROPERTY_GROUPS)('$name: the parent leads the units and parentSlug is its page', async (group) => {
    expect(group.unitGuestyIds[0]).toBe(group.parentGuestyId);
    const parent = (await getPropertiesForSite()).find((p) => p.guestyId === group.parentGuestyId)!;
    expect(parent.slug).toBe(group.parentSlug);
  });

  it('Quinta de Parada do Vez lists the whole estate, the manor and the villa', () => {
    expect(PARADA.unitGuestyIds).toEqual([PARADA.parentGuestyId, MANOR, VILLA]);
    expect(isChildUnit(MANOR)).toBe(true);
    expect(getGroupOfChildUnit(MANOR)).toBe(PARADA);
    expect(getGroupOfChildUnit(VILLA)).toBe(PARADA);
    // The parent is the whole property, not a unit of it.
    expect(getGroupOfChildUnit(PARADA.parentGuestyId)).toBeNull();
    expect(getGroupOfListing(PARADA.parentGuestyId)).toBe(PARADA);
    expect(getGroupOfListing('not-a-listing')).toBeNull();
  });

  it('scripts/meta-catalog.mjs still reads every group with its regex', () => {
    const src = readFileSync('client/src/config/propertyGroups.ts', 'utf8');
    const blocks = [...src.matchAll(/name:\s*'([^']+)',\s*parentGuestyId:\s*'([a-f0-9]+)'[^[]*unitGuestyIds:\s*\[([^\]]*)\]/g)];
    expect(blocks.map((b) => b[1])).toEqual(PROPERTY_GROUPS.map((g) => g.name));
    for (const [, name, , unitsBlock] of blocks) {
      const ids = [...unitsBlock.matchAll(/'([a-f0-9]+)'/g)].map((m) => m[1]);
      expect(ids).toEqual(PROPERTY_GROUPS.find((g) => g.name === name)!.unitGuestyIds);
    }
  });
});

describe('multi-unit groups: notice copy in every language', () => {
  it.each(LOCALES)('%s has the four strings with their placeholders', (l) => {
    const p = locale(l).property;
    expect(p.unitOnly).toContain('{{name}}');
    expect(p.unitOnly).toContain('{{facts}}');
    expect(p.unitOnlyShort).toContain('{{facts}}');
    expect(p.unitOnlyShort).toContain('{{group}}');
    expect(p.viewWholeProperty.length).toBeGreaterThan(5);
    expect(p.noticeThirdPartyEvents.length).toBeGreaterThan(40);
  });
});

describe('multi-unit groups: notices in the server HTML of a home', () => {
  const page = async (guestyId: string, lang: string) => {
    const property = (await getPropertiesForSite()).find((p) => p.guestyId === guestyId)!;
    const { appHtml } = await render(`/${lang}/homes/${property.slug}`, {
      prefetch: { propertyBySlug: { slug: property.slug, data: property } },
    });
    return { property, appHtml };
  };
  const text = (html: string) => html.replace(/<!--.*?-->/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');

  it.each(['en', 'pt'])('%s: the manor says it is one house of the estate and links to the whole', async (lang) => {
    const { appHtml } = await page(MANOR, lang);
    const p = locale(lang).property;
    const html = text(appHtml);
    expect(html).toContain('data-testid="property-group-notices"');
    expect(html).toContain(`${PARADA.name}.`);
    // The sentence up to the house name, then its own counts.
    expect(html).toContain(p.unitOnly.split('{{name}}')[0]);
    expect(html).toMatch(lang === 'pt' ? /7 Quartos · 19 Hóspedes/ : /7 Bedrooms · 19 Guests/);
    expect(html).toContain(`href="/${lang}/homes/${PARADA.parentSlug}"`);
    expect(html).toContain(p.viewWholeProperty);
    expect(html).toContain(p.noticeThirdPartyEvents);
  });

  it('the whole estate carries the events notice, not the "this unit only" line', async () => {
    const { appHtml } = await page(PARADA.parentGuestyId, 'pt');
    const p = locale('pt').property;
    const html = text(appHtml);
    expect(html).toContain(p.noticeThirdPartyEvents);
    expect(html).not.toContain(p.viewWholeProperty);
  });

  it('a unit of a group without standing notices gets only the "this unit only" line', async () => {
    const fountain = PROPERTY_GROUPS.find((g) => g.name === 'Fountain Retreat')!;
    const { appHtml } = await page(fountain.unitGuestyIds[1], 'en');
    const p = locale('en').property;
    const html = text(appHtml);
    expect(html).toContain(`${fountain.name}.`);
    expect(html).toContain(`href="/en/homes/${fountain.parentSlug}"`);
    expect(html).not.toContain(p.noticeThirdPartyEvents);
  });

  it('a home outside every group shows no notice', async () => {
    const grouped = new Set(PROPERTY_GROUPS.flatMap((g) => g.unitGuestyIds));
    const loose = (await getPropertiesForSite()).find((p) => p.guestyId && p.isActive !== false && !grouped.has(p.guestyId))!;
    const { appHtml } = await page(loose.guestyId!, 'en');
    expect(appHtml).not.toContain('data-testid="property-group-notices"');
  });
});

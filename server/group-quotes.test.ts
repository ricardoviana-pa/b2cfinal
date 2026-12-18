import { describe, expect, it } from 'vitest';
import { PROPERTY_GROUPS } from '@/config/propertyGroups';
import { groupSearchQuotes } from '@/lib/groupQuotes';
import { getPropertiesForSite } from './services/properties-store';

type Quote = { total: number; available?: boolean; source?: string };
const live = (total: number): Quote => ({ total, available: true, source: 'live' });
const taken: Quote = { total: 0, available: false, source: 'live' };

const TEIMOSA = PROPERTY_GROUPS.find((g) => g.name === 'Quinta da Teimosa')!;

async function teimosa() {
  const homes = await getPropertiesForSite();
  const bySlug = (id: string) => homes.find((p) => p.guestyId === id)!.slug as string;
  const [whole, mountain, puddle, vineyard] = TEIMOSA.unitGuestyIds.map(bySlug);
  return { homes, whole, mountain, puddle, vineyard };
}

describe('multi-unit groups: the three added in Dec 2026', () => {
  it.each([
    ['Beach Farm', 2],
    ['Nature Hill Duo', 3],
    ['Quinta da Teimosa', 4],
  ])('%s lists the whole property and its units (%i options)', async (name, options) => {
    const group = PROPERTY_GROUPS.find((g) => g.name === name)!;
    expect(group.unitGuestyIds).toHaveLength(options);
    const homes = await getPropertiesForSite();
    const listed = group.unitGuestyIds.map((id) => homes.find((p) => p.guestyId === id));
    expect(listed.every(Boolean), 'every option has a public page').toBe(true);
    const [whole, ...units] = listed;
    // The whole property is the largest option; no unit is the whole.
    for (const u of units) expect(u.bedrooms).toBeLessThanOrEqual(whole.bedrooms);
    for (const u of units) expect(u.maxGuests).toBeLessThan(whole.maxGuests);
  });
});

describe('multi-unit groups: dated search', () => {
  it('a taken whole property stands on its cheapest free unit', async () => {
    const { homes, whole, mountain, puddle, vineyard } = await teimosa();
    const quotes = { [whole]: taken, [mountain]: taken, [puddle]: live(480), [vineyard]: live(420) };
    const out = groupSearchQuotes(quotes, homes, 2);
    expect(out.quotes[whole]).toEqual(live(420));
    expect(out.freeOptions[whole]).toBe(2);
    // The units keep their own answers; the input is not mutated.
    expect(out.quotes[mountain]).toBe(taken);
    expect(quotes[whole]).toBe(taken);
  });

  it('a free whole property keeps its own quote and counts every free option', async () => {
    const { homes, whole, mountain, puddle, vineyard } = await teimosa();
    const quotes = { [whole]: live(1500), [mountain]: live(420), [puddle]: live(420), [vineyard]: live(420) };
    const out = groupSearchQuotes(quotes, homes, 2);
    expect(out.quotes).toBe(quotes);
    expect(out.freeOptions[whole]).toBe(4);
  });

  it('units too small for the party do not make the group available', async () => {
    const { homes, whole, mountain, puddle, vineyard } = await teimosa();
    const quotes = { [whole]: taken, [mountain]: live(420), [puddle]: live(420), [vineyard]: live(420) };
    const out = groupSearchQuotes(quotes, homes, 10); // each apartment sleeps 4
    expect(out.quotes[whole]).toBe(taken);
    expect(out.freeOptions[whole]).toBe(0);
  });

  it('with every option taken the group stays unavailable', async () => {
    const { homes, whole, mountain, puddle, vineyard } = await teimosa();
    const quotes = { [whole]: taken, [mountain]: taken, [puddle]: taken, [vineyard]: taken };
    const out = groupSearchQuotes(quotes, homes, 2);
    expect(out.quotes[whole]).toBe(taken);
    expect(out.freeOptions[whole]).toBe(0);
  });

  it('base-rate estimates are not availability: nothing is swapped', async () => {
    const { homes, whole, mountain } = await teimosa();
    const base = { total: 400, available: true, source: 'base' };
    const quotes = { [whole]: taken, [mountain]: base };
    const out = groupSearchQuotes(quotes, homes, 2);
    expect(out.quotes[whole]).toBe(taken);
    expect(out.freeOptions[whole]).toBe(0);
  });

  it('no quotes yet: nothing to say', async () => {
    const { homes } = await teimosa();
    const quotes = {};
    const out = groupSearchQuotes(quotes, homes, 2);
    expect(out.quotes).toBe(quotes);
    expect(out.freeOptions).toEqual({});
  });

  it('a home outside any group is left alone', async () => {
    const { homes } = await teimosa();
    const grouped = new Set(PROPERTY_GROUPS.flatMap((g) => g.unitGuestyIds));
    const single = homes.find((p) => p.guestyId && !grouped.has(p.guestyId))!;
    const quotes = { [single.slug]: taken };
    const out = groupSearchQuotes(quotes, homes, 2);
    expect(out.quotes).toBe(quotes);
    expect(out.freeOptions).toEqual({});
  });
});

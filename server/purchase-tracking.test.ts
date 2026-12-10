import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* Purchase com o valor da estadia, extras à parte e ids do catálogo Meta
   (docs/tracking-map.md). Ambiente de browser mínimo, como em
   measurement-consent.test.ts. */
function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
    removeItem: vi.fn((key: string) => values.delete(key)),
  };
}

function setup(hostname = 'www.portugalactive.com', saved: Record<string, string> = { 'pa-cookies-consent': 'all-v2' }) {
  const win = {
    localStorage: storage(saved),
    sessionStorage: storage(),
    location: { hostname, reload: vi.fn() },
    setTimeout,
    addEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
    dataLayer: [] as any[],
  };
  const doc = {
    readyState: 'loading',
    createElement: vi.fn(() => ({ dataset: {} })),
    head: { appendChild: vi.fn() },
    cookie: '',
  };
  vi.stubGlobal('window', win); vi.stubGlobal('document', doc);
  return { win };
}

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); });

const extras = [
  { item_id: 'chef-dinner', item_category: 'extra', price: 120, quantity: 2 },
  { item_id: 'FLEX', item_category: 'protection', price: 89, quantity: 1 },
];

describe('purchase value = stay only', () => {
  it('uses the stay total when the page knows it, otherwise total paid minus services', async () => {
    setup();
    const { stayValue, sumItems } = await import('../client/src/lib/datalayer');
    expect(sumItems(extras)).toBe(329);
    expect(stayValue(184_050, 216_950, extras)).toBe(1840.5);
    expect(stayValue(null, 216_950, extras)).toBe(1840.5);
    expect(stayValue(undefined, 50_000, [])).toBe(500);
    // Nunca um valor inventado: sem total ou com total ≤ serviços → undefined
    expect(stayValue(null, null, extras)).toBeUndefined();
    expect(stayValue(null, 20_000, extras)).toBeUndefined();
  });

  it('pushes the purchase with the stay and the services in a separate purchase_extras, once', async () => {
    const { win } = setup();
    await import('../client/src/lib/measurementConsent');
    const dl = await import('../client/src/lib/datalayer');
    const purchase = { event: 'purchase', ecommerce: { transaction_id: 'GY-A', value: 1840.5, currency: 'EUR', items: [{ item_id: 'PROP-abc' }] } };
    dl.pushPurchaseOnce('GY-A', purchase, null, extras);
    dl.pushPurchaseOnce('GY-A', purchase, null, extras);
    const purchases = win.dataLayer.filter(e => e.event === 'purchase');
    const extraEvents = win.dataLayer.filter(e => e.event === 'purchase_extras');
    expect(purchases).toHaveLength(1);
    expect(purchases[0].ecommerce.value).toBe(1840.5);
    expect(purchases[0].ecommerce.items).toHaveLength(1);
    expect(extraEvents).toHaveLength(1);
    expect(extraEvents[0].ecommerce).toMatchObject({ transaction_id: 'GY-A', currency: 'EUR', value: 329 });
    expect(extraEvents[0].ecommerce.items).toHaveLength(2);
  });

  it('keeps the cookieless purchase without services when there is no consent', async () => {
    // Opt-out (10 dez 2026): sem consentimento = "Apenas essenciais".
    const { win } = setup('www.portugalactive.com', { 'pa-cookies-consent': 'essential' });
    await import('../client/src/lib/measurementConsent');
    const dl = await import('../client/src/lib/datalayer');
    dl.pushPurchaseOnce('GY-B', { event: 'purchase', ecommerce: { transaction_id: 'GY-B', value: 900 } }, null, extras);
    expect(win.dataLayer.filter(e => e.event === 'purchase')).toHaveLength(1);
    expect(win.dataLayer.some(e => e.event === 'purchase_extras')).toBe(false);
  });
});

describe('ids do catálogo Meta', () => {
  it('strips the internal guesty- prefix so content_ids match the catalog id', async () => {
    setup();
    const { propertyCatalogId, buildPropertyItem } = await import('../client/src/lib/datalayer');
    expect(propertyCatalogId({ id: 'guesty-69653365bf04fe0013743511' })).toBe('69653365bf04fe0013743511');
    expect(propertyCatalogId({ id: 'guesty-x', guestyId: '6965' })).toBe('6965');
    expect(buildPropertyItem({ id: 'guesty-6965', name: 'Casa' }).item_id).toBe('PROP-6965');
  });
});

describe('inspeção do dataLayer fora do live', () => {
  it('stays off by default outside the live site', async () => {
    const { win } = setup('dev.portugalactive.com', {});
    const consent = await import('../client/src/lib/measurementConsent');
    const dl = await import('../client/src/lib/datalayer');
    expect(consent.hasMeasurementConsent()).toBe(false);
    dl.pushEcommerce({ event: 'view_item' });
    expect(win.dataLayer.some(e => e.event === 'view_item')).toBe(false);
  });

  it('fills the dataLayer on DEV with the debug flag, without loading GTM', async () => {
    const { win } = setup('dev.portugalactive.com', { 'pa-dl-debug': '1' });
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const consent = await import('../client/src/lib/measurementConsent');
    const dl = await import('../client/src/lib/datalayer');
    expect(consent.hasMeasurementConsent()).toBe(true);
    dl.pushEcommerce({ event: 'view_item', property_id: '6965' });
    expect(win.dataLayer.some(e => e.event === 'view_item')).toBe(true);
    expect((document as any).head.appendChild).not.toHaveBeenCalled();
    info.mockRestore();
  });

  it('ignores the debug flag on the live site', async () => {
    setup('www.portugalactive.com', { 'pa-dl-debug': '1', 'pa-cookies-consent': 'essential' });
    const consent = await import('../client/src/lib/measurementConsent');
    expect(consent.dataLayerDebugEnabled()).toBe(false);
    expect(consent.hasMeasurementConsent()).toBe(false);
  });
});

describe('política de privacidade: envio à Meta pelo servidor', () => {
  it('PT explains the consent-gated server send', async () => {
    const pt = (await import('../client/src/i18n/locales/pt.json')).default as any;
    const body: string = pt.privacy.s3AdsBody;
    // Opt-out (10 dez 2026): o parágrafo nomeia só o botão da recusa.
    for (const fact of ['Meta', 'servidor', 'hash', '31 dias', 'Apenas essenciais']) expect(body).toContain(fact);
  });

  // Auditoria 29 out 2026 (i18n-copy-05): EN and the other 7 languages got the
  // same paragraph; it names the banner's buttons in each language.
  it.each(['en', 'fr', 'es', 'it', 'de', 'nl', 'sv', 'fi'])('%s explains it too, with the same facts', async (lng) => {
    const { readFileSync } = await import('node:fs');
    const loc = JSON.parse(readFileSync(`client/src/i18n/locales/${lng}.json`, 'utf8'));
    const body: string = loc.privacy.s3AdsBody;
    expect(typeof body).toBe('string');
    const lower = body.toLowerCase();
    for (const fact of ['meta', 'hash', '31', 'ip']) expect(lower, fact).toContain(fact);
    expect(lower).toContain(String(loc.cookieBanner.essentialOnly).toLowerCase());
  });

  // Revisão do PR #174 (privacy-s3-send-nothing-to-meta-contradiction): o
  // parágrafo anterior (s3Body) diz que o email em hash de quem já ficou
  // connosco ou nos deu o email pode seguir para as listas de anúncios da Meta,
  // com saída a pedido, seja qual for a escolha no aviso de cookies. Por isso a
  // frase de recusa da Meta no s3AdsBody só promete que os dados da reserva descritos nesse
  // parágrafo ficam de fora; "não enviamos nada à Meta" contradiz o s3Body.
  const BOOKING_WORD: Record<string, string> = {
    en: 'booking', pt: 'reserva', fr: 'réservation', es: 'reserva', it: 'prenotazione',
    de: 'buchung', nl: 'boeking', sv: 'boknings', fi: 'varaus',
  };
  const NOTHING_TO_META: Record<string, RegExp> = {
    en: /\bnothing to meta\b/, pt: /\bnada à meta\b/, fr: /\brien à meta\b/, es: /\bnada a meta\b/,
    it: /\bnulla a meta\b/, de: /\bnichts an meta\b/, nl: /\bniets naar meta\b/,
    sv: /\bingenting till meta\b/, fi: /\bmetalle mitään\.$/,
  };
  it.each(Object.keys(BOOKING_WORD))('%s: without consent it rules out the booking data, not everything sent to Meta', async (lng) => {
    const { readFileSync } = await import('node:fs');
    const loc = JSON.parse(readFileSync(`client/src/i18n/locales/${lng}.json`, 'utf8'));
    // Premissa: o s3Body continua a nomear a Meta (listas de anúncios).
    expect(String(loc.privacy.s3Body).toLowerCase()).toContain('meta');
    const sentences = String(loc.privacy.s3AdsBody).trim().split(/(?<=\.)\s+/);
    const openai = sentences.findIndex(sentence => sentence.includes('OpenAI Ads'));
    expect(openai).toBeGreaterThan(0);
    const last = sentences[openai - 1].toLowerCase();
    expect(last).toContain(String(loc.cookieBanner.essentialOnly).toLowerCase());
    expect(last).toContain('meta');
    expect(last, 'a frase final fala dos dados da reserva').toContain(BOOKING_WORD[lng]);
    expect(last).not.toMatch(NOTHING_TO_META[lng]);
  });
});

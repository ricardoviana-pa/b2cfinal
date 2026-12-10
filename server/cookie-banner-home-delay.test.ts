/**
 * Banner de cookies (10 dez 2026, pedido do Ricardo): abre sozinho só na
 * página principal, COOKIE_BANNER_DELAY_MS depois de entrar; "Gerir cookies"
 * abre-o logo em qualquer página. O cartão de língua no telemóvel só espera
 * pela escolha na página principal, onde o banner vai aparecer.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SM_MIN_WIDTH, isHomePath, languageCardWaits } from '@/lib/languageSuggestion';

const phone = { viewportWidth: SM_MIN_WIDTH - 1, homeHeroOnScreen: false, cookieBannerOpen: false };

describe('banner de cookies: só na página principal, com atraso', () => {
  it('reconhece a página principal em todas as línguas', () => {
    for (const p of ['/', '/en', '/pt/', '/es']) expect(isHomePath(p), p).toBe(true);
    for (const p of ['/en/homes', '/pt/homes/nature-hill-duo', '/en/legal/cookies']) expect(isHomePath(p), p).toBe(false);
  });

  it('no telemóvel, o cartão de língua só espera pela escolha na página principal', () => {
    expect(languageCardWaits({ ...phone, cookieChoice: null, onHomePage: true })).toBe(true);
    expect(languageCardWaits({ ...phone, cookieChoice: null, onHomePage: false })).toBe(false);
    expect(languageCardWaits({ ...phone, cookieChoice: null, onHomePage: false, cookieBannerOpen: true })).toBe(true);
  });

  it('o banner abre 3,5 s depois, só na página principal, e "Gerir cookies" continua a abri-lo', () => {
    const src = fs.readFileSync('client/src/components/layout/CookieBanner.tsx', 'utf8');
    expect(src).toContain('export const COOKIE_BANNER_DELAY_MS = 3500;');
    expect(src).toContain('isHomePath(location)');
    expect(src).toContain('COOKIE_PREFERENCES_EVENT, open');
  });
});

describe('banner de cookies: fechar no X (10 dez 2026)', () => {
  const src = fs.readFileSync('client/src/components/layout/CookieBanner.tsx', 'utf8');
  it('o X fecha sem escolher e o banner não volta a abrir sozinho nesta visita', () => {
    expect(fs.readFileSync('client/src/lib/fixedBottom.ts', 'utf8')).toContain("export const COOKIE_BANNER_DISMISSED_KEY = 'pa-cookie-banner-closed';");
    expect(src).toContain("window.sessionStorage.setItem(COOKIE_BANNER_DISMISSED_KEY, '1')");
    expect(src).toMatch(/onClick=\{handleClose\}\s+aria-label=\{t\('common\.close'\)\}/);
    // fechar não grava escolha nenhuma
    const close = src.slice(src.indexOf('const handleClose'), src.indexOf('const handleCustomize'));
    expect(close).not.toContain('saveCookie');
    expect(src.match(/getCookieChoice\(\) \|\| cookieBannerDismissed\(\)/g)).toHaveLength(2);
  });
  it('no telemóvel, com o banner fechado no X, o cartão de língua deixa de esperar', () => {
    expect(languageCardWaits({ ...phone, cookieChoice: null, onHomePage: true, cookieBannerClosed: true })).toBe(false);
    expect(languageCardWaits({ ...phone, cookieChoice: null, onHomePage: true, cookieBannerClosed: false })).toBe(true);
  });
});

describe('banner de cookies: ordem dos botões em "Personalizar" (10 dez 2026)', () => {
  it('"Guardar" fica onde estava "Personalizar" (à esquerda) e "Apenas essenciais" à direita', () => {
    const src = fs.readFileSync('client/src/components/layout/CookieBanner.tsx', 'utf8');
    const custom = src.slice(src.indexOf('{customizing ? ('), src.indexOf(') : ('));
    expect(custom.indexOf('onClick={handleSave}')).toBeGreaterThan(-1);
    expect(custom.indexOf('onClick={handleSave}')).toBeLessThan(custom.indexOf('onClick={handleEssentialOnly}'));
    const first = src.slice(src.indexOf(') : ('));
    expect(first.indexOf('onClick={handleCustomize}')).toBeLessThan(first.indexOf('onClick={handleAcceptAll}'));
  });
});

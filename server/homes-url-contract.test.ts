/**
 * Exercise the real HTTP catalogue routing, rather than only the redirect
 * table. No production service or catalogue credentials: use the real HTML
 * shell and its server-side SEO fallback.
 */
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { legacyRedirects } from './lib/redirects';
import { serveStatic } from './_core/vite';

const LANGS = ['en', 'pt', 'es', 'fr', 'de', 'it', 'nl', 'fi', 'sv'];
const ORIGIN = 'https://www.portugalactive.com';
const query = '?destination=algarve&checkin=2027-07-10&checkout=2027-07-17&guests=4&utm_source=campaign';
let dir: string;
let local: string;
let server: import('node:http').Server;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-homes-url-'));
  const pub = path.join(dir, 'public');
  fs.mkdirSync(pub);
  fs.copyFileSync(path.join(process.cwd(), 'client/index.html'), path.join(pub, 'index.html'));
  const app = express();
  app.use(legacyRedirects);
  serveStatic(app, { distPath: pub });
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const get = (route: string, method = 'GET') => fetch(local + route, {
  method, redirect: 'manual', headers: { Host: 'www.portugalactive.com' },
});

describe('homes: established public URLs and one-hop 301 redirects', () => {
  it.each(LANGS)('%s direct 200, self canonical and all alternate-language URLs', async lang => {
    const route = `/${lang}/homes`;
    const res = await get(route);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.has('location')).toBe(false);
    expect(html).toContain(`<html lang="${lang}"`);
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}${route}"`);
    expect(html).not.toContain('name="robots" content="noindex');
    for (const alternate of LANGS) {
      expect(html).toContain(`hreflang="${alternate}" href="${ORIGIN}/${alternate}/homes"`);
    }
    expect(html).toContain(`hreflang="x-default" href="${ORIGIN}/en/homes"`);
    expect(html.match(/<link\s+rel="alternate"\s+hreflang=/g)).toHaveLength(19);
    // Duplicate-slash and case variants, plus established legacy aliases,
    // go straight to the final, corresponding-language catalogue.
    for (const alias of [route + '/', `/${lang.toUpperCase()}/HOMES/`, `/${lang}/villas`]) {
      const redirect = await get(alias + query);
      expect(redirect.status).toBe(301);
      expect(redirect.headers.get('location')).toBe(route + query);
      const final = await get(redirect.headers.get('location')!);
      expect(final.status).toBe(200);
      expect(final.headers.has('location')).toBe(false);
      expect(await final.text()).toContain(`<link rel="canonical" href="${ORIGIN}${route}"`);
    }
    const head = await get(route + '/', 'HEAD');
    expect(head.status).toBe(301);
    expect(head.headers.get('location')).toBe(route);
  });
  it('keeps the homepages themselves on their established URLs', async () => {
    for (const lang of LANGS) {
      const res = await get(`/${lang}`);
      expect(res.status).toBe(200);
      expect(res.headers.has('location')).toBe(false);
      expect(await res.text()).toContain(`<link rel="canonical" href="${ORIGIN}/${lang}"`);
    }
  });
});

/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * You may use, modify, and distribute this software under the terms
 * of the OLPL license.
 *
 * Interfaces displaying Digital Product Passports generated using
 * this software must display:
 *
 *     Powered by Open-Label.eu
 *
 * See LICENSE and NOTICE files for details.
 */

import { describe, expect, it, vi } from 'vitest';

// Same stub the build uses: the landing page must render without any backend call.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

import en from '@/i18n/locales/en.json';
import i18n from '@/i18n/config';
import { renderLandingHtml } from './landing';

/** Visible text of the rendered markup, the way a client without JavaScript reads it. */
async function renderedDocument() {
  const container = document.createElement('div');
  container.innerHTML = await renderLandingHtml();
  return container;
}

describe('build-time landing page (readable without JavaScript)', () => {
  it('contains the English headline, subtitle and section titles from en.json', async () => {
    const page = await renderedDocument();
    const headings = Array.from(page.querySelectorAll('h1, h2')).map((h) => h.textContent);
    expect(headings).toContain(en.landing.hero.title);
    expect(headings).toContain(en.landing.features.title);
    expect(headings).toContain(en.landing.categories.title);
    expect(page.textContent).toContain(en.landing.hero.subtitle);
  });

  it('lists every feature with its description', async () => {
    const text = (await renderedDocument()).textContent ?? '';
    for (const key of ['espr', 'openSource', 'machineReadable', 'qr'] as const) {
      expect(text).toContain(en.landing.features[key].title);
      expect(text).toContain(en.landing.features[key].description);
    }
  });

  it('lists the supported product categories with their descriptions', async () => {
    const text = (await renderedDocument()).textContent ?? '';
    for (const key of ['wine', 'toys', 'textiles', 'detergents', 'other'] as const) {
      expect(text).toContain(en.categories[key]);
      expect(text).toContain(en.categoryDescriptions[key]);
    }
  });

  it('keeps the main call-to-action links as plain links a crawler can follow', async () => {
    const page = await renderedDocument();
    const link = (label: string) =>
      Array.from(page.querySelectorAll('a')).find((a) => a.textContent?.includes(label))?.getAttribute('href');
    expect(link(en.landing.hero.cta)).toBe('/auth');
    expect(link(en.landing.hero.demo)).toBe('/demo');
    expect(link(en.landing.categories.cta)).toBe('/auth');
    expect(link(en.landing.cta.button)).toBe('/auth');
    expect(link(en.nav.signIn)).toBe('/auth');
    expect(link(en.landing.footer.legal)).toBe('/legal');
  });

  it('renders English even when the visitor language of the app is not English', async () => {
    const previous = i18n.language;
    await i18n.changeLanguage('fr');
    try {
      const text = (await renderedDocument()).textContent ?? '';
      expect(text).toContain(en.landing.hero.title);
      expect(i18n.language).toBe('fr');
    } finally {
      await i18n.changeLanguage(previous);
    }
  });
});

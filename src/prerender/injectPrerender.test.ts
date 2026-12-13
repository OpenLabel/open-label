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

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  assetMarker,
  CLEAR_ROOT_SCRIPT,
  EMPTY_ROOT,
  injectPrerenderedRoot,
  resolveAssetMarkers,
} from './injectPrerender';

const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

describe('injectPrerenderedRoot', () => {
  it('fits the real index.html, which has exactly one empty root', () => {
    expect(indexHtml.split(EMPTY_ROOT)).toHaveLength(2);
  });

  it('puts the markup inside #root and leaves the head untouched', () => {
    const out = injectPrerenderedRoot(indexHtml, '<h1>Hello</h1>');
    expect(out).toContain(`<div id="root"><h1>Hello</h1></div>${CLEAR_ROOT_SCRIPT}`);
    const head = (html: string) => html.slice(0, html.indexOf('</head>'));
    expect(head(out)).toBe(head(indexHtml));
    expect(out.replace(`<div id="root"><h1>Hello</h1></div>${CLEAR_ROOT_SCRIPT}`, EMPTY_ROOT)).toBe(indexHtml);
  });

  it('empties the root for browsers that run JavaScript, so nothing visible changes', () => {
    document.body.innerHTML = '<div id="root"><h1>Static copy</h1></div>';
    const code = CLEAR_ROOT_SCRIPT.replace(/^<script>|<\/script>$/g, '');
    new Function(code)();
    expect(document.getElementById('root')?.childNodes).toHaveLength(0);
  });

  it('refuses a document without an empty root, a second root, or empty markup', () => {
    expect(() => injectPrerenderedRoot('<body></body>', '<p>x</p>')).toThrow();
    expect(() => injectPrerenderedRoot(EMPTY_ROOT + EMPTY_ROOT, '<p>x</p>')).toThrow();
    expect(() => injectPrerenderedRoot(EMPTY_ROOT, '  ')).toThrow();
  });
});

describe('resolveAssetMarkers', () => {
  it('replaces each marker with the URL for that source file', () => {
    const markup = `<img src="${assetMarker('/a/logo.svg')}"><i style="background:url(${assetMarker('/a/bg.jpg')})">`;
    const out = resolveAssetMarkers(markup, (file) => `/assets${file.slice(2)}`);
    expect(out).toBe('<img src="/assets/logo.svg"><i style="background:url(/assets/bg.jpg)">');
  });
});

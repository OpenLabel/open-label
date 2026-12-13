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

// Pure helpers for placing build-time rendered markup into the built index.html.
// Kept free of Node and browser APIs so vite.config.ts and the tests share them.

export const EMPTY_ROOT = '<div id="root"></div>';

/**
 * Browsers that run JavaScript empty the root at once, before anything is
 * painted, so visitors see exactly what they saw before: the app mounting
 * into an empty root in their own language, on whatever address they opened.
 * index.html is also the fallback document for every other address, which is
 * why the static copy must never stay visible to a browser.
 */
export const CLEAR_ROOT_SCRIPT = '<script>document.getElementById("root").textContent=""</script>';

/** Marker a build-time asset import renders as, replaced by the real URL afterwards. */
export const ASSET_MARKER = /__PRERENDER_ASSET__(.+?)__END_PRERENDER_ASSET__/g;
export const assetMarker = (file: string) => `__PRERENDER_ASSET__${file}__END_PRERENDER_ASSET__`;

/** Puts the rendered markup inside #root. Throws unless there is exactly one empty root. */
export function injectPrerenderedRoot(html: string, markup: string): string {
  const parts = html.split(EMPTY_ROOT);
  if (parts.length !== 2) {
    throw new Error(`expected exactly one ${EMPTY_ROOT} in index.html, found ${parts.length - 1}`);
  }
  if (!markup.trim()) throw new Error('the prerendered markup is empty');
  return `${parts[0]}<div id="root">${markup}</div>${CLEAR_ROOT_SCRIPT}${parts[1]}`;
}

/** Replaces every asset marker with the URL the resolver returns for that source file. */
export function resolveAssetMarkers(markup: string, resolve: (file: string) => string): string {
  return markup.replace(ASSET_MARKER, (_match, file: string) => resolve(file));
}

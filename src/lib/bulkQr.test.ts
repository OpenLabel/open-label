/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { describe, expect, it } from 'vitest';
import { planQrZipParts, qrSvgFor } from './bulkQr';
import type { LinkRow } from './bulkOutputs';

function rows(count: number): LinkRow[] {
  return Array.from({ length: count }, (_, i) => ({
    key: `LYO/2027/03/${String(i + 1).padStart(6, '0')}`,
    url: `https://open-label.eu/p/slug${i + 1}`,
    passportId: `id-${i + 1}`,
  }));
}

/** Names of the files in a ZIP, read from the central directory. */
function zipNames(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const names: string[] = [];
  const decoder = new TextDecoder();
  // End of central directory record is the last 22 bytes (no comment).
  const total = view.getUint16(zip.length - 22 + 10, true);
  let offset = view.getUint32(zip.length - 22 + 16, true);
  for (let i = 0; i < total; i += 1) {
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    names.push(decoder.decode(zip.subarray(offset + 46, offset + 46 + nameLength)));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

describe('qrSvgFor', () => {
  it('returns a standalone SVG document that a browser or label printer can open', () => {
    const svg = qrSvgFor('https://open-label.eu/p/abc123');
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
    expect(svg).toContain('<path');
  });

  it('gives different pictures for different addresses', () => {
    expect(qrSvgFor('https://open-label.eu/p/aaaaaa')).not.toBe(qrSvgFor('https://open-label.eu/p/bbbbbb'));
  });
});

describe('planQrZipParts', () => {
  it('uses one part with no suffix for a small batch', () => {
    const parts = planQrZipParts(rows(3), 'batch');
    expect(parts).toHaveLength(1);
    expect(parts[0].name).toBe('batch.zip');
    expect(parts[0].count).toBe(3);
    expect(parts[0].firstKey).toBe('LYO/2027/03/000001');
    expect(parts[0].lastKey).toBe('LYO/2027/03/000003');
  });

  it('splits 10,000 passports into four parts of at most 2,500 without rendering anything yet', () => {
    const parts = planQrZipParts(rows(10000), 'batch');
    expect(parts.map((p) => p.count)).toEqual([2500, 2500, 2500, 2500]);
    expect(parts.map((p) => p.name)).toEqual([
      'batch-part-1-of-4.zip',
      'batch-part-2-of-4.zip',
      'batch-part-3-of-4.zip',
      'batch-part-4-of-4.zip',
    ]);
    expect(parts[1].firstKey).toBe('LYO/2027/03/002501');
    expect(parts[3].lastKey).toBe('LYO/2027/03/010000');
  });

  it('builds a ZIP with one SVG per serial number, with safe and unique file names', async () => {
    const batch = [...rows(2), { key: 'LYO/2027/03/000001', url: 'https://open-label.eu/p/dup', passportId: 'x' }];
    const [part] = planQrZipParts(batch, 'batch');
    const zip = await part.build();
    expect(zipNames(zip)).toEqual(['LYO_2027_03_000001.svg', 'LYO_2027_03_000002.svg', 'LYO_2027_03_000001_2.svg']);
  });

  it('keeps file names unique across parts and reports progress', async () => {
    const batch = rows(5);
    const [first, second] = planQrZipParts(batch, 'batch', 3);
    const seen: number[] = [];
    const a = zipNames(await first.build((done) => seen.push(done)));
    const b = zipNames(await second.build());
    expect(a).toHaveLength(3);
    expect(b).toHaveLength(2);
    expect(new Set([...a, ...b]).size).toBe(5);
    expect(seen.at(-1)).toBe(3);
  });

  it('plans nothing for an empty batch', () => {
    expect(planQrZipParts([], 'batch')).toEqual([]);
  });
});

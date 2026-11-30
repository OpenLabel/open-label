/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { describe, expect, it } from 'vitest';
import {
  QR_PART_SIZE,
  buildLinksCsv,
  crc32,
  createZip,
  qrFileName,
  splitIntoParts,
  zipPartName,
} from './bulkOutputs';
import { parseCsv } from './bulkPassports';

/** Independent reader: walks the central directory and returns each file, checking its CRC. */
function readZip(zip: Uint8Array): Array<{ name: string; text: string }> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let position = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const files: Array<{ name: string; text: string }> = [];
  for (let i = 0; i < count; i += 1) {
    expect(view.getUint32(position, true)).toBe(0x02014b50);
    const crc = view.getUint32(position + 16, true);
    const size = view.getUint32(position + 20, true);
    const nameLength = view.getUint16(position + 28, true);
    const localOffset = view.getUint32(position + 42, true);
    const name = decoder.decode(zip.subarray(position + 46, position + 46 + nameLength));
    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const start = localOffset + 30 + localNameLength;
    const data = zip.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    files.push({ name, text: decoder.decode(data) });
    position += 46 + nameLength;
  }
  return files;
}

describe('buildLinksCsv', () => {
  const rows = [
    { key: 'SN-100001', url: 'https://example.test/p/aaaaaaaa', passportId: 'id-1' },
    { key: 'LYO/2027/03/000045', url: 'https://example.test/p/bbbbbbbb', passportId: 'id-2' },
  ];

  it('writes a header and one row per product, exactly as stored, with CRLF line ends', () => {
    const csv = buildLinksCsv(rows);
    expect(csv).toBe(
      'serial_number,passport_url,passport_id\r\n' +
        'SN-100001,https://example.test/p/aaaaaaaa,id-1\r\n' +
        'LYO/2027/03/000045,https://example.test/p/bbbbbbbb,id-2\r\n',
    );
    expect(csv.charCodeAt(0)).not.toBe(0xfeff);
  });

  it('round-trips through the same parser used for uploads, including a semicolon file', () => {
    const parsed = parseCsv(buildLinksCsv(rows, ';'));
    expect(parsed.delimiter).toBe(';');
    expect(parsed.header).toEqual(['serial_number', 'passport_url', 'passport_id']);
    expect(parsed.rows[1]).toEqual(['LYO/2027/03/000045', 'https://example.test/p/bbbbbbbb', 'id-2']);
  });

  it('quotes a cell that contains the delimiter and keeps ten thousand rows in order', () => {
    expect(buildLinksCsv([{ key: 'A,B', url: 'u', passportId: 'i' }])).toContain('"A,B"');
    const many = Array.from({ length: 10000 }, (_, i) => ({ key: `SN-${100000 + i}`, url: `https://x.test/p/${i}`, passportId: String(i) }));
    const lines = buildLinksCsv(many).trim().split('\r\n');
    expect(lines).toHaveLength(10001);
    expect(lines[10000]).toContain('SN-109999');
  });
});

describe('splitIntoParts', () => {
  it('splits ten thousand items into four parts of at most 2,500', () => {
    const parts = splitIntoParts(Array.from({ length: 10000 }, (_, i) => i));
    expect(QR_PART_SIZE).toBe(2500);
    expect(parts.map((p) => p.length)).toEqual([2500, 2500, 2500, 2500]);
    expect(parts[3][2499]).toBe(9999);
  });

  it('keeps the remainder, handles an empty list and rejects a bad size', () => {
    expect(splitIntoParts([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(splitIntoParts([])).toEqual([]);
    expect(() => splitIntoParts([1], 0)).toThrow();
    expect(() => splitIntoParts([1], 1.5)).toThrow();
  });
});

describe('qrFileName and zipPartName', () => {
  it('names a file after the serial number and removes characters unsafe in file names', () => {
    const used = new Set<string>();
    expect(qrFileName('SN-100001', 'svg', used)).toBe('SN-100001.svg');
    expect(qrFileName('LYO/2027/03/000045', 'svg', used)).toBe('LYO_2027_03_000045.svg');
    expect(qrFileName('a b:c*d', 'png', used)).toBe('a_b_c_d.png');
    expect(qrFileName('.hidden', 'svg', used)).toBe('_hidden.svg');
  });

  it('keeps names unique even when two serial numbers collapse to the same name', () => {
    const used = new Set<string>();
    expect(qrFileName('A/B', 'svg', used)).toBe('A_B.svg');
    expect(qrFileName('A_B', 'svg', used)).toBe('A_B_2.svg');
    expect(qrFileName('a_b', 'svg', used)).toBe('a_b_3.svg');
  });

  it('never produces an empty name and caps the length', () => {
    expect(qrFileName('   ', 'svg', new Set())).toBe('qr.svg');
    expect(qrFileName('x'.repeat(300), 'svg', new Set()).length).toBe(104);
  });

  it('labels the download parts', () => {
    expect(zipPartName('batch', 1, 1)).toBe('batch.zip');
    expect(zipPartName('batch', 2, 4)).toBe('batch-part-2-of-4.zip');
  });
});

describe('createZip', () => {
  it('writes a ZIP an independent reader can open, with correct names, contents and checksums', () => {
    const encoder = new TextEncoder();
    const zip = createZip([
      { name: 'SN-100001.svg', data: encoder.encode('<svg>one</svg>') },
      { name: 'LYO_2027_03_000045.svg', data: encoder.encode('<svg>zwei ü</svg>') },
      { name: 'empty.txt', data: new Uint8Array(0) },
    ]);
    expect(readZip(zip)).toEqual([
      { name: 'SN-100001.svg', text: '<svg>one</svg>' },
      { name: 'LYO_2027_03_000045.svg', text: '<svg>zwei ü</svg>' },
      { name: 'empty.txt', text: '' },
    ]);
  });

  it('matches the published CRC-32 check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes an empty archive and a part of 2,500 files quickly', () => {
    expect(readZip(createZip([]))).toEqual([]);
    const encoder = new TextEncoder();
    const svg = encoder.encode(`<svg xmlns="http://www.w3.org/2000/svg">${'x'.repeat(3500)}</svg>`);
    const started = Date.now();
    const zip = createZip(Array.from({ length: QR_PART_SIZE }, (_, i) => ({ name: `SN-${100000 + i}.svg`, data: svg })));
    expect(Date.now() - started).toBeLessThan(3000);
    expect(readZip(zip)).toHaveLength(QR_PART_SIZE);
  });
});

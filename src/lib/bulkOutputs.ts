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

/**
 * Downloads after a bulk upload, pure part: the CSV of passport links that goes to the label
 * printer, file names for the QR codes (one per serial number), splitting a large batch into
 * download parts, and a small ZIP writer so no new dependency is needed.
 */

/** Largest number of QR files in one download. Bigger batches are offered in several parts. */
export const QR_PART_SIZE = 2500;

export interface LinkRow {
  /** Serial number or other product identifier. */
  key: string;
  /** Public passport address that the QR code points to. */
  url: string;
  passportId: string;
}

function csvCell(value: string, delimiter: string): string {
  return new RegExp(`[${delimiter}"\\r\\n]`).test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * CSV of passport links, one row per product, in the order given. Values are written exactly as
 * stored, with no leading apostrophes or other changes, because the file is read by label
 * printing software. CRLF line ends, UTF-8, no byte order mark.
 */
export function buildLinksCsv(rows: readonly LinkRow[], delimiter: ',' | ';' = ','): string {
  const header = ['serial_number', 'passport_url', 'passport_id'];
  const lines = [header, ...rows.map((row) => [row.key, row.url, row.passportId])];
  return `${lines.map((line) => line.map((cell) => csvCell(cell, delimiter)).join(delimiter)).join('\r\n')}\r\n`;
}

/** Split a list into consecutive parts of at most `size` items. */
export function splitIntoParts<T>(items: readonly T[], size: number = QR_PART_SIZE): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error('Part size must be a positive whole number.');
  const parts: T[][] = [];
  for (let start = 0; start < items.length; start += size) parts.push(items.slice(start, start + size));
  return parts;
}

/**
 * File name for one QR code, named after its serial number. Characters that are not safe in file
 * names on every system (such as the slashes in LYO/2027/03/000045) become underscores. Names
 * stay unique within a download: a repeat gets _2, _3 and so on. `used` holds the lower-cased
 * names already taken and is updated.
 */
export function qrFileName(key: string, extension: string, used: Set<string>): string {
  const base =
    key
      .trim()
      .replace(/[^A-Za-z0-9._-]/g, '_')
      .replace(/^\.+/, '_')
      .slice(0, 100) || 'qr';
  let name = `${base}.${extension}`;
  let counter = 2;
  while (used.has(name.toLowerCase())) {
    name = `${base}_${counter}.${extension}`;
    counter += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

/** Part file name, for example batch-part-2-of-4.zip; a single part has no suffix. */
export function zipPartName(baseName: string, part: number, total: number): string {
  return total === 1 ? `${baseName}.zip` : `${baseName}-part-${part}-of-${total}.zip`;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** DOS date and time for the ZIP headers. */
function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * Minimal ZIP writer: files are stored without compression (QR codes are small text files), UTF-8
 * names, standard 32-bit ZIP. Throws above 65,535 entries or 4 GB, which the part size keeps far away.
 */
export function createZip(entries: readonly ZipEntry[], modified: Date = new Date()): Uint8Array {
  if (entries.length > 0xffff) throw new Error('Too many files for one ZIP.');
  const encoder = new TextEncoder();
  const stamp = dosDateTime(modified);
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, stamp.time, true);
    local.setUint16(12, stamp.date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true);
    local.setUint32(22, size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);

    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(8, 0x0800, true);
    header.setUint16(10, 0, true);
    header.setUint16(12, stamp.time, true);
    header.setUint16(14, stamp.date, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, size, true);
    header.setUint32(24, size, true);
    header.setUint16(28, name.length, true);
    header.setUint32(42, offset, true);

    chunks.push(new Uint8Array(local.buffer), name, entry.data);
    central.push(new Uint8Array(header.buffer), name);
    offset += 30 + name.length + size;
    if (offset > 0xffffffff) throw new Error('ZIP is larger than 4 GB.');
  }

  const centralSize = central.reduce((total, chunk) => total + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const result = new Uint8Array(all.reduce((total, chunk) => total + chunk.length, 0));
  let position = 0;
  for (const chunk of all) {
    result.set(chunk, position);
    position += chunk.length;
  }
  return result;
}

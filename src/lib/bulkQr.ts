/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

/**
 * QR code files for a bulk upload: one SVG per serial number, named after the serial number, packed
 * into ZIP files of at most 2,500 codes. SVG is vector, so label printers can scale it freely.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import {
  QR_PART_SIZE,
  createZip,
  qrFileName,
  splitIntoParts,
  zipPartName,
  type LinkRow,
  type ZipEntry,
} from './bulkOutputs';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/** One QR code as a standalone SVG document (error correction H, like the single-passport download). */
export function qrSvgFor(url: string): string {
  const markup = renderToStaticMarkup(createElement(QRCodeSVG, { value: url, size: 512, level: 'H', marginSize: 4 }));
  const withNamespace = markup.includes('xmlns=') ? markup : markup.replace('<svg', `<svg xmlns="${SVG_NAMESPACE}"`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${withNamespace}\n`;
}

export interface QrZipPart {
  /** File name for the download, for example "battery-qr-part-2-of-3.zip". */
  name: string;
  /** Number of QR codes inside. */
  count: number;
  /** Serial numbers inside, first and last, so the user can tell the parts apart. */
  firstKey: string;
  lastKey: string;
  /** Builds the ZIP on demand, so large batches never sit in memory all at once. */
  build: (onProgress?: (done: number, total: number) => void) => Promise<Uint8Array>;
}

/** Let the browser paint between batches of work, so a long build never freezes the page. */
function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Plan the ZIP downloads for a batch. Nothing is rendered yet: each part builds when asked.
 * File names inside the ZIPs are unique across the whole batch, so two parts never repeat a name.
 */
export function planQrZipParts(rows: readonly LinkRow[], baseName: string, partSize: number = QR_PART_SIZE): QrZipPart[] {
  const used = new Set<string>();
  const named = rows.map((row) => ({ row, file: qrFileName(row.key, 'svg', used) }));
  const parts = splitIntoParts(named, partSize);
  return parts.map((part, index) => ({
    name: zipPartName(baseName, index + 1, parts.length),
    count: part.length,
    firstKey: part[0].row.key,
    lastKey: part[part.length - 1].row.key,
    build: async (onProgress) => {
      const entries: ZipEntry[] = [];
      const encoder = new TextEncoder();
      for (let i = 0; i < part.length; i += 1) {
        entries.push({ name: part[i].file, data: encoder.encode(qrSvgFor(part[i].row.url)) });
        if ((i + 1) % 100 === 0 || i + 1 === part.length) {
          onProgress?.(i + 1, part.length);
          await nextTick();
        }
      }
      return createZip(entries);
    },
  }));
}

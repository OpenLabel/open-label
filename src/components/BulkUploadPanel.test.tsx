/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@/i18n/config';
import { batteryTemplate } from '@/templates/battery';
import { buildSampleBatteryPassport } from '@/data/samples/battery';
import { BulkUploadPanel, ERROR_TABLE_LIMIT } from './BulkUploadPanel';
import type { BulkCreateAdapter, BulkCreateRequest } from '@/lib/bulkCreate';

const KEY = 'battery_unique_identifier';

function baseData(): Record<string, unknown> {
  const data = { ...(buildSampleBatteryPassport().category_data as Record<string, unknown>) };
  delete data[KEY];
  delete data.manufacture_date;
  return data;
}

function makeAdapter(existing: string[] = [], fail?: string) {
  const createAll = vi.fn(async (request: BulkCreateRequest) => {
    if (fail) throw new Error(fail);
    return request.passports.map((p, i) => ({
      id: `id-${i + 1}`,
      public_slug: `slug-${i + 1}`,
      key: String((p.category_data as Record<string, unknown>)[KEY]),
    }));
  });
  const fetchExistingKeys = vi.fn(async () => new Set(existing));
  const adapter: BulkCreateAdapter = { fetchExistingKeys, createAll };
  return { adapter, createAll, fetchExistingKeys };
}

function renderPanel(adapter: BulkCreateAdapter, base: Record<string, unknown> = baseData()) {
  return render(
    <BulkUploadPanel
      template={batteryTemplate}
      base={base}
      category="battery"
      language="en"
      baseName="PowerPack 48V"
      adapter={adapter}
      publicBaseUrl="https://open-label.eu"
    />,
  );
}

function upload(csv: string) {
  const file = new File([csv], 'batch.csv', { type: 'text/csv' });
  fireEvent.change(screen.getByTestId('bulk-file-input'), { target: { files: [file] } });
}

const saved: Array<{ name: string; blob: Blob }> = [];

beforeEach(() => {
  saved.length = 0;
  let current = '';
  URL.createObjectURL = vi.fn((blob: Blob) => {
    current = `blob:${saved.length}`;
    saved.push({ name: '', blob });
    return current;
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved[saved.length - 1].name = this.download;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

describe('BulkUploadPanel', () => {
  it('checks a valid file, creates the passports in one step and offers the links and QR downloads', async () => {
    const { adapter, createAll } = makeAdapter();
    renderPanel(adapter);
    upload(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-03\nSN-000003,2027-04\n`);

    await screen.findByTestId('bulk-ready');
    expect(screen.getByTestId('bulk-summary')).toHaveTextContent('Passports to create: 3.');
    expect(createAll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('bulk-create'));
    await screen.findByTestId('bulk-done');

    expect(createAll).toHaveBeenCalledTimes(1);
    const request = createAll.mock.calls[0][0];
    expect(request.keyField).toBe(KEY);
    expect(request.passports.map((p) => p.name)).toEqual(['PowerPack 48V SN-000001', 'PowerPack 48V SN-000002', 'PowerPack 48V SN-000003']);
    expect((request.passports[2].category_data as Record<string, unknown>).manufacture_date).toBe('2027-04');
    expect(request.base[KEY]).toBeUndefined();

    fireEvent.click(screen.getByTestId('bulk-download-links'));
    expect(saved[0].name).toBe('battery-passport-links.csv');
    expect(await blobText(saved[0].blob)).toBe(
      'serial_number,passport_url,passport_id\r\n' +
        'SN-000001,https://open-label.eu/p/slug-1,id-1\r\n' +
        'SN-000002,https://open-label.eu/p/slug-2,id-2\r\n' +
        'SN-000003,https://open-label.eu/p/slug-3,id-3\r\n',
    );

    expect(screen.getByTestId('bulk-download-zip-1')).toHaveTextContent('battery-qr-codes.zip: 3 codes (SN-000001 to SN-000003)');
    fireEvent.click(screen.getByTestId('bulk-download-zip-1'));
    await waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1].name).toBe('battery-qr-codes.zip');
    expect(saved[1].blob.size).toBeGreaterThan(1000);
  });

  it('shows the problems with their rows and creates nothing when the file has errors', async () => {
    const { adapter, createAll, fetchExistingKeys } = makeAdapter();
    renderPanel(adapter);
    upload(`${KEY},manufacture_date,battery_weight_kg\nSN-000001,2027-03,12\nSN-000001,2027-03,abc\ntest,2027-03,12\n`);

    const errors = await screen.findByTestId('bulk-errors');
    expect(errors).toHaveTextContent('Problems found: 3. Nothing was created.');
    expect(errors).toHaveTextContent('The value in "battery_weight_kg" is not a number.');
    expect(errors).toHaveTextContent('This serial number appears more than once in the file.');
    expect(errors).toHaveTextContent('looks like a placeholder or a typo');
    expect(screen.queryByTestId('bulk-ready')).toBeNull();
    expect(createAll).not.toHaveBeenCalled();
    expect(fetchExistingKeys).not.toHaveBeenCalled();
  });

  it('shows only the first problems in the table and offers all of them as a download', async () => {
    const { adapter } = makeAdapter();
    renderPanel(adapter);
    const lines = Array.from({ length: ERROR_TABLE_LIMIT + 20 }, () => 'test,2027-03').join('\n');
    upload(`${KEY},manufacture_date\n${lines}\n`);

    const errors = await screen.findByTestId('bulk-errors');
    expect(errors).toHaveTextContent(`Showing the first ${ERROR_TABLE_LIMIT} of`);
    fireEvent.click(screen.getByText('Download all problems (CSV)'));
    const text = await blobText(saved[0].blob);
    expect(text.split('\r\n').filter(Boolean).length).toBeGreaterThan(ERROR_TABLE_LIMIT + 1);
    expect(saved[0].name).toBe('upload-problems.csv');
  });

  it('blocks the whole upload when serial numbers already exist and the user chose to stop', async () => {
    const { adapter, createAll } = makeAdapter(['SN-000002']);
    renderPanel(adapter);
    upload(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-03\nSN-000003,2027-03\n`);

    const conflicts = await screen.findByTestId('bulk-conflicts');
    expect(conflicts).toHaveTextContent('Serial numbers that already exist in your account: 1.');
    expect(conflicts).toHaveTextContent('SN-000002');
    expect(screen.getByTestId('bulk-create')).toBeDisabled();
    expect(createAll).not.toHaveBeenCalled();
  });

  it('skips the existing serial numbers and creates the rest when the user chose to skip', async () => {
    const { adapter, createAll } = makeAdapter(['SN-000002']);
    renderPanel(adapter);
    upload(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-03\nSN-000003,2027-03\n`);

    await screen.findByTestId('bulk-conflicts');
    fireEvent.click(screen.getByLabelText('Skip these rows and create the others'));
    await waitFor(() => expect(screen.getByTestId('bulk-create')).toBeEnabled());
    expect(screen.getByTestId('bulk-summary')).toHaveTextContent('Passports to create: 2.');

    fireEvent.click(screen.getByTestId('bulk-create'));
    const done = await screen.findByTestId('bulk-done');
    expect(done).toHaveTextContent('Rows skipped because their serial numbers already existed: 1.');
    expect(createAll.mock.calls[0][0].passports.map((p) => (p.category_data as Record<string, unknown>)[KEY])).toEqual(['SN-000001', 'SN-000003']);
  });

  it('refuses a base passport whose category only needs an information page', async () => {
    const { adapter, createAll } = makeAdapter();
    renderPanel(adapter, { ...baseData(), battery_category: 'sli' });
    upload(`${KEY},manufacture_date\nSN-000001,2027-03\n`);

    const errors = await screen.findByTestId('bulk-errors');
    expect(errors).toHaveTextContent('needs an information page, not a passport');
    expect(createAll).not.toHaveBeenCalled();
  });

  it('tells the user nothing was created when the all-or-nothing step fails, and lets them retry', async () => {
    const { adapter, createAll } = makeAdapter([], 'connection lost');
    renderPanel(adapter);
    upload(`${KEY},manufacture_date\nSN-000001,2027-03\n`);

    await screen.findByTestId('bulk-ready');
    fireEvent.click(screen.getByTestId('bulk-create'));
    const failure = await screen.findByTestId('bulk-failure');
    expect(failure).toHaveTextContent('Nothing was created');
    expect(failure).toHaveTextContent('connection lost');
    expect(screen.queryByTestId('bulk-done')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('bulk-create')).toBeEnabled());
    expect(createAll).toHaveBeenCalledTimes(1);
  });

  it('reads a semicolon file and writes the links file with the same delimiter', async () => {
    const { adapter } = makeAdapter();
    renderPanel(adapter);
    upload(`${KEY};manufacture_date\nSN-000001;2027-03\n`);
    await screen.findByTestId('bulk-ready');
    fireEvent.click(screen.getByTestId('bulk-create'));
    await screen.findByTestId('bulk-done');
    fireEvent.click(screen.getByTestId('bulk-download-links'));
    expect(await blobText(saved[0].blob)).toBe('serial_number;passport_url;passport_id\r\nSN-000001;https://open-label.eu/p/slug-1;id-1\r\n');
  });

  it('offers both template downloads, with the per-row columns', async () => {
    const { adapter } = makeAdapter();
    renderPanel(adapter);
    fireEvent.click(screen.getByText('Download template (semicolon, for European Excel)'));
    expect(await blobText(saved[0].blob)).toBe('battery_unique_identifier;manufacture_date;manufacture_place;battery_weight_kg\r\n');
  });
});

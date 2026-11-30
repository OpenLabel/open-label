/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { describe, expect, it } from 'vitest';
import { batteryTemplate } from '@/templates/battery';
import { buildSampleBatteryPassport } from '@/data/samples/battery';
import {
  BATTERY_BULK_PER_ROW_FIELDS,
  BULK_MAX_ROWS,
  batteryBulkBaseCheck,
  buildCsvTemplate,
  buildPassports,
  describeImplausibleIdentifier,
  getBulkColumns,
  parseCsv,
  partitionByExistingKeys,
  validateBulkRows,
} from './bulkPassports';

const KEY = 'battery_unique_identifier';

/** The sample passport minus the per-product fields is a realistic model-level base. */
function baseData(): Record<string, unknown> {
  const data = { ...(buildSampleBatteryPassport().category_data as Record<string, unknown>) };
  delete data[KEY];
  delete data.manufacture_date;
  return data;
}

function validate(csvText: string, base: Record<string, unknown> = baseData()) {
  return validateBulkRows({ template: batteryTemplate, base, csv: parseCsv(csvText), keyField: KEY });
}

describe('getBulkColumns', () => {
  const columns = getBulkColumns(batteryTemplate);

  it('lists every importable battery question in template order', () => {
    expect(columns[0].id).toBe('battery_category');
    expect(columns.map((c) => c.id)).toContain(KEY);
    expect(new Set(columns.map((c) => c.id)).size).toBe(columns.length);
  });

  it('carries the select options and the restricted flag from the template', () => {
    const category = columns.find((c) => c.id === 'battery_category')!;
    expect(category.options).toEqual(expect.arrayContaining(['ev', 'lmt', 'industrial']));
    expect(columns.find((c) => c.id === 'battery_state_of_health')!.internal).toBe(true);
    expect(columns.find((c) => c.id === 'battery_model')!.internal).toBe(false);
  });
});

describe('buildCsvTemplate', () => {
  it('puts the per-row fields first and then the restricted per-product columns', () => {
    const header = buildCsvTemplate(batteryTemplate, { perRowFields: [KEY, 'manufacture_date'] }).trim().split(',');
    expect(header.slice(0, 2)).toEqual([KEY, 'manufacture_date']);
    expect(header).toContain('battery_state_of_health');
    expect(header).toContain('battery_status');
    // Long free text stays in the base passport, not in the CSV.
    expect(header).not.toContain('battery_test_reports');
  });

  it('can leave the restricted columns out and can use a semicolon', () => {
    const text = buildCsvTemplate(batteryTemplate, { perRowFields: [KEY], includeInternal: false, delimiter: ';' });
    expect(text).toBe(`${KEY}\r\n`);
    expect(buildCsvTemplate(batteryTemplate, { perRowFields: [KEY, 'manufacture_date'], includeInternal: false, delimiter: ';' })).toBe(
      `${KEY};manufacture_date\r\n`,
    );
  });

  it('rejects a per-row field the template does not have', () => {
    expect(() => buildCsvTemplate(batteryTemplate, { perRowFields: ['nope'] })).toThrow('Unknown per-row field');
  });
});

describe('parseCsv', () => {
  it('handles quotes, doubled quotes, a comma in a cell and a line break in a cell', () => {
    const parsed = parseCsv('a,b,c\r\n"x, y","He said ""hi""","line1\nline2"\r\n');
    expect(parsed.header).toEqual(['a', 'b', 'c']);
    expect(parsed.rows).toEqual([['x, y', 'He said "hi"', 'line1\nline2']]);
  });

  it('strips a byte order mark, accepts LF endings and ignores blank lines', () => {
    const parsed = parseCsv('﻿a,b\n1,2\n\n3,4\n');
    expect(parsed.header).toEqual(['a', 'b']);
    expect(parsed.rows).toEqual([['1', '2'], ['3', '4']]);
  });

  it('detects the semicolon a European spreadsheet writes', () => {
    const parsed = parseCsv('a;b\n1,5;2\n');
    expect(parsed.delimiter).toBe(';');
    expect(parsed.rows).toEqual([['1,5', '2']]);
  });

  it('keeps a file without a final line break', () => {
    expect(parseCsv('a,b\n1,2').rows).toEqual([['1', '2']]);
  });
});

describe('validateBulkRows', () => {
  it('accepts a clean file and merges each row over the base', () => {
    const result = validate(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-04\n`);
    expect(result.ok).toBe(true);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].data[KEY]).toBe('SN-000001');
    expect(result.rows[1].data.manufacture_date).toBe('2027-04');
    expect(result.rows[0].data.battery_model).toBe('DEMO-36-14');
  });

  it('lets a row override a model-level value', () => {
    const result = validate(`${KEY},manufacture_date,battery_weight_kg\nSN-000001,2027-03,"4,5"\n`);
    expect(result.rows[0].data.battery_weight_kg).toBe(4.5);
  });

  it('flags a required field that neither the base nor the row provides', () => {
    const result = validate(`${KEY}\nSN-000001\n`);
    expect(result.ok).toBe(false);
    expect(result.rows[0].issues.map((i) => i.column)).toContain('manufacture_date');
    expect(result.rows[0].issues.every((i) => i.code === 'missingRequired')).toBe(true);
  });

  it('flags an invalid select option, an invalid number and an invalid checkbox, by row and column', () => {
    const result = validate(
      `${KEY},manufacture_date,battery_category,battery_weight_kg,separate_collection_symbol\n` +
        `SN-000001,2027-03,truck,abc,maybe\n`,
    );
    const codes = result.rows[0].issues.map((i) => `${i.column}:${i.code}`);
    expect(codes).toContain('battery_category:invalidOption');
    expect(codes).toContain('battery_weight_kg:invalidNumber');
    expect(codes).toContain('separate_collection_symbol:invalidCheckbox');
    expect(result.rows[0].issues.every((i) => i.row === 1)).toBe(true);
  });

  it('reads checkboxes, multi selects and numbers in the forms a spreadsheet writes', () => {
    const result = validate(
      `${KEY},manufacture_date,separate_collection_symbol,critical_raw_materials,rated_capacity_ah\n` +
        `SN-000001,2027-03,yes,cobalt|lithium,"14,5"\n`,
    );
    expect(result.rows[0].issues).toEqual([]);
    expect(result.rows[0].data.separate_collection_symbol).toBe(true);
    expect(result.rows[0].data.critical_raw_materials).toEqual(['cobalt', 'lithium']);
    expect(result.rows[0].data.rated_capacity_ah).toBe(14.5);
  });

  it('rejects an unknown option inside a multi select', () => {
    const result = validate(`${KEY},manufacture_date,critical_raw_materials\nSN-000001,2027-03,cobalt|unobtainium\n`);
    expect(result.rows[0].issues.map((i) => i.code)).toContain('invalidOption');
  });

  it('flags duplicate serial numbers and names the first row', () => {
    const result = validate(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-03\nSN-000001,2027-04\n`);
    const dup = result.rows[2].issues.find((i) => i.code === 'duplicateKey');
    expect(dup?.message).toContain('repeats row 1');
    expect(result.rows[0].issues).toEqual([]);
  });

  it('flags unknown, duplicated and missing-key columns at file level', () => {
    const unknown = validate(`${KEY},manufacture_date,colour\nSN-000001,2027-03,red\n`);
    expect(unknown.fileIssues.map((i) => i.code)).toEqual(['unknownColumn']);
    const duplicated = validate(`${KEY},${KEY},manufacture_date\nSN-000001,SN-000001,2027-03\n`);
    expect(duplicated.fileIssues.map((i) => i.code)).toContain('duplicateColumn');
    const missing = validate('manufacture_date\n2027-03\n');
    expect(missing.fileIssues.map((i) => i.code)).toContain('missingKeyColumn');
    expect(missing.ok).toBe(false);
  });

  it('refuses a file column the CSV cannot carry', () => {
    const base = baseData();
    const result = validateBulkRows({
      template: { ...batteryTemplate, sections: [{ id: 's', title: 's', questions: [{ id: 'doc', label: 'Doc', type: 'file' }, { id: KEY, label: 'Id', type: 'text', required: true }] }] },
      base,
      csv: parseCsv(`${KEY},doc\nSN-000001,x.pdf\n`),
      keyField: KEY,
    });
    expect(result.fileIssues.map((i) => i.code)).toContain('unsupportedColumn');
  });

  it('demands a conditional field only while it is visible, and honours requiredWhen', () => {
    const template = {
      ...batteryTemplate,
      sections: [
        {
          id: 's',
          title: 's',
          questions: [
            { id: KEY, label: 'Id', type: 'text' as const, required: true },
            { id: 'kind', label: 'Kind', type: 'select' as const, options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
            { id: 'only_b', label: 'Only B', type: 'text' as const, required: true, showWhen: { field: 'kind', equals: 'b' } },
            { id: 'extra', label: 'Extra', type: 'text' as const, requiredWhen: { field: 'kind', equals: 'a' } },
          ],
        },
      ],
    };
    const run = (csv: string) => validateBulkRows({ template, base: {}, csv: parseCsv(csv), keyField: KEY });
    const a = run(`${KEY},kind\nSN-000001,a\n`);
    expect(a.rows[0].issues.map((i) => i.column)).toEqual(['extra']);
    const b = run(`${KEY},kind\nSN-000001,b\n`);
    expect(b.rows[0].issues.map((i) => i.column)).toEqual(['only_b']);
    const none = run(`${KEY},kind\nSN-000001,\n`);
    expect(none.rows[0].issues).toEqual([]);
  });

  it('reports an empty file and a file over the row limit without validating rows', () => {
    expect(validate(`${KEY}\n`).fileIssues.map((i) => i.code)).toEqual(['emptyFile']);
    const tooMany = validateBulkRows({
      template: batteryTemplate,
      base: baseData(),
      csv: parseCsv(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-03\n`),
      keyField: KEY,
      maxRows: 1,
    });
    expect(tooMany.fileIssues.map((i) => i.code)).toEqual(['tooManyRows']);
    expect(tooMany.rows).toEqual([]);
    expect(BULK_MAX_ROWS).toBe(10000);
  });

  it('treats a row with a blank key as missing a required field, not as a duplicate', () => {
    const result = validate(`${KEY},manufacture_date\n,2027-03\n,2027-03\n`);
    expect(result.rows.every((r) => r.issues.some((i) => i.code === 'missingRequired' && i.column === KEY))).toBe(true);
    expect(result.rows.flatMap((r) => r.issues).some((i) => i.code === 'duplicateKey')).toBe(false);
  });

  it('copes with a thousand rows quickly', () => {
    const lines = Array.from({ length: 1000 }, (_, i) => `SN-${String(i + 100000)},2027-03`).join('\n');
    const started = Date.now();
    const result = validate(`${KEY},manufacture_date\n${lines}\n`);
    expect(result.ok).toBe(true);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('buildPassports', () => {
  it('builds one create payload per row, named after the serial number', () => {
    const result = validate(`${KEY},manufacture_date\nSN-000001,2027-03\nSN-000002,2027-04\n`);
    const passports = buildPassports(result, { category: 'battery', language: 'en', keyField: KEY, baseName: 'E-bike battery' });
    expect(passports.map((p) => p.name)).toEqual(['E-bike battery SN-000001', 'E-bike battery SN-000002']);
    expect(passports[0].category).toBe('battery');
    expect(passports[0].image_url).toBeNull();
    expect((passports[1].category_data as Record<string, unknown>)[KEY]).toBe('SN-000002');
  });

  it('refuses to build from a file with issues', () => {
    expect(() => buildPassports(validate(`${KEY}\nSN-000001\n`), { category: 'battery', language: 'en', keyField: KEY, baseName: 'X' })).toThrow();
  });
});

describe('battery per-row columns', () => {
  it('lets a row change the place of manufacture and the weight', () => {
    const header = buildCsvTemplate(batteryTemplate, { perRowFields: [...BATTERY_BULK_PER_ROW_FIELDS] }).trim().split(',');
    expect(header.slice(0, 4)).toEqual([KEY, 'manufacture_date', 'manufacture_place', 'battery_weight_kg']);
    const result = validate(`${KEY},manufacture_date,manufacture_place,battery_weight_kg\nSN-100001,2027-03,"Lyon, France","3,4"\nSN-100002,2027-03,Poznan,3.6\n`);
    expect(result.ok).toBe(true);
    expect(result.rows[0].data.manufacture_place).toBe('Lyon, France');
    expect(result.rows[0].data.battery_weight_kg).toBe(3.4);
    expect(result.rows[1].data.manufacture_place).toBe('Poznan');
    expect(result.rows[1].data.battery_weight_kg).toBe(3.6);
  });
});

describe('describeImplausibleIdentifier', () => {
  it('accepts realistic serial numbers', () => {
    for (const value of ['SN-100001', 'EB36-14-000123', 'LYO/2027/03/000045', 'A1B2C3D4E5', 'urn.ex.9f3a2c', '000123', '000124', '123456', '000045', '000001', '100000']) {
      expect(describeImplausibleIdentifier(value), value).toBeNull();
    }
  });

  it('rejects placeholders, typos and obvious fillers', () => {
    const bad: Array<[string, string]> = [
      ['123', 'shorter'],
      ['x'.repeat(51), 'longer'],
      ['SN 100001', 'spaces'],
      ['SN#100001', 'spaces or characters'],
      ['000000', 'one character repeated'],
      ['AAAAAA', 'one character repeated'],
      ['unknown', 'placeholder'],
      ['Example', 'placeholder'],
    ];
    for (const [value, reason] of bad) {
      expect(describeImplausibleIdentifier(value), value).toContain(reason);
    }
  });

  it('is applied to every row and can be switched off', () => {
    const csv = `${KEY},manufacture_date\nTEST,2027-03\nSN-100002,2027-03\n`;
    const on = validate(csv);
    expect(on.ok).toBe(false);
    expect(on.rows[0].issues.map((i) => i.code)).toEqual(['implausibleKey']);
    expect(on.rows[1].issues).toEqual([]);
    const off = validateBulkRows({ template: batteryTemplate, base: baseData(), csv: parseCsv(csv), keyField: KEY, keyValidator: null });
    expect(off.ok).toBe(true);
  });
});

describe('partitionByExistingKeys', () => {
  const result = () => validate(`${KEY},manufacture_date\nSN-100001,2027-03\nSN-100002,2027-03\nSN-100003,2027-03\n`);
  const existing = new Set(['SN-100002', 'SN-999999']);

  it('stops and names the conflicting serial numbers, creating nothing', () => {
    const part = partitionByExistingKeys(result(), existing, KEY, 'stop');
    expect(part.blocked).toBe(true);
    expect(part.conflicts).toEqual([{ row: 2, key: 'SN-100002' }]);
    expect(part.toCreate).toEqual([]);
  });

  it('skips the conflicting rows when asked and creates the rest', () => {
    const part = partitionByExistingKeys(result(), existing, KEY, 'skip');
    expect(part.blocked).toBe(false);
    expect(part.conflicts).toHaveLength(1);
    expect(part.toCreate.map((r) => r.row)).toEqual([1, 3]);
    const passports = buildPassports({ ...result(), rows: part.toCreate }, { category: 'battery', language: 'en', keyField: KEY, baseName: 'Pack' });
    expect(passports.map((p) => p.name)).toEqual(['Pack SN-100001', 'Pack SN-100003']);
  });

  it('proceeds untouched when nothing exists yet and refuses a file with issues', () => {
    const part = partitionByExistingKeys(result(), new Set(), KEY, 'stop');
    expect(part.blocked).toBe(false);
    expect(part.toCreate).toHaveLength(3);
    expect(() => partitionByExistingKeys(validate(`${KEY}\nSN-100001\n`), new Set(), KEY, 'stop')).toThrow();
  });
});

describe('batteryBulkBaseCheck', () => {
  it('accepts every category that needs a passport, and a base with no category yet', () => {
    for (const category of ['ev', 'lmt', 'industrial']) {
      expect(batteryBulkBaseCheck({ battery_category: category })).toBeNull();
    }
    expect(batteryBulkBaseCheck({})).toBeNull();
  });

  it('refuses every category that only needs an information page', () => {
    for (const category of ['portable_rechargeable', 'portable_non_rechargeable', 'sli', 'industrial_small']) {
      expect(batteryBulkBaseCheck({ battery_category: category })).toMatch(/information page/);
    }
  });

  it('stops validation with a single file-level issue when the base is refused', () => {
    const result = validateBulkRows({
      template: batteryTemplate,
      base: { ...baseData(), battery_category: 'sli' },
      csv: parseCsv(`${KEY},manufacture_date\nSN-000001,2027-03\n`),
      keyField: KEY,
      baseCheck: batteryBulkBaseCheck,
    });
    expect(result.ok).toBe(false);
    expect(result.rows).toHaveLength(0);
    expect(result.fileIssues.map((i) => i.code)).toEqual(['baseNotAllowed']);
  });

  it('does not change validation when no base check is given', () => {
    const result = validateBulkRows({
      template: batteryTemplate,
      base: baseData(),
      csv: parseCsv(`${KEY},manufacture_date\nSN-000001,2027-03\n`),
      keyField: KEY,
      baseCheck: batteryBulkBaseCheck,
    });
    expect(result.ok).toBe(true);
  });
});

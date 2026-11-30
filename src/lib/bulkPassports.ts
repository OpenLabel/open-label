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

import { isBatteryInformationPage } from '@/templates/battery';
import { evaluateShowWhen, type CategoryTemplate, type TemplateQuestion } from '@/templates/base';
import type { PassportFormData, ProductCategory } from '@/types/passport';

/**
 * Bulk passport creation from a CSV, pure part.
 *
 * A bulk upload is one base passport (the model data, shared by every row) plus a CSV with one
 * row per product (for batteries, one row per serial number). Each row is merged over the base
 * and becomes its own passport. This module has no network or React code: it builds the CSV
 * template from a category template, parses the uploaded text, and validates every row so that
 * errors are shown before anything is saved.
 */

/** Hard ceiling for one upload (client request: up to 10,000 rows). */
export const BULK_MAX_ROWS = 10000;

/**
 * Columns a battery upload carries per row. The model data lives in the base passport; a row may
 * also change the place of manufacture and the weight, because some makers have several plants.
 */
export const BATTERY_BULK_PER_ROW_FIELDS = [
  'battery_unique_identifier',
  'manufacture_date',
  'manufacture_place',
  'battery_weight_kg',
] as const;

/** Question types that cannot be carried in a CSV cell. */
const UNSUPPORTED_TYPES: ReadonlySet<TemplateQuestion['type']> = new Set(['file', 'substances', 'microorganisms']);

/** Separator inside one cell for multi_select answers, for example "cobalt|lithium". */
export const MULTI_SELECT_SEPARATOR = '|';

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', 'x']);
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', '']);

export type BulkIssueCode =
  | 'unknownColumn'
  | 'duplicateColumn'
  | 'missingKeyColumn'
  | 'emptyFile'
  | 'tooManyRows'
  | 'missingRequired'
  | 'invalidOption'
  | 'invalidNumber'
  | 'invalidCheckbox'
  | 'duplicateKey'
  | 'implausibleKey'
  | 'unsupportedColumn'
  | 'baseNotAllowed';

export interface BulkIssue {
  /** 1-based data row number (the first row under the header is row 1); 0 for file-level issues. */
  row: number;
  /** Column (field id) the issue is about, when there is one. */
  column?: string;
  code: BulkIssueCode;
  /** English text for logs and tests. The UI should translate by `code`. */
  message: string;
}

export interface BulkColumn {
  /** Question id, used as the CSV header. */
  id: string;
  type: TemplateQuestion['type'];
  required: boolean;
  /** True when the question is restricted (never shown on the public passport). */
  internal: boolean;
  /** Allowed values for select and multi_select, empty otherwise. */
  options: string[];
  /** Section id the question belongs to, for grouping in the UI. */
  section: string;
}

/** Columns a CSV can carry for a template, in template order. */
export function getBulkColumns(template: CategoryTemplate): BulkColumn[] {
  const columns: BulkColumn[] = [];
  for (const section of template.sections) {
    for (const question of section.questions) {
      if (UNSUPPORTED_TYPES.has(question.type)) continue;
      columns.push({
        id: question.id,
        type: question.type,
        required: Boolean(question.required),
        internal: Boolean(question.internal),
        options: (question.options ?? []).map((option) => option.value),
        section: section.id ?? section.title,
      });
    }
  }
  return columns;
}

/** Quote one CSV cell when it contains a delimiter, a quote or a line break. */
function csvCell(value: string, delimiter: string): string {
  return new RegExp(`[${delimiter}"\\r\\n]`).test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export interface CsvTemplateOptions {
  /** Columns the user must fill for every row, for example the serial number. Listed first. */
  perRowFields: string[];
  /** Include restricted (internal) columns. Default true. */
  includeInternal?: boolean;
  /** Field delimiter. Default ",". Use ";" for spreadsheets set to a European locale. */
  delimiter?: ',' | ';';
}

/**
 * Header row (and nothing else) for the CSV the user downloads and fills in. Only the per-row
 * fields and the optional per-row overrides appear: model-level data lives in the base passport.
 */
export function buildCsvTemplate(template: CategoryTemplate, options: CsvTemplateOptions): string {
  const { perRowFields, includeInternal = true, delimiter = ',' } = options;
  const all = getBulkColumns(template);
  const byId = new Map(all.map((column) => [column.id, column]));
  const header: string[] = [];
  for (const id of perRowFields) {
    if (!byId.has(id)) throw new Error(`Unknown per-row field: ${id}`);
    header.push(id);
  }
  // Optional per-row overrides: restricted per-product data (for example state of health).
  if (includeInternal) {
    for (const column of all) {
      if (column.internal && !header.includes(column.id) && column.type !== 'textarea') header.push(column.id);
    }
  }
  return `${header.map((id) => csvCell(id, delimiter)).join(delimiter)}\r\n`;
}

export interface ParsedCsv {
  header: string[];
  rows: string[][];
  delimiter: ',' | ';';
}

/** Pick the delimiter from the header line: spreadsheets in many EU locales save with ";". */
function detectDelimiter(text: string): ',' | ';' {
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] ?? '';
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  for (const char of firstLine) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && char === ',') commas += 1;
    else if (!inQuotes && char === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

/**
 * RFC 4180 parser: quoted cells, doubled quotes, line breaks inside quotes, CRLF or LF, and a
 * leading byte order mark. Blank lines are dropped. Header names are trimmed.
 */
export function parseCsv(input: string): ParsedCsv {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const records: string[][] = [];
  let cell = '';
  let record: string[] = [];
  let inQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else inQuotes = false;
      } else cell += char;
    } else if (char === '"') inQuotes = true;
    else if (char === delimiter) {
      record.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      record.push(cell);
      cell = '';
      records.push(record);
      record = [];
    } else cell += char;
  }
  if (cell !== '' || record.length > 0) {
    record.push(cell);
    records.push(record);
  }
  const nonBlank = records.filter((r) => r.some((c) => c.trim() !== ''));
  const [header = [], ...rows] = nonBlank;
  return { header: header.map((name) => name.trim()), rows, delimiter };
}

const PLACEHOLDER_IDENTIFIERS = new Set([
  'test', 'testing', 'example', 'sample', 'serial', 'serialnumber', 'sn', 'na', 'n/a', 'tbd', 'tba',
  'unknown', 'none', 'null', 'undefined', 'xxxxxx', 'abcdef', 'qwerty', 'password',
]);

/**
 * Plausibility check for a product identifier, stricter than "not empty". It returns a message
 * when the value looks like a placeholder or a typo, or null when it looks like a real
 * identifier: 6 to 50 characters from letters, digits and . _ / - (no spaces), not one
 * character repeated, and not a known placeholder. Counters such as 000045 or 000123, 000124 are
 * allowed, because real serial numbers are usually counters.
 * This is a screen against obvious mistakes, not proof of a registered identifier.
 */
export function describeImplausibleIdentifier(value: string): string | null {
  const text = value.trim();
  if (text.length < 6) return 'shorter than 6 characters';
  if (text.length > 50) return 'longer than 50 characters';
  if (!/^[A-Za-z0-9._/-]+$/.test(text)) return 'contains spaces or characters other than letters, digits and . _ / -';
  if (new Set(text.toLowerCase()).size < 2) return 'is one character repeated';
  if (PLACEHOLDER_IDENTIFIERS.has(text.toLowerCase())) return 'looks like a placeholder';
  return null;
}

/**
 * Base check for batteries: bulk creation makes passports, so a base whose category only needs
 * an information page (portable, SLI, small industrial) is refused with a clear reason.
 */
export function batteryBulkBaseCheck(base: Record<string, unknown>): string | null {
  return isBatteryInformationPage(base)
    ? 'This battery category needs an information page, not a passport, so it cannot be created in bulk.'
    : null;
}

export interface BulkValidationInput {
  template: CategoryTemplate;
  /** Model-level answers shared by every row. */
  base: Record<string, unknown>;
  csv: ParsedCsv;
  /** Column that identifies one product, for example `battery_unique_identifier`. Must be unique. */
  keyField: string;
  /** Maximum number of data rows. Defaults to BULK_MAX_ROWS. */
  maxRows?: number;
  /**
   * Checks that the key looks like a real identifier. Returns a reason, or null when fine.
   * Defaults to describeImplausibleIdentifier; pass null to switch the check off.
   */
  keyValidator?: ((value: string) => string | null) | null;
  /**
   * Checks the base passport before any row is read. Returns a reason when the base cannot be
   * used for bulk creation, or null when fine. Optional.
   */
  baseCheck?: ((base: Record<string, unknown>) => string | null) | null;
}

export interface BulkRowResult {
  /** 1-based data row number. */
  row: number;
  /** Merged category_data for this row (base plus the row's cells), before any save. */
  data: Record<string, unknown>;
  issues: BulkIssue[];
}

export interface BulkValidationResult {
  /** File-level issues (header, size, duplicates across rows). */
  fileIssues: BulkIssue[];
  rows: BulkRowResult[];
  /** True when there are no file-level issues and no row issue. */
  ok: boolean;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** Convert one cell to the value the form would have stored, or an issue code. */
function convertCell(column: BulkColumn, raw: string): { value?: unknown; issue?: BulkIssueCode } {
  const text = raw.trim();
  if (text === '') return { value: undefined };
  switch (column.type) {
    case 'number': {
      // Accept a decimal comma, as spreadsheets in EU locales write it.
      const normalised = text.replace(/\s/g, '').replace(',', '.');
      const parsed = Number(normalised);
      return Number.isFinite(parsed) && normalised !== '' ? { value: parsed } : { issue: 'invalidNumber' };
    }
    case 'checkbox': {
      const word = text.toLowerCase();
      if (TRUE_WORDS.has(word)) return { value: true };
      if (FALSE_WORDS.has(word)) return { value: false };
      return { issue: 'invalidCheckbox' };
    }
    case 'select':
      return column.options.includes(text) ? { value: text } : { issue: 'invalidOption' };
    case 'multi_select': {
      const parts = text.split(MULTI_SELECT_SEPARATOR).map((part) => part.trim()).filter(Boolean);
      return parts.every((part) => column.options.includes(part)) ? { value: parts } : { issue: 'invalidOption' };
    }
    default:
      return { value: text };
  }
}

/**
 * Validate an uploaded CSV against a template and a base passport. Nothing is thrown for bad
 * data: every problem is returned as an issue with its row and column so the UI can show a
 * table of errors and let the user fix the file.
 */
export function validateBulkRows(input: BulkValidationInput): BulkValidationResult {
  const { template, base, csv, keyField, maxRows = BULK_MAX_ROWS } = input;
  const keyValidator = input.keyValidator === null ? null : input.keyValidator ?? describeImplausibleIdentifier;
  const fileIssues: BulkIssue[] = [];
  const columns = getBulkColumns(template);
  const byId = new Map(columns.map((column) => [column.id, column]));
  const questions = new Map(
    template.sections.flatMap((section) => section.questions).map((question) => [question.id, question] as const),
  );

  const baseProblem = input.baseCheck ? input.baseCheck(base) : null;
  if (baseProblem) {
    fileIssues.push({ row: 0, code: 'baseNotAllowed', message: baseProblem });
    return { fileIssues, rows: [], ok: false };
  }
  if (csv.header.length === 0 || csv.rows.length === 0) {
    fileIssues.push({ row: 0, code: 'emptyFile', message: 'The file has no data rows.' });
    return { fileIssues, rows: [], ok: false };
  }
  if (csv.rows.length > maxRows) {
    fileIssues.push({ row: 0, code: 'tooManyRows', message: `The file has ${csv.rows.length} rows; the maximum is ${maxRows}.` });
    return { fileIssues, rows: [], ok: false };
  }

  const seen = new Set<string>();
  const usable: Array<{ id: string; index: number }> = [];
  csv.header.forEach((name, index) => {
    if (seen.has(name)) {
      fileIssues.push({ row: 0, column: name, code: 'duplicateColumn', message: `Column "${name}" appears more than once.` });
      return;
    }
    seen.add(name);
    if (!byId.has(name)) {
      const code: BulkIssueCode = questions.has(name) ? 'unsupportedColumn' : 'unknownColumn';
      fileIssues.push({ row: 0, column: name, code, message: `Column "${name}" cannot be imported.` });
      return;
    }
    usable.push({ id: name, index });
  });
  if (!seen.has(keyField)) {
    fileIssues.push({ row: 0, column: keyField, code: 'missingKeyColumn', message: `The required column "${keyField}" is missing.` });
  }

  const keys = new Map<string, number>();
  const rows: BulkRowResult[] = csv.rows.map((cells, rowIndex) => {
    const row = rowIndex + 1;
    const issues: BulkIssue[] = [];
    const data: Record<string, unknown> = { ...base };
    for (const { id, index } of usable) {
      const column = byId.get(id)!;
      const { value, issue } = convertCell(column, cells[index] ?? '');
      if (issue) {
        issues.push({ row, column: id, code: issue, message: `Row ${row}, "${id}": invalid value "${(cells[index] ?? '').trim()}".` });
      } else if (value !== undefined) {
        data[id] = value;
      }
    }

    // Required fields after the merge, honouring conditional visibility.
    for (const column of columns) {
      const question = questions.get(column.id)!;
      const required = Boolean(question.required) || (question.requiredWhen ? evaluateShowWhen(question.requiredWhen, data) : false);
      if (!required || !evaluateShowWhen(question.showWhen, data)) continue;
      const value = data[column.id];
      const missing = isEmpty(value) || (column.type === 'checkbox' && value === false);
      if (missing) {
        issues.push({ row, column: column.id, code: 'missingRequired', message: `Row ${row}: "${column.id}" is required.` });
      }
    }

    const key = typeof data[keyField] === 'string' || typeof data[keyField] === 'number' ? String(data[keyField]).trim() : '';
    if (key !== '' && keyValidator) {
      const reason = keyValidator(key);
      if (reason) issues.push({ row, column: keyField, code: 'implausibleKey', message: `Row ${row}: "${key}" does not look like a real identifier (${reason}).` });
    }
    if (key !== '') {
      const first = keys.get(key);
      if (first !== undefined) {
        issues.push({ row, column: keyField, code: 'duplicateKey', message: `Row ${row}: "${key}" repeats row ${first}.` });
      } else keys.set(key, row);
    }
    return { row, data, issues };
  });

  const ok = fileIssues.length === 0 && rows.every((result) => result.issues.length === 0);
  return { fileIssues, rows, ok };
}

export interface ExistingKeyConflict {
  /** 1-based data row number in the uploaded file. */
  row: number;
  key: string;
}

export interface ExistingKeyPartition {
  /** Rows whose key already exists in the user's account. */
  conflicts: ExistingKeyConflict[];
  /** Rows to create. Empty in 'stop' mode when there is any conflict, so nothing is created. */
  toCreate: BulkRowResult[];
  /** True when the upload must not proceed: 'stop' mode with at least one conflict. */
  blocked: boolean;
}

/**
 * Apply the "same serial numbers come back" rule. Existing passports are never updated by an
 * upload. In 'stop' mode any conflict blocks the whole upload and the conflicting keys are
 * listed; in 'skip' mode the conflicting rows are left out and the rest is created.
 */
export function partitionByExistingKeys(
  result: BulkValidationResult,
  existingKeys: ReadonlySet<string>,
  keyField: string,
  mode: 'stop' | 'skip',
): ExistingKeyPartition {
  if (!result.ok) throw new Error('Resolve the file issues before checking for existing passports.');
  const conflicts: ExistingKeyConflict[] = [];
  const fresh: BulkRowResult[] = [];
  for (const entry of result.rows) {
    const key = String(entry.data[keyField]).trim();
    if (existingKeys.has(key)) conflicts.push({ row: entry.row, key });
    else fresh.push(entry);
  }
  const blocked = mode === 'stop' && conflicts.length > 0;
  return { conflicts, toCreate: blocked ? [] : fresh, blocked };
}

export interface BuildPassportsOptions {
  category: ProductCategory;
  language: string;
  keyField: string;
  /** Text shown on the dashboard. Each passport is named "<baseName> <key>". */
  baseName: string;
  imageUrl?: string | null;
  description?: string;
}

/** Turn validated rows into the payloads the existing create path accepts. Call only when `ok`. */
export function buildPassports(result: BulkValidationResult, options: BuildPassportsOptions): PassportFormData[] {
  if (!result.ok) throw new Error('Refusing to build passports from a file with issues.');
  return result.rows.map(({ data }) => ({
    name: `${options.baseName} ${String(data[options.keyField]).trim()}`.trim(),
    category: options.category,
    image_url: options.imageUrl ?? null,
    description: options.description ?? '',
    language: options.language,
    category_data: data as PassportFormData['category_data'],
  }));
}

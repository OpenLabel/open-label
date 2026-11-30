/* eslint-disable @typescript-eslint/no-explicit-any */
/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

// One-off translator for the battery information page texts (Article 13(6) of Regulation (EU) 2023/1542).
// Usage: bun run scripts/translate-battery-information-i18n.ts [--dry-run] [fr de ...]
//
// The English texts are already in en.json. This script translates exactly the keys listed below into
// the other 24 locale files and writes only those keys. Unlike the seed scripts it OVERWRITES the keys
// in CHANGED_KEYS, because those texts existed before and their old translations are out of date.
// Every other key and the file formatting are left untouched.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const HERE: string = (import.meta as any).dir ?? (import.meta as any).dirname;
const LOCALES_DIR = resolve(HERE, '../src/i18n/locales');
const TARGETS = [
  'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'ga', 'hr', 'hu',
  'it', 'lt', 'lv', 'mt', 'nl', 'pl', 'pt', 'ro', 'sk', 'sl', 'sv', 'zh-CN',
] as const;

const LANGUAGE_NAMES: Record<string, string> = {
  bg: 'Bulgarian', cs: 'Czech', da: 'Danish', de: 'German', el: 'Greek',
  es: 'Spanish', et: 'Estonian', fi: 'Finnish', fr: 'French', ga: 'Irish',
  hr: 'Croatian', hu: 'Hungarian', it: 'Italian', lt: 'Lithuanian',
  lv: 'Latvian', mt: 'Maltese', nl: 'Dutch', pl: 'Polish', pt: 'Portuguese',
  ro: 'Romanian', sk: 'Slovak', sl: 'Slovenian', sv: 'Swedish',
  'zh-CN': 'Simplified Chinese',
};

const NEW_KEYS = [
  'battery.options.category.portable_rechargeable',
  'battery.options.category.portable_non_rechargeable',
  'battery.options.category.sli',
  'battery.options.category.industrial_small',
  'battery.sections.info_page.title',
  'battery.sections.info_page.description',
  'battery.fields.info_rated_capacity_ah.label',
  'battery.fields.info_rated_capacity_ah.help',
  'battery.fields.non_rechargeable_label.label',
  'battery.fields.non_rechargeable_label.help',
  'battery.fields.minimum_average_duration.label',
  'battery.fields.minimum_average_duration.help',
  'battery.fields.minimum_average_duration.placeholder',
  'battery.fields.sli_recovered_cobalt.label',
  'battery.fields.sli_recovered_cobalt.help',
  'battery.fields.sli_recovered_lead.label',
  'battery.fields.sli_recovered_lithium.label',
  'battery.fields.sli_recovered_nickel.label',
  'battery.fields.info_due_diligence_report.label',
  'battery.fields.info_due_diligence_report.help',
  'battery.infoPage.badge',
] as const;

/** Existing texts that were rewritten, so their old translations must be replaced. */
const CHANGED_KEYS = [
  'battery.fields.battery_category.help',
  'battery.sections.scope.description',
] as const;

const KEYS: readonly string[] = [...NEW_KEYS, ...CHANGED_KEYS];

const PROTECTED = [
  '(EU) 2023/1542', 'ISO/IEC 15459', 'LMT', 'SLI', 'kWh', 'Ah', 'QR',
] as const;

type Tree = Record<string, any>;

function load(code: string): Tree {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, `${code}.json`), 'utf8'));
}

function save(code: string, data: Tree): void {
  writeFileSync(resolve(LOCALES_DIR, `${code}.json`), `${JSON.stringify(data, null, 2)}\n`);
}

function getPath(tree: Tree, path: string): string | undefined {
  let node: any = tree;
  for (const part of path.split('.')) {
    if (node == null || typeof node !== 'object') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

function setPath(tree: Tree, path: string, value: string): void {
  const parts = path.split('.');
  let node = tree;
  for (const part of parts.slice(0, -1)) {
    if (!node[part] || typeof node[part] !== 'object') node[part] = {};
    node = node[part];
  }
  node[parts[parts.length - 1]] = value;
}

function requiredProtectedTokens(source: string): string[] {
  return PROTECTED.filter((token) => source.includes(token));
}

function maskProtectedTokens(values: Record<string, string>): {
  masked: Record<string, string>;
  replacements: Record<string, string>;
} {
  const replacements: Record<string, string> = {};
  let index = 0;
  const masked = Object.fromEntries(Object.entries(values).map(([key, source]) => {
    let value = source;
    for (const token of requiredProtectedTokens(source).sort((a, b) => b.length - a.length)) {
      const marker = `__KEEP_${index++}__`;
      replacements[marker] = token;
      value = value.split(token).join(marker);
    }
    return [key, value];
  }));
  return { masked, replacements };
}

function restoreProtectedTokens(value: string, replacements: Record<string, string>): string {
  let restored = value;
  for (const [marker, token] of Object.entries(replacements)) restored = restored.split(marker).join(token);
  return restored;
}

function validateValue(key: string, source: string, translated: unknown): asserts translated is string {
  if (typeof translated !== 'string' || !translated.trim()) throw new Error(`${key}: empty translation`);
  for (const token of requiredProtectedTokens(source)) {
    if (!translated.includes(token)) throw new Error(`${key}: protected token changed: ${token}`);
  }
  for (const ph of source.match(/\{\{[^}]+\}\}/g) ?? []) {
    if (!translated.includes(ph)) throw new Error(`${key}: interpolation placeholder changed: ${ph}`);
  }
  // Numbers (article, point and date numbers, quantities) must survive unchanged.
  for (const num of source.match(/\d+/g) ?? []) {
    if (!translated.includes(num)) throw new Error(`${key}: number changed: ${num}`);
  }
}

async function translateChunk(code: string, values: Record<string, string>): Promise<Record<string, string>> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new Error('LOVABLE_API_KEY is not set');
  const language = LANGUAGE_NAMES[code] ?? code;
  const { masked, replacements } = maskProtectedTokens(values);
  const prompt = `You are a professional legal translator specialising in EU battery law and product labelling.

Translate every JSON VALUE from English to ${language} (${code}). Return ONLY one valid JSON object with the exact same keys. Never translate keys.

LEGAL RULES:
- The text appears in a product information form for batteries under Regulation (EU) 2023/1542 (Battery Regulation). Use the established terminology of the official ${language} version of that Regulation wherever the English source uses the same concept (for example portable battery, rechargeable, non-rechargeable, SLI battery, LMT battery, industrial battery, QR code, EU declaration of conformity, due diligence policy, active materials, recovered materials, extinguishing agent, minimum average duration, economic operator).
- Keep article, paragraph, point and annex numbers, dates, percentages, units and quantities exactly (for example Article 13(6)(b), 18 February 2027, 2 kWh, 18 August 2027, 30 hours).
- Do not soften, shorten or add to legal meaning. A requirement stays a requirement and an optional item stays optional.

VERBATIM RULE:
- Preserve every token matching __KEEP_NUMBER__ exactly. These placeholders are restored after translation.
- Preserve i18next placeholders like {{name}} exactly, untranslated.
- Preserve punctuation, line breaks and example values; translate the words of examples naturally (for example "e.g.," becomes the usual abbreviation in ${language}).
- Translate prose naturally and professionally. Do not leave ordinary English prose untranslated.
- Do not add explanations, markdown, comments, or alternate translations.

INPUT:
${JSON.stringify(masked)}`;

  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'google/gemini-2.5-pro',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
      max_tokens: 30000,
    }),
  });
  if (!response.ok) throw new Error(`AI gateway ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const body: any = await response.json();
  const raw = String(body.choices?.[0]?.message?.content ?? '');
  const clean = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const first = clean.indexOf('{');
  const last = clean.lastIndexOf('}');
  if (first < 0 || last < first) throw new Error('AI response contained no JSON object');
  const parsed = JSON.parse(clean.slice(first, last + 1)) as Record<string, string>;
  const expected = Object.keys(values).sort();
  const actual = Object.keys(parsed).sort();
  if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error('AI response changed the key set');
  const result = Object.fromEntries(
    Object.entries(parsed).map(([key, value]) => [key, restoreProtectedTokens(value, replacements)]),
  );
  for (const key of expected) validateValue(key, values[key], result[key]);
  return result;
}

async function translateLocale(code: string, english: Record<string, string>, dryRun: boolean): Promise<void> {
  if (dryRun) {
    console.log(`${code}: would translate ${Object.keys(english).length} keys`);
    return;
  }
  const locale = load(code);
  const translated = await translateChunk(code, english);
  for (const key of KEYS) setPath(locale, key, translated[key]);
  save(code, locale);
  console.log(`${code}: ${KEYS.length} keys written`);
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
  const targets = requested.length ? requested : [...TARGETS];
  for (const code of targets) {
    if (!TARGETS.includes(code as (typeof TARGETS)[number])) throw new Error(`Unsupported locale: ${code}`);
  }
  const en = load('en');
  const english: Record<string, string> = {};
  for (const key of KEYS) {
    const value = getPath(en, key);
    if (value === undefined) throw new Error(`en.json is missing ${key}`);
    english[key] = value;
  }
  const batchSize = 4;
  for (let i = 0; i < targets.length; i += batchSize) {
    await Promise.all(targets.slice(i, i + batchSize).map((code) => translateLocale(code, english, dryRun)));
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

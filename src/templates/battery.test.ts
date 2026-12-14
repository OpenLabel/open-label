/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { describe, it, expect } from 'vitest';
import en from '@/i18n/locales/en.json';
import {
  BatteryTemplate,
  batteryTemplate,
  BATTERY_RESTRICTED_FIELD_IDS,
  BATTERY_INFORMATION_CATEGORIES,
  BATTERY_PASSPORT_CATEGORIES,
  isBatteryInformationPage,
} from './battery';
import { evaluateShowWhen } from './base';
import { categoryList } from './index';

const questions = batteryTemplate.sections.flatMap((s) => s.questions);
const byId = (id: string) => questions.find((q) => q.id === id);

describe('BatteryTemplate (Regulation (EU) 2023/1542)', () => {
  it('has the expected identity', () => {
    expect(batteryTemplate).toBeInstanceOf(BatteryTemplate);
    expect(batteryTemplate.id).toBe('battery');
    expect(batteryTemplate.icon).toBe('🔋');
    expect(batteryTemplate.description).toContain('2023/1542');
  });

  it('is selectable in the category list', () => {
    expect(categoryList.find((c) => c.value === 'battery')?.status).toBe('active');
  });

  it('offers the three passport categories (Article 77(1)) and the four information-page categories (Article 13(6)(b))', () => {
    const values = byId('battery_category')!.options!.map((o) => o.value);
    expect(values).toEqual([
      'ev', 'lmt', 'industrial',
      'portable_rechargeable', 'portable_non_rechargeable', 'sli', 'industrial_small',
    ]);
    expect([...BATTERY_PASSPORT_CATEGORIES, ...BATTERY_INFORMATION_CATEGORIES]).toEqual(values);
  });

  it('has no duplicate question ids', () => {
    const ids = questions.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('is fully key-driven', () => {
    for (const s of batteryTemplate.sections) {
      expect(s.titleKey).toMatch(/^battery\.sections\./);
      if (s.description) expect(s.descriptionKey).toMatch(/^battery\.sections\./);
    }
    for (const q of questions) {
      expect(q.labelKey, q.id).toBe(`battery.fields.${q.id}.label`);
      if (q.helpText) expect(q.helpKey, q.id).toBe(`battery.fields.${q.id}.help`);
      if (q.placeholder) expect(q.placeholderKey, q.id).toBe(`battery.fields.${q.id}.placeholder`);
      for (const o of q.options ?? []) expect(o.labelKey, `${q.id}.${o.value}`).toMatch(/^battery\.options\./);
    }
  });

  it('keeps every Annex XIII point 2 to 4 field off the public passport', () => {
    const restrictedSections = batteryTemplate.sections.filter((s) => s.id?.startsWith('restricted_') || s.id === 'individual');
    const ids = restrictedSections.flatMap((s) => s.questions.map((q) => q.id));
    expect(ids.length).toBeGreaterThan(0);
    for (const s of restrictedSections) for (const q of s.questions) expect(q.internal, q.id).toBe(true);
    expect([...BATTERY_RESTRICTED_FIELD_IDS].sort()).toEqual(ids.sort());
  });

  it('marks no public field as internal', () => {
    const publicSections = batteryTemplate.sections.filter((s) => !(s.id?.startsWith('restricted_') || s.id === 'individual'));
    for (const s of publicSections) for (const q of s.questions) expect(q.internal, q.id).toBeFalsy();
  });

  it('shows the EV-only capacity threshold only for EV batteries', () => {
    expect(byId('capacity_threshold_exhaustion')!.showWhen).toEqual({ field: 'battery_category', equals: 'ev' });
  });

  it('adds no self-declared logos', () => {
    expect(batteryTemplate.getRequiredLogos!()).toEqual([]);
  });

  it('points the restricted-access notice at the manufacturer contact', () => {
    expect(batteryTemplate.restrictedAccessNotice?.contactFieldId).toBe('manufacturer_email');
    expect(byId('manufacturer_email')).toBeDefined();
  });
});

describe('Battery information page (Article 13(6) of Regulation (EU) 2023/1542)', () => {
  const section = (id: string) => batteryTemplate.sections.find((x) => x.id === id)!;
  const visible = (id: string, category: string | undefined) =>
    evaluateShowWhen(section(id).showWhen, category === undefined ? {} : { battery_category: category });
  const askedFor = (id: string, category: string | undefined) => {
    const data = category === undefined ? {} : { battery_category: category };
    const question = byId(id)!;
    return evaluateShowWhen(question.showWhen, data);
  };
  const requiredFor = (id: string, category: string) => {
    const question = byId(id)!;
    const data = { battery_category: category };
    return Boolean(question.required) || (question.requiredWhen ? evaluateShowWhen(question.requiredWhen, data) : false);
  };

  it('keeps the passport sections for passport categories and for a battery with no category yet', () => {
    for (const id of ['performance', 'sustainability', 'restricted_model', 'restricted_authorities', 'individual']) {
      for (const category of [...BATTERY_PASSPORT_CATEGORIES, undefined]) expect(visible(id, category), `${id} ${category}`).toBe(true);
      for (const category of BATTERY_INFORMATION_CATEGORIES) expect(visible(id, category), `${id} ${category}`).toBe(false);
    }
  });

  it('shows the information section only for information-page categories', () => {
    for (const category of BATTERY_INFORMATION_CATEGORIES) expect(visible('info_page', category), category).toBe(true);
    for (const category of [...BATTERY_PASSPORT_CATEGORIES, undefined]) expect(visible('info_page', category), String(category)).toBe(false);
  });

  it('keeps the shared label sections for every category', () => {
    for (const id of ['scope', 'identity', 'operators', 'composition', 'labelling', 'end_of_life']) {
      expect(section(id).showWhen, id).toBeUndefined();
    }
  });

  it('asks for the unique battery identifier only on a passport', () => {
    for (const category of [...BATTERY_PASSPORT_CATEGORIES, undefined]) expect(askedFor('battery_unique_identifier', category)).toBe(true);
    for (const category of BATTERY_INFORMATION_CATEGORIES) expect(askedFor('battery_unique_identifier', category)).toBe(false);
  });

  describe('capacity on every information page (Annex VI Part A point 6)', () => {
    const withData = (id: string, data: Record<string, unknown>) => {
      const question = byId(id)!;
      return {
        asked: evaluateShowWhen(question.showWhen, data),
        required: Boolean(question.required) || (question.requiredWhen ? evaluateShowWhen(question.requiredWhen, data) : false),
      };
    };

    it('requires the capacity in Ah by default for all four information categories', () => {
      for (const category of BATTERY_INFORMATION_CATEGORIES) {
        for (const unit of [undefined, null, '', 'ah']) {
          expect(withData('info_rated_capacity_ah', { battery_category: category, info_capacity_unit: unit }), `${category} ${String(unit)}`).toEqual({ asked: true, required: true });
          expect(withData('info_rated_capacity_wh', { battery_category: category, info_capacity_unit: unit }), `${category} ${String(unit)}`).toEqual({ asked: false, required: false });
        }
      }
    });

    it('requires the capacity in Wh, and not in Ah, when the user chooses Wh', () => {
      for (const category of BATTERY_INFORMATION_CATEGORIES) {
        const data = { battery_category: category, info_capacity_unit: 'wh' };
        expect(withData('info_rated_capacity_wh', data), category).toEqual({ asked: true, required: true });
        expect(withData('info_rated_capacity_ah', data), category).toEqual({ asked: false, required: false });
      }
    });

    it('offers the unit choice only on information pages, with Ah and Wh', () => {
      expect(byId('info_capacity_unit')!.options!.map((o) => o.value)).toEqual(['ah', 'wh']);
      for (const category of BATTERY_INFORMATION_CATEGORIES) expect(askedFor('info_capacity_unit', category), category).toBe(true);
      for (const category of [...BATTERY_PASSPORT_CATEGORIES, undefined]) expect(askedFor('info_capacity_unit', category), String(category)).toBe(false);
    });

    it('does not ask the information page capacity fields on a passport, which keeps its own Ah field', () => {
      for (const category of BATTERY_PASSPORT_CATEGORIES) {
        for (const id of ['info_rated_capacity_ah', 'info_rated_capacity_wh']) expect(askedFor(id, category), `${id} ${category}`).toBe(false);
      }
      expect(byId('rated_capacity_ah')!.required).toBe(true);
    });
  });

  it('adds an optional battery status with the passport list on every information page (Article 13(9))', () => {
    const status = byId('info_battery_status')!;
    expect(status.options!.map((o) => o.value)).toEqual(byId('battery_status')!.options!.map((o) => o.value));
    expect(status.options!.map((o) => o.value)).toEqual(['original', 'repurposed', 'reused', 'remanufactured', 'waste']);
    expect(status.internal).toBeFalsy();
    expect(status.required).toBeFalsy();
    for (const category of BATTERY_INFORMATION_CATEGORIES) {
      expect(askedFor('info_battery_status', category), category).toBe(true);
      expect(requiredFor('info_battery_status', category), category).toBe(false);
    }
  });

  it('shows the neutral waiting label for every field that depends on a Commission act', () => {
    const waiting = batteryTemplate.sections.flatMap((x) => x.questions).filter((x) => x.badge === 'tbd');
    expect(waiting.length).toBe(11);
    expect(en.common.tbdImplementingAct).toBe("Waiting for the Commission's rules");
  });

  it('requires the non-rechargeable mention and the minimum average duration for non-rechargeable portable batteries (Article 13(3))', () => {
    for (const id of ['non_rechargeable_label', 'minimum_average_duration']) {
      expect(requiredFor(id, 'portable_non_rechargeable'), id).toBe(true);
      expect(askedFor(id, 'portable_non_rechargeable'), id).toBe(true);
      for (const category of ['portable_rechargeable', 'sli', 'industrial_small', 'lmt']) {
        expect(askedFor(id, category), `${id} ${category}`).toBe(false);
      }
    }
  });

  it('asks for recovered materials only for SLI batteries and does not require them (Article 13(6)(c))', () => {
    for (const id of ['sli_recovered_cobalt', 'sli_recovered_lead', 'sli_recovered_lithium', 'sli_recovered_nickel']) {
      expect(askedFor(id, 'sli'), id).toBe(true);
      expect(askedFor(id, 'portable_rechargeable'), id).toBe(false);
      expect(byId(id)!.required, id).toBeFalsy();
      expect(byId(id)!.requiredWhen, id).toBeUndefined();
    }
  });

  it('keeps the due diligence report optional', () => {
    const q = byId('info_due_diligence_report')!;
    expect(q.required).toBeFalsy();
    expect(q.requiredWhen).toBeUndefined();
  });

  it('puts no restricted field on the information page', () => {
    for (const q of section('info_page').questions) expect(q.internal, q.id).toBeFalsy();
  });

  it('recognises information pages from saved data', () => {
    expect(isBatteryInformationPage({ battery_category: 'sli' })).toBe(true);
    expect(isBatteryInformationPage({ battery_category: 'lmt' })).toBe(false);
    expect(isBatteryInformationPage({})).toBe(false);
    expect(isBatteryInformationPage(null)).toBe(false);
  });
});

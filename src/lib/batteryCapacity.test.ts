import { describe, expect, it } from 'vitest';
import { pruneUnusedBatteryCapacity } from './batteryCapacity';

const base = { battery_category: 'portable_rechargeable', brand_name: 'X' };

describe('pruneUnusedBatteryCapacity', () => {
  it('drops the old Ah value when the unit is Wh', () => {
    const out = pruneUnusedBatteryCapacity({ ...base, info_capacity_unit: 'wh', info_rated_capacity_ah: 3.2, info_rated_capacity_wh: 99 });
    expect(out).not.toHaveProperty('info_rated_capacity_ah');
    expect(out.info_rated_capacity_wh).toBe(99);
  });

  it('drops the Wh value when the unit is Ah', () => {
    const out = pruneUnusedBatteryCapacity({ ...base, info_capacity_unit: 'ah', info_rated_capacity_ah: 3.2, info_rated_capacity_wh: 99 });
    expect(out).not.toHaveProperty('info_rated_capacity_wh');
    expect(out.info_rated_capacity_ah).toBe(3.2);
  });

  it('treats an empty or missing unit as Ah', () => {
    for (const unit of [undefined, null, '']) {
      const out = pruneUnusedBatteryCapacity({ ...base, info_capacity_unit: unit, info_rated_capacity_ah: 5, info_rated_capacity_wh: 50 });
      expect(out).not.toHaveProperty('info_rated_capacity_wh');
      expect(out.info_rated_capacity_ah).toBe(5);
    }
  });

  it('leaves everything else alone and does not change the input', () => {
    const input = { ...base, info_capacity_unit: 'wh', info_rated_capacity_ah: 3.2, info_rated_capacity_wh: 99, extra: 'keep' };
    const copy = JSON.parse(JSON.stringify(input));
    const out = pruneUnusedBatteryCapacity(input);
    expect(input).toEqual(copy);
    expect(out.extra).toBe('keep');
    expect(out.brand_name).toBe('X');
  });

  it('returns the same object when nothing needs removing', () => {
    const input = { ...base, info_capacity_unit: 'wh', info_rated_capacity_wh: 99 };
    expect(pruneUnusedBatteryCapacity(input)).toBe(input);
  });

  it('keeps the Ah value of an electric vehicle battery (full passport, always Ah)', () => {
    const input = { battery_category: 'electric_vehicle', rated_capacity_ah: 75, info_rated_capacity_ah: 1 };
    const out = pruneUnusedBatteryCapacity(input);
    expect(out.rated_capacity_ah).toBe(75);
  });
});

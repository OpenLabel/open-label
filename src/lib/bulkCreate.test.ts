/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { describe, expect, it, vi } from 'vitest';
import { fetchExistingKeys, toLinkRows, type ExistingKeysClient } from './bulkCreate';

function fakeClient(total: number, failAt?: number) {
  const calls: Array<{ columns: string; filters: Record<string, string>; from: number; to: number }> = [];
  const client: ExistingKeysClient = {
    from: () => ({
      select: (columns: string) => ({
        eq: (c1: string, v1: string) => ({
          eq: (c2: string, v2: string) => ({
            range: async (from: number, to: number) => {
              calls.push({ columns, filters: { [c1]: v1, [c2]: v2 }, from, to });
              if (failAt !== undefined && from >= failAt) return { data: null, error: { message: 'database down' } };
              const data = [];
              for (let i = from; i <= to && i < total; i += 1) data.push({ key: i % 7 === 0 ? ` SN-${String(i).padStart(6, '0')} ` : `SN-${String(i).padStart(6, '0')}` });
              return { data, error: null };
            },
          }),
        }),
      }),
    }),
  };
  return { client, calls };
}

describe('toLinkRows', () => {
  it('builds public addresses from the site address and the slug, in order', () => {
    const rows = toLinkRows(
      [
        { id: 'a', public_slug: 'slug-a', key: 'SN-000001' },
        { id: 'b', public_slug: 'slug-b', key: 'SN-000002' },
      ],
      'https://open-label.eu/',
    );
    expect(rows).toEqual([
      { key: 'SN-000001', url: 'https://open-label.eu/p/slug-a', passportId: 'a' },
      { key: 'SN-000002', url: 'https://open-label.eu/p/slug-b', passportId: 'b' },
    ]);
  });
});

describe('fetchExistingKeys', () => {
  it('reads only the key field of the signed-in user, in pages of 1,000', async () => {
    const { client, calls } = fakeClient(2300);
    const keys = await fetchExistingKeys(client, 'user-1', 'battery', 'battery_unique_identifier');
    expect(keys.size).toBe(2300);
    expect(calls.map((c) => [c.from, c.to])).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(calls[0].columns).toBe('key:category_data->>battery_unique_identifier');
    expect(calls[0].filters).toEqual({ user_id: 'user-1', category: 'battery' });
  });

  it('trims stored values so that padded serial numbers still match', async () => {
    const { client } = fakeClient(10);
    const keys = await fetchExistingKeys(client, 'user-1', 'battery', 'battery_unique_identifier');
    expect(keys.has('SN-000000')).toBe(true);
    expect(keys.has(' SN-000000 ')).toBe(false);
  });

  it('asks for one more page when the last page is exactly full, and stops on an empty one', async () => {
    const { client, calls } = fakeClient(1000);
    const keys = await fetchExistingKeys(client, 'user-1', 'battery', 'battery_unique_identifier');
    expect(keys.size).toBe(1000);
    expect(calls).toHaveLength(2);
  });

  it('fails loudly instead of returning a partial list when the database errors', async () => {
    const { client } = fakeClient(5000, 1000);
    await expect(fetchExistingKeys(client, 'user-1', 'battery', 'battery_unique_identifier')).rejects.toThrow('database down');
  });

  it('refuses a key field name that is not a plain identifier', async () => {
    const { client } = fakeClient(1);
    const spy = vi.spyOn(client, 'from');
    await expect(fetchExistingKeys(client, 'u', 'battery', "x'); drop table passports;--")).rejects.toThrow('Invalid key field');
    expect(spy).not.toHaveBeenCalled();
  });
});

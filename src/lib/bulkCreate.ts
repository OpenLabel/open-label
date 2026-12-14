/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

/**
 * The boundary between the bulk upload screen and the database. The screen only talks to this
 * adapter, so the way passports are stored (one shared model record, all-or-nothing creation)
 * can be added later without changing the screen.
 */

import type { PassportFormData } from '@/types/passport';
import type { LinkRow } from './bulkOutputs';

export interface BulkCreateRequest {
  /** One payload per passport to create, in file order. */
  passports: PassportFormData[];
  /** Model-level answers shared by every passport (the base passport). */
  base: Record<string, unknown>;
  /** Field that identifies one product, for example `battery_unique_identifier`. */
  keyField: string;
}

export interface CreatedPassport {
  id: string;
  public_slug: string;
  /** The serial number the passport was created for. */
  key: string;
}

export interface BulkCreateAdapter {
  /** Serial numbers that already exist in the signed-in user's account. */
  fetchExistingKeys: (keyField: string) => Promise<Set<string>>;
  /**
   * Create every passport in one all-or-nothing step: either all exist afterwards, or none do and
   * the promise rejects. Returns one entry per passport, in the order of the request.
   */
  createAll: (request: BulkCreateRequest) => Promise<CreatedPassport[]>;
}

/** Links for the label printer, in file order, from what was created. */
export function toLinkRows(created: readonly CreatedPassport[], publicBaseUrl: string): LinkRow[] {
  const base = publicBaseUrl.replace(/\/+$/, '');
  return created.map((entry) => ({ key: entry.key, url: `${base}/p/${entry.public_slug}`, passportId: entry.id }));
}

/** The smallest slice of the Supabase client that the existing-serials check needs. */
export interface ExistingKeysClient {
  from: (table: 'passports') => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        eq: (column: string, value: string) => {
          range: (from: number, to: number) => PromiseLike<{ data: Array<{ key: string | null }> | null; error: { message: string } | null }>;
        };
      };
    };
  };
}

const PAGE_SIZE = 1000;

/**
 * Serial numbers already used by this user's passports of one category. Only the one field is
 * read (not whole passports), in pages of 1,000, so 10,000 existing passports stay cheap.
 */
export async function fetchExistingKeys(
  client: ExistingKeysClient,
  userId: string,
  category: string,
  keyField: string,
): Promise<Set<string>> {
  if (!/^[a-z0-9_]+$/.test(keyField)) throw new Error('Invalid key field.');
  const keys = new Set<string>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await client
      .from('passports')
      .select(`key:category_data->>${keyField}`)
      .eq('user_id', userId)
      .eq('category', category)
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    for (const row of page) if (row.key) keys.add(row.key.trim());
    if (page.length < PAGE_SIZE) return keys;
  }
}

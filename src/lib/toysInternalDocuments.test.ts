import { beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * Runs the real get-public-passport handler with the network libraries and the database replaced by
 * in-memory fakes, so what is checked is the actual response of the actual function.
 */
describe('get-public-passport and the Toys internal documents', () => {
  const SLUG = 'b'.repeat(16);
  let handler: (req: Request) => Promise<Response>;
  let rows: Record<string, unknown>[] = [];

  beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'x' } });
    vi.doMock('https://deno.land/std@0.190.0/http/server.ts', () => ({
      serve: (h: (req: Request) => Promise<Response>) => { handler = h; },
    }));
    vi.doMock('https://deno.land/x/zod@v3.22.4/mod.ts', async () => await import('zod'));
    vi.doMock('https://esm.sh/@supabase/supabase-js@2', () => ({
      createClient: () => ({
        from: () => ({
          select: () => ({
            eq: (column: string, value: unknown) => ({
              maybeSingle: async () => ({ data: rows.find((r) => r[column] === value) ?? null, error: null }),
            }),
          }),
        }),
      }),
    }));
    // A variable path keeps the type checker out of the Deno-only imports inside the function.
    const entry = '../../supabase/functions/get-public-passport/index.ts';
    await import(/* @vite-ignore */ entry);
  });

  async function publicData(categoryData: Record<string, unknown>, category = 'toys') {
    rows = [{
      id: 'p1', name: 'Toy', description: null, category, category_data: categoryData,
      image_url: null, language: 'en', public_slug: SLUG, created_at: 't', updated_at: 't',
    }];
    const res = await handler(new Request(`https://x.test/get-public-passport?slug=${SLUG}`, {
      headers: { 'x-forwarded-for': `10.1.0.${Math.floor(Math.random() * 250)}` },
    }));
    expect(res.status).toBe(200);
    return (await res.json()).passport.category_data as Record<string, unknown>;
  }

  it('does not return the declaration of conformity or the technical documentation', async () => {
    const data = await publicData({
      product_name: 'Rocket',
      eu_doc_available: 'yes',
      eu_doc_reference: 'DOC-1',
      eu_doc_upload: 'https://x.test/storage/v1/object/public/passport-images/u/certificates/doc.pdf',
      technical_documentation_available: 'yes',
      technical_documentation_upload: 'u/internal/tech.pdf',
    });
    expect(data).not.toHaveProperty('eu_doc_upload');
    expect(data).not.toHaveProperty('technical_documentation_upload');
    expect(JSON.stringify(data)).not.toContain('doc.pdf');
    expect(JSON.stringify(data)).not.toContain('tech.pdf');
  });

  it('still returns the rest of the toy passport, including the public conformity certificate', async () => {
    const data = await publicData({
      product_name: 'Rocket',
      eu_doc_available: 'yes',
      eu_doc_reference: 'DOC-1',
      eu_doc_upload: 'u/internal/doc.pdf',
      notified_body_certificate_url: 'https://x.test/storage/v1/object/public/passport-images/u/certificates/cert.pdf',
    });
    expect(data.product_name).toBe('Rocket');
    expect(data.eu_doc_available).toBe('yes');
    expect(data.eu_doc_reference).toBe('DOC-1');
    expect(data.notified_body_certificate_url).toContain('cert.pdf');
  });

  it('still strips the Apparel documents as before', async () => {
    const data = await publicData({ product_name: 'Shirt', audit_certificate_file: 'u/internal/a.pdf' }, 'textiles');
    expect(data).not.toHaveProperty('audit_certificate_file');
    expect(data.product_name).toBe('Shirt');
  });
});

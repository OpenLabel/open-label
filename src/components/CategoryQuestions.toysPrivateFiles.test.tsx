import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';

const { upload, from, getPublicUrl } = vi.hoisted(() => {
  const upload = vi.fn().mockResolvedValue({ error: null });
  const getPublicUrl = vi.fn(() => ({ data: { publicUrl: 'https://x.test/public/file.pdf' } }));
  const from = vi.fn(() => ({ upload, getPublicUrl, remove: vi.fn(), createSignedUrl: vi.fn() }));
  return { upload, from, getPublicUrl };
});

vi.mock('@/integrations/supabase/client', () => ({ supabase: { storage: { from } } }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: Record<string, unknown> | string) => (typeof opts === 'string' ? opts : (opts?.defaultValue as string) ?? k),
    i18n: { language: 'en', changeLanguage: vi.fn() },
  }),
}));
vi.mock('@/hooks/useSiteConfig', () => ({
  useSiteConfig: () => ({ config: { ai_enabled: false }, loading: false, error: false }),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'owner-1' } }) }));

import { CategoryQuestions } from './CategoryQuestions';

const toyData = {
  eu_doc_available: 'yes',
  technical_documentation_available: 'yes',
  notified_body_involved: 'yes',
};

describe('Toys internal documents are uploaded to the private bucket', () => {
  beforeEach(() => {
    upload.mockClear();
    from.mockClear();
    getPublicUrl.mockClear();
  });

  async function uploadTo(fieldId: string) {
    const onChange = vi.fn();
    const { container } = render(<CategoryQuestions category="toys" data={toyData} onChange={onChange} />);
    const input = container.querySelector(`#file-${fieldId}`);
    if (!input) throw new Error(`Upload input ${fieldId} missing`);
    fireEvent.change(input, { target: { files: [new File(['x'], 'doc.pdf', { type: 'application/pdf' })] } });
    // The Toys form also calls onChange on mount (customs code), so look for the call that carries the upload.
    await waitFor(() => expect(onChange.mock.calls.some(([d]) => fieldId in (d as object))).toBe(true));
    return onChange.mock.calls.map(([d]) => d as Record<string, unknown>).find((d) => fieldId in d)!;
  }

  it.each(['eu_doc_upload', 'technical_documentation_upload'])('%s goes to passport-private and stores a path, not a URL', async (fieldId) => {
    const saved = await uploadTo(fieldId);
    expect(from).toHaveBeenCalledWith('passport-private');
    expect(from).not.toHaveBeenCalledWith('passport-images');
    expect(getPublicUrl).not.toHaveBeenCalled();
    expect(upload.mock.calls[0][0]).toMatch(/^owner-1\/internal\/.+\.pdf$/);
    expect(String(saved[fieldId])).toMatch(/^owner-1\/internal\//);
    expect(String(saved[fieldId])).not.toMatch(/^http/);
  });

  it('the public conformity certificate still goes to the public bucket', async () => {
    const saved = await uploadTo('notified_body_certificate_url');
    expect(from).toHaveBeenCalledWith('passport-images');
    expect(from).not.toHaveBeenCalledWith('passport-private');
    expect(String(saved.notified_body_certificate_url)).toBe('https://x.test/public/file.pdf');
  });
});

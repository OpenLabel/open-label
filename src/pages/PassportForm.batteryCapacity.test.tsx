import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'test@test.com' }, loading: false }),
  AuthProvider: ({ children }: { children: unknown }) => children,
}));

const { existingPassport, useAutoTranslateMock, updateMock, createMock } = vi.hoisted(() => ({
  existingPassport: { current: null as null | Record<string, unknown> },
  updateMock: vi.fn(),
  createMock: vi.fn(),
  useAutoTranslateMock: vi.fn(() => ({ isTranslating: false, markAsUserEdited: vi.fn(), isUserEdited: vi.fn() })),
}));

vi.mock('@/hooks/usePassports', () => ({
  usePassports: () => ({
    createPassport: { mutateAsync: createMock },
    updatePassport: { mutateAsync: updateMock },
  }),
  usePassportById: () => ({ data: existingPassport.current, isLoading: false }),
  useLatestPassportDefaults: () => ({ data: null, isLoading: false }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en', changeLanguage: vi.fn() } }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    storage: { from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    functions: { invoke: vi.fn() },
  },
}));
vi.mock('@/components/LanguageSwitcher', () => ({ LanguageSwitcher: () => <div /> }));
vi.mock('@/components/RichTextEditor', () => ({ RichTextEditor: () => <textarea data-testid="rich-editor" /> }));
vi.mock('@/components/ImageUpload', () => ({ ImageUpload: () => <div data-testid="image-upload" /> }));
vi.mock('@/components/CategoryQuestions', () => ({ CategoryQuestions: () => <div data-testid="category-questions" /> }));
vi.mock('@/components/WineFields', () => ({ WineFields: () => <div data-testid="wine-fields" /> }));
vi.mock('@/components/wine/WineAIAutofill', () => ({ WineAIAutofill: () => <div data-testid="wine-ai" /> }));
vi.mock('@/components/toys/ToyAIAutofill', () => ({ ToyAIAutofill: () => <div data-testid="toy-ai" /> }));
vi.mock('@/components/apparel/GarmentAIAutofill', () => ({ GarmentAIAutofill: () => <div data-testid="garment-ai" /> }));
vi.mock('@/components/PassportPreview', () => ({ PassportPreview: () => <div data-testid="preview" /> }));
vi.mock('@/components/CounterfeitProtection', () => ({ CounterfeitProtection: () => <div data-testid="counterfeit" /> }));
vi.mock('@/components/TranslationButton', () => ({
  TranslationButton: () => <button data-testid="translate-btn" />,
  EU_LANGUAGES: [{ code: 'en', name: 'English', nativeName: 'English' }],
}));
vi.mock('@/hooks/useAutoTranslate', () => ({ useAutoTranslate: useAutoTranslateMock }));

import PassportForm from './PassportForm';

describe('PassportForm saving a battery information page', () => {
  beforeEach(() => {
    updateMock.mockReset().mockResolvedValue({ id: 'battery-1', public_slug: 'abc' });
    createMock.mockReset();
  });

  const renderAndSave = async (categoryData: Record<string, unknown>, category = 'battery') => {
    existingPassport.current = {
      id: 'battery-1',
      name: 'Battery DPP',
      category,
      image_url: null,
      description: '',
      language: 'en',
      category_data: categoryData,
    };
    render(
      <MemoryRouter initialEntries={['/passport/battery-1/edit']}>
        <Routes>
          <Route path="/passport/:id/edit" element={<PassportForm />} />
        </Routes>
      </MemoryRouter>,
    );
    const form = document.getElementById('passport-form') as HTMLFormElement;
    fireEvent.submit(form);
    await waitFor(() => expect(updateMock).toHaveBeenCalled());
    return updateMock.mock.calls[0][0];
  };

  it('does not save the old Ah value after the unit was switched to Wh', async () => {
    const saved = await renderAndSave({
      battery_category: 'portable_rechargeable',
      info_capacity_unit: 'wh',
      info_rated_capacity_ah: 3.2,
      info_rated_capacity_wh: 99,
    });
    expect(saved.category_data).not.toHaveProperty('info_rated_capacity_ah');
    expect(saved.category_data.info_rated_capacity_wh).toBe(99);
  });

  it('does not save the Wh value when the unit is Ah', async () => {
    const saved = await renderAndSave({
      battery_category: 'sli',
      info_capacity_unit: 'ah',
      info_rated_capacity_ah: 60,
      info_rated_capacity_wh: 720,
    });
    expect(saved.category_data).not.toHaveProperty('info_rated_capacity_wh');
    expect(saved.category_data.info_rated_capacity_ah).toBe(60);
  });

  it('leaves other categories untouched', async () => {
    const saved = await renderAndSave(
      { info_rated_capacity_ah: 1, info_rated_capacity_wh: 2, info_capacity_unit: 'wh' },
      'toys',
    );
    expect(saved.category_data).toEqual({ info_rated_capacity_ah: 1, info_rated_capacity_wh: 2, info_capacity_unit: 'wh' });
  });
});

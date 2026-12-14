/*
 * Open-Label Digital Product Passport Engine
 * Copyright (C) 2026 Open-Label.eu
 *
 * Licensed under the Open-Label Public License (OLPL) v1.0.
 * See LICENSE and NOTICE files for details.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@/i18n/config';
import { GenericPublicPassport } from './GenericPublicPassport';

function renderBattery(category_data: Record<string, unknown>, lang = 'en') {
  return render(
    <MemoryRouter>
      <GenericPublicPassport
        category="battery"
        isPreview
        previewLanguage={lang}
        passport={{
          name: 'Battery passport',
          image_url: null,
          description: null,
          category_data,
          updated_at: '2026-11-09T00:00:00.000Z',
        }}
      />
    </MemoryRouter>,
  );
}

describe('Battery public passport (Regulation (EU) 2023/1542)', () => {
  it('shows public Annex XIII data', () => {
    renderBattery({ product_name: 'PowerPack 48V', rated_capacity_ah: 20, battery_chemistry: 'li_lfp' });
    expect(screen.getAllByText('PowerPack 48V').length).toBeGreaterThan(0);
    expect(screen.getByText('Rated capacity (Ah)')).toBeInTheDocument();
    expect(screen.getByText('Lithium-ion, LFP (lithium iron phosphate)')).toBeInTheDocument();
  });

  it('never renders restricted fields even if they reach the client', () => {
    renderBattery({
      product_name: 'PowerPack 48V',
      battery_detailed_composition: 'SECRET cathode recipe',
      battery_test_reports: 'SECRET test report',
      battery_state_of_health: 87,
    });
    expect(screen.queryByText('SECRET cathode recipe')).toBeNull();
    expect(screen.queryByText('SECRET test report')).toBeNull();
    expect(screen.queryByText('87')).toBeNull();
  });

  it('shows the restricted-access notice with the manufacturer contact', () => {
    renderBattery({ product_name: 'PowerPack 48V', manufacturer_email: 'passport@example.com' });
    const notice = screen.getByTestId('restricted-access-notice');
    expect(notice.textContent).toContain('passport@example.com');
    expect(notice.textContent).toContain('legitimate interest');
  });

  it('falls back to "contact the manufacturer" without an email', () => {
    renderBattery({ product_name: 'PowerPack 48V' });
    expect(screen.getByTestId('restricted-access-notice').textContent).toContain('contact the manufacturer');
  });

  it('does not show the notice for categories without restricted data', () => {
    render(
      <MemoryRouter>
        <GenericPublicPassport
          category="other"
          isPreview
          previewLanguage="en"
          passport={{ name: 'Thing', image_url: null, description: null, category_data: {}, updated_at: '2026-11-09T00:00:00.000Z' }}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('restricted-access-notice')).toBeNull();
  });

  describe('information page for batteries without a passport', () => {
    it('shows the information badge, the capacity and the label information, with no passport wording', () => {
      renderBattery({
        battery_category: 'portable_rechargeable',
        product_name: 'Phone battery 4000',
        info_rated_capacity_ah: 4,
        battery_chemistry: 'li_nmc',
        eu_declaration_of_conformity: 'https://battery.example/doc.pdf',
      });
      expect(screen.getByText(/Battery information/)).toBeInTheDocument();
      expect(screen.queryByText(/Product Passport/)).toBeNull();
      expect(screen.getByText('Rated capacity (Ah)')).toBeInTheDocument();
      expect(screen.getByText('https://battery.example/doc.pdf')).toBeInTheDocument();
    });

    it('shows the capacity in Wh when the unit is Wh, and the battery status', () => {
      renderBattery({
        battery_category: 'industrial_small',
        product_name: 'Storage module',
        info_capacity_unit: 'wh',
        info_rated_capacity_wh: 1500,
        info_rated_capacity_ah: 99,
        info_battery_status: 'remanufactured',
      });
      expect(screen.getByText('Rated capacity (Wh)')).toBeInTheDocument();
      expect(screen.getByText('1500')).toBeInTheDocument();
      expect(screen.queryByText('Rated capacity (Ah)')).toBeNull();
      expect(screen.getByText('Battery status')).toBeInTheDocument();
      expect(screen.getByText('Remanufactured')).toBeInTheDocument();
    });

    it('shows the capacity in Ah when no unit was chosen', () => {
      renderBattery({ battery_category: 'sli', product_name: 'Starter battery', info_rated_capacity_ah: 60 });
      expect(screen.getByText('Rated capacity (Ah)')).toBeInTheDocument();
      expect(screen.queryByText('Rated capacity (Wh)')).toBeNull();
    });

    it('shows the non-rechargeable mention and the minimum average duration', () => {
      renderBattery({
        battery_category: 'portable_non_rechargeable',
        product_name: 'AA battery',
        non_rechargeable_label: true,
        minimum_average_duration: '30 hours in a digital camera',
      });
      expect(screen.getByText('Marked as non-rechargeable')).toBeInTheDocument();
      expect(screen.getByText('30 hours in a digital camera')).toBeInTheDocument();
    });

    it('shows the recovered materials of an SLI battery', () => {
      renderBattery({ battery_category: 'sli', product_name: 'Starter 12V', sli_recovered_lead: 85 });
      expect(screen.getByText('Recovered lead in the active materials (%)')).toBeInTheDocument();
      expect(screen.getByText('85')).toBeInTheDocument();
    });

    it('has no restricted-access notice, because it holds no restricted data', () => {
      renderBattery({ battery_category: 'sli', product_name: 'Starter 12V', manufacturer_email: 'a@b.example' });
      expect(screen.queryByTestId('restricted-access-notice')).toBeNull();
    });

    it('hides passport-only data left over from an earlier category choice', () => {
      renderBattery({
        battery_category: 'portable_rechargeable',
        product_name: 'Phone battery 4000',
        expected_lifetime_cycles: 777,
        recycled_cobalt: 12,
        carbon_footprint_value: 99,
        battery_state_of_health: 87,
      });
      expect(screen.queryByText('777')).toBeNull();
      expect(screen.queryByText('99')).toBeNull();
      expect(screen.queryByText('87')).toBeNull();
    });
  });

  describe('passport behaviour is unchanged', () => {
    it('keeps the passport badge, the performance data and the notice for a passport category', () => {
      renderBattery({
        battery_category: 'lmt',
        product_name: 'E-bike battery',
        expected_lifetime_cycles: 1000,
        info_rated_capacity_ah: 4,
        manufacturer_email: 'passport@example.com',
      });
      expect(screen.getByText(/Product Passport/)).toBeInTheDocument();
      expect(screen.getByText('1000')).toBeInTheDocument();
      expect(screen.getByTestId('restricted-access-notice')).toBeInTheDocument();
      expect(screen.queryByText('Information for the QR code page')).toBeNull();
    });

    it('treats a battery with no category as a passport', () => {
      renderBattery({ product_name: 'Old passport', expected_lifetime_cycles: 500 });
      expect(screen.getByText('500')).toBeInTheDocument();
      expect(screen.getByTestId('restricted-access-notice')).toBeInTheDocument();
    });
  });
});

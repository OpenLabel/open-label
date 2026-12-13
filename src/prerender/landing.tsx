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

// Build-time rendering of the public landing page to static HTML, in English,
// so clients that do not run JavaScript can read what the site does.
// Used by the prerender plugin in vite.config.ts; never imported by the app.
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/i18n/config';
import { AuthContext } from '@/hooks/useAuth';
import { SiteConfigContext } from '@/hooks/useSiteConfig';
import { TooltipProvider } from '@/components/ui/tooltip';
import Index from '@/pages/Index';

const noop = async () => {};
const noError = async () => ({ error: null });

/** Signed-out visitor: the state every crawler is in. */
const signedOut = {
  user: null,
  session: null,
  loading: false,
  signUp: noError,
  signIn: noError,
  signOut: noop,
  resetPassword: noError,
};

const siteConfig = {
  config: null,
  loading: false,
  isSetupRequired: false,
  error: false,
  refetch: noop,
  saveConfig: noop,
};

/** Renders the landing page ("/") with the English strings of en.json. */
export async function renderLandingHtml(): Promise<string> {
  // A private English-only instance: the shared one follows the visitor's language.
  const english = createInstance();
  await english.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: i18n.getDataByLanguage('en') ?? {} },
    defaultNS: 'translation',
    interpolation: { escapeValue: false },
  });

  return renderToString(
    <I18nextProvider i18n={english}>
      <SiteConfigContext.Provider value={siteConfig}>
        <AuthContext.Provider value={signedOut}>
          <TooltipProvider>
            <MemoryRouter initialEntries={['/']}>
              <Index />
            </MemoryRouter>
          </TooltipProvider>
        </AuthContext.Provider>
      </SiteConfigContext.Provider>
    </I18nextProvider>,
  );
}

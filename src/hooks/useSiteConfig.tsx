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

import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface SiteConfig {
  company_name: string;
  company_address: string;
  privacy_policy_url: string;
  terms_conditions_url: string;
  ai_enabled: boolean;
  sender_email: string;
  site_url: string;
  setup_complete: boolean;
  admin_user_id: string;
  admin_leaderboard_token: string;
}

interface SiteConfigContextType {
  config: SiteConfig | null;
  loading: boolean;
  isSetupRequired: boolean;
  error: boolean;
  refetch: () => Promise<void>;
  saveConfig: (config: Partial<SiteConfig>) => Promise<void>;
}

const defaultConfig: SiteConfig = {
  company_name: '',
  company_address: '',
  privacy_policy_url: '',
  terms_conditions_url: '',
  ai_enabled: true,
  sender_email: '',
  site_url: '',
  setup_complete: false,
  admin_user_id: '',
  admin_leaderboard_token: '',
};

export const SiteConfigContext = createContext<SiteConfigContextType | null>(null);

export function SiteConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchConfig = async () => {
    try {
      const { data, error } = await supabase
        .from('site_config')
        .select('key, value');

      if (error) throw error;

      if (!data || data.length === 0) {
        // No config exists yet - setup required
        setConfig(defaultConfig);
        setError(false);
        setLoading(false);
        return;
      }

      // Convert array of key-value pairs to object
      const configObj: Record<string, string> = {};
      data.forEach((row: { key: string; value: string | null }) => {
        configObj[row.key] = row.value || '';
      });

      setConfig({
        company_name: configObj.company_name || '',
        company_address: configObj.company_address || '',
        privacy_policy_url: configObj.privacy_policy_url || '',
        terms_conditions_url: configObj.terms_conditions_url || '',
        ai_enabled: configObj.ai_enabled !== 'false', // Default to true
        sender_email: configObj.sender_email || '',
        site_url: configObj.site_url || '',
        setup_complete: configObj.setup_complete === 'true',
        admin_user_id: configObj.admin_user_id || '',
        admin_leaderboard_token: configObj.admin_leaderboard_token || '',
      });
      setError(false);
    } catch (err) {
      console.error('Error fetching site config:', err);
      // BUG-12: keep prior config on fetch error; do NOT force setup mode.
      setError(true);
      setConfig((prev) => prev ?? defaultConfig);
    } finally {
      setLoading(false);
    }
  };

  const saveConfig = async (newConfig: Partial<SiteConfig>) => {
    const entries = Object.entries(newConfig).map(([key, value]) => ({
      key,
      value: String(value),
    }));

    for (const entry of entries) {
      const { error } = await supabase
        .from('site_config')
        .upsert(
          { key: entry.key, value: entry.value },
          { onConflict: 'key' }
        );

      if (error) throw error;
    }

    await fetchConfig();
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  // BUG-12: if fetch errored, don't route the user into setup wizard.
  const isSetupRequired = !loading && !error && config !== null && !config.setup_complete;

  return (
    <SiteConfigContext.Provider
      value={{
        config,
        loading,
        isSetupRequired,
        error,
        refetch: fetchConfig,
        saveConfig,
      }}
    >
      {children}
    </SiteConfigContext.Provider>
  );
}

export function useSiteConfig() {
  const context = useContext(SiteConfigContext);
  if (!context) {
    throw new Error('useSiteConfig must be used within a SiteConfigProvider');
  }
  return context;
}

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

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

import { resolvePublicPassportHistory } from "../_shared/publicPassportHistoryResolver.ts";
import { createEphemeralRateLimiter } from "../_shared/ephemeralRateLimiter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Input validation - slug must be 8, 16, or 32 hex characters (BUG-11: allow legacy 8-char slugs)
const SlugSchema = z.object({
  slug: z.string()
    .regex(/^[a-f0-9]{8}$|^[a-f0-9]{16}$|^[a-f0-9]{32}$/, "Invalid passport identifier"),
  version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
  history_before: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
});

// Security-only rate state expires automatically and contains no raw IP addresses.
const rateLimiter = createEphemeralRateLimiter();

// Internal fields stripped from the public response: Apparel (textiles) internal
// documents, Toys internal documents (declaration of conformity and technical
// documentation) and the restricted battery passport data.
// Kept in sync with src/templates/* by src/lib/internalFieldIds.test.ts.
const INTERNAL_FIELD_IDS = [
  "audit_certificate_file",
  "lca_report_file",
  "test_report_file",
  "claims_evidence_file",
  // Toys internal documents (kept for the manufacturer and market surveillance,
  // never shown on the public passport).
  "eu_doc_upload",
  "technical_documentation_upload",
  // Battery passport data reserved to persons with a legitimate interest and to
  // authorities (Regulation (EU) 2023/1542, Annex XIII points 2 to 4).
  "battery_detailed_composition",
  "battery_spare_parts",
  "battery_dismantling_information",
  "battery_safety_measures",
  "battery_test_reports",
  "battery_status",
  "battery_state_of_health",
  "battery_state_of_health_date",
  "battery_usage_information",
  "battery_status_change_values",
];

// Internal fields in OTHER categories that are still returned in the public response
// pending a decision from the project owner. Currently none: add a field here only
// after that decision, never silently. Kept in sync with src/templates/* by
// src/lib/internalFieldIds.test.ts.
const OUT_OF_SCOPE_INTERNAL_FIELD_IDS = [] as string[];

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { "Content-Type": "application/json", Allow: "GET, POST, OPTIONS", ...corsHeaders },
    });
  }

  try {
    // Get client IP for rate limiting
    const clientIP = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() 
      || req.headers.get("cf-connecting-ip") 
      || "unknown";
    
    if (!await rateLimiter.check(clientIP)) {
      return new Response(
        JSON.stringify({ error: "Too many requests. Please try again later." }),
        { status: 429, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Parse and validate input
    let body: unknown;
    try {
      if (req.method === "GET") {
        const params = new URL(req.url).searchParams;
        const positiveInteger = (key: string) => {
          const value = params.get(key);
          return value === null ? undefined : /^[1-9][0-9]*$/.test(value) ? Number(value) : NaN;
        };
        body = { slug: params.get("slug"), version: positiveInteger("version"), history_before: positiveInteger("history_before") };
      } else {
        body = await req.json();
      }
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid request" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const parseResult = SlugSchema.safeParse(body);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({ error: "Invalid passport identifier" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const { slug } = parseResult.data;

    // Use service role to bypass RLS and fetch the specific passport
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch only the specific passport by exact slug match
    // Only return public fields (exclude user_id)
    const { data: livePassport, error } = await supabase
      .from("passports")
      .select("id, name, description, category, category_data, image_url, language, public_slug, created_at, updated_at")
      .eq("public_slug", slug)
      .maybeSingle();

    if (error) {
      console.error("Public passport database lookup failed");
      return new Response(
        JSON.stringify({ error: "Failed to fetch passport" }),
        { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const passport = await resolvePublicPassportHistory(livePassport, parseResult.data, {
      async getArchive(publicSlug) {
        const { data, error } = await supabase.from("car_cleaning_passport_archives")
          .select("passport_id, product_identifier, public_slug, latest_version, retained_until, withdrawn_at")
          .eq("public_slug", publicSlug).maybeSingle();
        if (error) throw new Error("Retained passport lookup failed");
        return data;
      },
      async getVersion(passportId, version) {
        const { data, error } = await supabase.from("car_cleaning_passport_versions")
          .select("snapshot").eq("passport_id", passportId).eq("version", version).maybeSingle();
        if (error) throw new Error("Retained passport version lookup failed");
        return data;
      },
      async getIndex(passportId, before, limit) {
        let query = supabase.from("car_cleaning_passport_versions")
          .select("version, recorded_at").eq("passport_id", passportId)
          .order("version", { ascending: false }).limit(limit);
        if (before !== undefined) query = query.lt("version", before);
        const { data, error } = await query;
        if (error) throw new Error("Retained passport index lookup failed");
        return data ?? [];
      },
    });
    if (!passport) {
      return new Response(
        JSON.stringify({ error: "Passport or requested version not found" }),
        { status: 404, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Never expose internal-only fields (audit/test/LCA reports, DoC uploads, ...)
    const rawCategoryData = passport.category_data;
    if (rawCategoryData && typeof rawCategoryData === "object" && !Array.isArray(rawCategoryData)) {
      const filtered = { ...(rawCategoryData as Record<string, unknown>) };
      for (const key of INTERNAL_FIELD_IDS) {
        delete filtered[key];
      }
      passport.category_data = filtered;
    }

    return new Response(
      JSON.stringify({ passport }),
      { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...corsHeaders } }
    );
  } catch {
    console.error("Public passport request failed");
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
});

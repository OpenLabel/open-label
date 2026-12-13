export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      api_usage: {
        Row: {
          call_count: number
          created_at: string
          function_name: string
          id: string
          month_year: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          call_count?: number
          created_at?: string
          function_name: string
          id?: string
          month_year: string
          updated_at?: string
          user_id: string
        }
        Update: {
          call_count?: number
          created_at?: string
          function_name?: string
          id?: string
          month_year?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      car_cleaning_passport_archives: {
        Row: {
          archive_id: string
          created_at: string
          guarded_model_definition: Json | null
          latest_version: number
          passport_id: string
          product_identifier: string
          public_slug: string
          retained_until: string
          user_id: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          archive_id?: string
          created_at?: string
          guarded_model_definition?: Json | null
          latest_version?: number
          passport_id: string
          product_identifier?: never
          public_slug: string
          retained_until: string
          user_id: string
          withdrawn_at?: string | null
        }
        Update: {
          archive_id?: string
          created_at?: string
          guarded_model_definition?: Json | null
          latest_version?: number
          passport_id?: string
          product_identifier?: never
          public_slug?: string
          retained_until?: string
          user_id?: string
          withdrawn_at?: string | null
        }
        Relationships: []
      }
      car_cleaning_passport_versions: {
        Row: {
          passport_id: string
          recorded_at: string
          snapshot: NonNullable<Json>
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          passport_id: string
          recorded_at: string
          snapshot: NonNullable<Json>
          user_id: string
          version: number
        }
        Update: {
          passport_id?: string
          recorded_at?: string
          snapshot?: NonNullable<Json>
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      counterfeit_lead_deliveries: {
        Row: {
          created_at: string
          email_claim: string | null
          email_claimed_at: string | null
          email_sent_at: string | null
          email_status: string
          passport_id: string
          requested_at: string
          slack_claim: string | null
          slack_claimed_at: string | null
          slack_sent_at: string | null
          slack_status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email_claim?: string | null
          email_claimed_at?: string | null
          email_sent_at?: string | null
          email_status?: string
          passport_id: string
          requested_at?: string
          slack_claim?: string | null
          slack_claimed_at?: string | null
          slack_sent_at?: string | null
          slack_status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email_claim?: string | null
          email_claimed_at?: string | null
          email_sent_at?: string | null
          email_status?: string
          passport_id?: string
          requested_at?: string
          slack_claim?: string | null
          slack_claimed_at?: string | null
          slack_sent_at?: string | null
          slack_status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      passports: {
        Row: {
          category: Database["public"]["Enums"]["product_category"]
          category_data: Json | null
          created_at: string
          description: string | null
          display_order: number | null
          id: string
          image_url: string | null
          language: string
          name: string
          public_slug: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["product_category"]
          category_data?: Json | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string | null
          language?: string
          name: string
          public_slug?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: Database["public"]["Enums"]["product_category"]
          category_data?: Json | null
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string | null
          language?: string
          name?: string
          public_slug?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          company_name: string | null
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_name?: string | null
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          company_name?: string | null
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          created_at: string
          id: string
          referral_code: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          referral_code: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          referral_code?: string
          user_id?: string
        }
        Relationships: []
      }
      site_config: {
        Row: {
          created_at: string
          id: string
          key: string
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key: string
          updated_at?: string
          value?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          updated_at?: string
          value?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      car_cleaning_model_definition: { Args: { data: Json }; Returns: Json }
      car_cleaning_retention_floor: {
        Args: { data: Json; saved_at: string }
        Returns: string
      }
      claim_counterfeit_lead_delivery: {
        Args: {
          p_channel: string
          p_passport_id: string
          p_stale?: string
          p_user_id: string
        }
        Returns: Json
      }
      claim_counterfeit_slack_lead: {
        Args: { p_passport_id: string; p_stale?: string; p_user_id: string }
        Returns: Json
      }
      finish_counterfeit_lead_delivery: {
        Args: {
          p_channel: string
          p_ok: boolean
          p_passport_id: string
          p_token: string
        }
        Returns: boolean
      }
      finish_counterfeit_slack_lead: {
        Args: { p_ok: boolean; p_passport_id: string; p_token: string }
        Returns: boolean
      }
      increment_api_usage: {
        Args: { p_function_name: string; p_limit?: number; p_user_id: string }
        Returns: Json
      }
      is_site_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      reorder_passports: { Args: { p_ids: string[] }; Returns: undefined }
    }
    Enums: {
      product_category:
        | "wine"
        | "battery"
        | "textiles"
        | "other"
        | "construction"
        | "electronics"
        | "iron_steel"
        | "aluminum"
        | "toys"
        | "cosmetics"
        | "furniture"
        | "tires"
        | "detergents"
        | "car_cleaning"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      product_category: [
        "wine",
        "battery",
        "textiles",
        "other",
        "construction",
        "electronics",
        "iron_steel",
        "aluminum",
        "toys",
        "cosmetics",
        "furniture",
        "tires",
        "detergents",
        "car_cleaning",
      ],
    },
  },
} as const

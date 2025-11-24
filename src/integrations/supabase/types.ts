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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      cart_items: {
        Row: {
          created_at: string | null
          id: string
          price_amount: number
          price_currency: string | null
          product_data: Json
          product_title: string
          quantity: number | null
          shopify_product_id: string
          shopify_variant_id: string
          updated_at: string | null
          user_id: string
          variant_sku: string | null
          variant_title: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          price_amount: number
          price_currency?: string | null
          product_data: Json
          product_title: string
          quantity?: number | null
          shopify_product_id: string
          shopify_variant_id: string
          updated_at?: string | null
          user_id: string
          variant_sku?: string | null
          variant_title?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          price_amount?: number
          price_currency?: string | null
          product_data?: Json
          product_title?: string
          quantity?: number | null
          shopify_product_id?: string
          shopify_variant_id?: string
          updated_at?: string | null
          user_id?: string
          variant_sku?: string | null
          variant_title?: string | null
        }
        Relationships: []
      }
      email_verification_otps: {
        Row: {
          attempts: number
          created_at: string
          expires_at: string
          id: string
          max_attempts: number
          otp_code: string
          user_id: string
          verified_at: string | null
        }
        Insert: {
          attempts?: number
          created_at?: string
          expires_at?: string
          id?: string
          max_attempts?: number
          otp_code: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          expires_at?: string
          id?: string
          max_attempts?: number
          otp_code?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      esim_profiles: {
        Row: {
          activated_at: string | null
          created_at: string | null
          data_amount: number
          data_remaining_bytes: number | null
          data_unit: string
          display_id: string | null
          duration_amount: number
          duration_unit: string
          expires_at: string | null
          iccid: string
          id: string
          ios_activation_code: string | null
          last_synced_at: string | null
          lpa_string: string
          order_id: string
          price_amount: number | null
          price_currency: string | null
          product_code: string
          product_image_url: string | null
          product_title: string
          purchased_at: string
          qr_code_url: string | null
          region: string
          region_code: string | null
          smdp_address: string | null
          status: string
          updated_at: string | null
          usage_data: Json | null
          user_id: string
        }
        Insert: {
          activated_at?: string | null
          created_at?: string | null
          data_amount: number
          data_remaining_bytes?: number | null
          data_unit: string
          display_id?: string | null
          duration_amount: number
          duration_unit: string
          expires_at?: string | null
          iccid: string
          id?: string
          ios_activation_code?: string | null
          last_synced_at?: string | null
          lpa_string: string
          order_id: string
          price_amount?: number | null
          price_currency?: string | null
          product_code: string
          product_image_url?: string | null
          product_title: string
          purchased_at?: string
          qr_code_url?: string | null
          region: string
          region_code?: string | null
          smdp_address?: string | null
          status?: string
          updated_at?: string | null
          usage_data?: Json | null
          user_id: string
        }
        Update: {
          activated_at?: string | null
          created_at?: string | null
          data_amount?: number
          data_remaining_bytes?: number | null
          data_unit?: string
          display_id?: string | null
          duration_amount?: number
          duration_unit?: string
          expires_at?: string | null
          iccid?: string
          id?: string
          ios_activation_code?: string | null
          last_synced_at?: string | null
          lpa_string?: string
          order_id?: string
          price_amount?: number | null
          price_currency?: string | null
          product_code?: string
          product_image_url?: string | null
          product_title?: string
          purchased_at?: string
          qr_code_url?: string | null
          region?: string
          region_code?: string | null
          smdp_address?: string | null
          status?: string
          updated_at?: string | null
          usage_data?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "esim_profiles_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      esim_shares: {
        Row: {
          access_count: number | null
          created_at: string | null
          esim_profile_id: string
          expires_at: string | null
          id: string
          last_accessed_at: string | null
          share_token: string
        }
        Insert: {
          access_count?: number | null
          created_at?: string | null
          esim_profile_id: string
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          share_token?: string
        }
        Update: {
          access_count?: number | null
          created_at?: string | null
          esim_profile_id?: string
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          share_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "esim_shares_esim_profile_id_fkey"
            columns: ["esim_profile_id"]
            isOneToOne: false
            referencedRelation: "esim_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string | null
          currency: string | null
          customer_email: string
          customer_name: string | null
          esim_activation_codes: Json | null
          esim_qr_codes: Json | null
          estimated_fulfillment_time: string | null
          fulfillment_attempts: number | null
          fulfillment_completed_at: string | null
          fulfillment_status: string | null
          id: string
          idempotency_key: string | null
          items: Json
          last_fulfillment_error: string | null
          last_manual_check_at: string | null
          migrated_to_profiles: boolean | null
          refund_id: string | null
          refunded_at: string | null
          roam_items_status: Json | null
          roam_order_id: string | null
          roam_status: string | null
          roam_transaction_ref: string | null
          shopify_checkout_id: string | null
          shopify_order_id: string | null
          shopify_order_number: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          total_amount: number
          tracking_number: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          currency?: string | null
          customer_email: string
          customer_name?: string | null
          esim_activation_codes?: Json | null
          esim_qr_codes?: Json | null
          estimated_fulfillment_time?: string | null
          fulfillment_attempts?: number | null
          fulfillment_completed_at?: string | null
          fulfillment_status?: string | null
          id?: string
          idempotency_key?: string | null
          items: Json
          last_fulfillment_error?: string | null
          last_manual_check_at?: string | null
          migrated_to_profiles?: boolean | null
          refund_id?: string | null
          refunded_at?: string | null
          roam_items_status?: Json | null
          roam_order_id?: string | null
          roam_status?: string | null
          roam_transaction_ref?: string | null
          shopify_checkout_id?: string | null
          shopify_order_id?: string | null
          shopify_order_number?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          total_amount: number
          tracking_number?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          currency?: string | null
          customer_email?: string
          customer_name?: string | null
          esim_activation_codes?: Json | null
          esim_qr_codes?: Json | null
          estimated_fulfillment_time?: string | null
          fulfillment_attempts?: number | null
          fulfillment_completed_at?: string | null
          fulfillment_status?: string | null
          id?: string
          idempotency_key?: string | null
          items?: Json
          last_fulfillment_error?: string | null
          last_manual_check_at?: string | null
          migrated_to_profiles?: boolean | null
          refund_id?: string | null
          refunded_at?: string | null
          roam_items_status?: Json | null
          roam_order_id?: string | null
          roam_status?: string | null
          roam_transaction_ref?: string | null
          shopify_checkout_id?: string | null
          shopify_order_id?: string | null
          shopify_order_number?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          total_amount?: number
          tracking_number?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          phone: string | null
          product_updates_enabled: boolean | null
          promo_emails_enabled: boolean | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          email: string
          full_name?: string | null
          id: string
          phone?: string | null
          product_updates_enabled?: boolean | null
          promo_emails_enabled?: boolean | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          phone?: string | null
          product_updates_enabled?: boolean | null
          promo_emails_enabled?: boolean | null
          updated_at?: string | null
        }
        Relationships: []
      }
      shopify_carts: {
        Row: {
          created_at: string | null
          id: string
          shopify_cart_id: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          shopify_cart_id: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          shopify_cart_id?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cleanup_expired_otps: { Args: never; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
      order_status:
        | "pending"
        | "processing"
        | "completed"
        | "failed"
        | "refunded"
        | "cancelled"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: ["admin", "user"],
      order_status: [
        "pending",
        "processing",
        "completed",
        "failed",
        "refunded",
        "cancelled",
      ],
    },
  },
} as const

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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      claims: {
        Row: {
          item_id: string
          member_id: string
          session_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          item_id: string
          member_id: string
          session_id: string
          value: string
        }
        Update: {
          item_id?: string
          member_id?: string
          session_id?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "claims_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claims_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "claims_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      connections: {
        Row: {
          created_at: string | null
          friend_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          friend_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          friend_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      items: {
        Row: {
          apply_discount: boolean | null
          apply_sc: boolean | null
          discount_type: string | null
          discount_value: number | null
          id: string
          name: string
          price: number
          qty: number
          session_id: string
          tax_preset_id: string | null
        }
        ComputedFields: never
        Insert: {
          apply_discount?: boolean | null
          apply_sc?: boolean | null
          discount_type?: string | null
          discount_value?: number | null
          id?: string
          name: string
          price: number
          qty: number
          session_id: string
          tax_preset_id?: string | null
        }
        Update: {
          apply_discount?: boolean | null
          apply_sc?: boolean | null
          discount_type?: string | null
          discount_value?: number | null
          id?: string
          name?: string
          price?: number
          qty?: number
          session_id?: string
          tax_preset_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "items_tax_preset_id_fkey"
            columns: ["tax_preset_id"]
            isOneToOne: false
            referencedRelation: "tax_presets"
            referencedColumns: ["id"]
          },
        ]
      }
      ledger: {
        Row: {
          amount: number
          created_at: string | null
          creditor_fallback_name: string | null
          creditor_id: string | null
          debtor_fallback_name: string | null
          debtor_id: string | null
          id: string
          session_id: string
          settled: boolean | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          creditor_fallback_name?: string | null
          creditor_id?: string | null
          debtor_fallback_name?: string | null
          debtor_id?: string | null
          id?: string
          session_id: string
          settled?: boolean | null
        }
        Update: {
          amount?: number
          created_at?: string | null
          creditor_fallback_name?: string | null
          creditor_id?: string | null
          debtor_fallback_name?: string | null
          debtor_id?: string | null
          id?: string
          session_id?: string
          settled?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_creditor_id_fkey"
            columns: ["creditor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          id: string
          name: string
          paid_amount: number | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          paid_amount?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          id?: string
          name?: string
          paid_amount?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "members_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          amount_paise: number
          currency: string
          event_type: string
          id: string
          plan_id: string
          processed_at: string
          provider: string
          provider_order_id: string | null
          provider_payment_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          currency?: string
          event_type: string
          id?: string
          plan_id: string
          processed_at?: string
          provider?: string
          provider_order_id?: string | null
          provider_payment_id: string
          user_id?: string | null
        }
        Update: {
          amount_paise?: number
          currency?: string
          event_type?: string
          id?: string
          plan_id?: string
          processed_at?: string
          provider?: string
          provider_order_id?: string | null
          provider_payment_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_attempt_logs: {
        Row: {
          failed_count: number
          last_attempt_at: string
          locked_until: string | null
          target_id: string
          target_kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          failed_count?: number
          last_attempt_at?: string
          locked_until?: string | null
          target_id: string
          target_kind: string
          user_id: string
        }
        Update: {
          failed_count?: number
          last_attempt_at?: string
          locked_until?: string | null
          target_id?: string
          target_kind?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          ai_scans_used: number | null
          avatar_url: string | null
          created_at: string | null
          email: string | null
          id: string
          invite_token: string
          last_scan_reset: string | null
          name: string | null
          phone: string | null
          pro_expires_at: string | null
          updated_at: string | null
          upi_id: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          ai_scans_used?: number | null
          avatar_url?: string | null
          created_at?: string | null
          email?: string | null
          id: string
          invite_token?: string
          last_scan_reset?: string | null
          name?: string | null
          phone?: string | null
          pro_expires_at?: string | null
          updated_at?: string | null
          upi_id?: string | null
          username?: string | null
        }
        Update: {
          ai_scans_used?: number | null
          avatar_url?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          invite_token?: string
          last_scan_reset?: string | null
          name?: string | null
          phone?: string | null
          pro_expires_at?: string | null
          updated_at?: string | null
          upi_id?: string | null
          username?: string | null
        }
        Relationships: []
      }
      saved_squads: {
        Row: {
          created_at: string
          id: string
          members: NonNullable<Json>
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          members?: NonNullable<Json>
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          members?: NonNullable<Json>
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      session_participants: {
        Row: {
          joined_at: string
          role: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          role?: string
          session_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          role?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_secrets: {
        Row: {
          pin: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          pin: string
          session_id: string
        }
        Update: {
          pin?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_secrets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          created_at: string | null
          discount_mode: string | null
          discount_type: string | null
          discount_value: number | null
          expense_at: string
          expense_category: string | null
          host_id: string | null
          id: string
          is_sc_applicable: boolean | null
          name: string | null
          post_tax_discount_type: string | null
          post_tax_discount_value: number | null
          round_off_override: number | null
          sc_tax_preset_id: string | null
          service_charge_rate: number | null
          session_kind: string
          status: string | null
          trip_id: string | null
          venue_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          discount_mode?: string | null
          discount_type?: string | null
          discount_value?: number | null
          expense_at?: string
          expense_category?: string | null
          host_id?: string | null
          id: string
          is_sc_applicable?: boolean | null
          name?: string | null
          post_tax_discount_type?: string | null
          post_tax_discount_value?: number | null
          round_off_override?: number | null
          sc_tax_preset_id?: string | null
          service_charge_rate?: number | null
          session_kind?: string
          status?: string | null
          trip_id?: string | null
          venue_name?: string | null
        }
        Update: {
          created_at?: string | null
          discount_mode?: string | null
          discount_type?: string | null
          discount_value?: number | null
          expense_at?: string
          expense_category?: string | null
          host_id?: string | null
          id?: string
          is_sc_applicable?: boolean | null
          name?: string | null
          post_tax_discount_type?: string | null
          post_tax_discount_value?: number | null
          round_off_override?: number | null
          sc_tax_preset_id?: string | null
          service_charge_rate?: number | null
          session_kind?: string
          status?: string | null
          trip_id?: string | null
          venue_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_presets: {
        Row: {
          id: string
          name: string
          rate: number
          session_id: string
          split: boolean | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          rate: number
          session_id: string
          split?: boolean | null
        }
        Update: {
          id?: string
          name?: string
          rate?: number
          session_id?: string
          split?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_presets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_members: {
        Row: {
          created_at: string
          id: string
          name: string
          trip_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          trip_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          trip_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_participants: {
        Row: {
          joined_at: string
          role: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          role?: string
          trip_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          role?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_participants_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_secrets: {
        Row: {
          pin: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          pin: string
          trip_id: string
        }
        Update: {
          pin?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_secrets_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          created_at: string
          end_date: string | null
          grouping_mode: string
          host_id: string | null
          id: string
          name: string
          start_date: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          grouping_mode?: string
          host_id?: string | null
          id: string
          name: string
          start_date?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          grouping_mode?: string
          host_id?: string | null
          id?: string
          name?: string
          start_date?: string | null
          status?: string
        }
        Relationships: []
      }
      venues: {
        Row: {
          id: string
          last_updated_at: string | null
          name: string
          normalized_name: string
          service_charge_rate: number | null
          tax_presets: Json | null
          times_used: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_updated_at?: string | null
          name: string
          normalized_name: string
          service_charge_rate?: number | null
          tax_presets?: Json | null
          times_used?: number | null
        }
        Update: {
          id?: string
          last_updated_at?: string | null
          name?: string
          normalized_name?: string
          service_charge_rate?: number | null
          tax_presets?: Json | null
          times_used?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      global_ledger: {
        Row: {
          creditor_id: string | null
          creditor_name: string | null
          debtor_id: string | null
          debtor_name: string | null
          total_owed: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ledger_creditor_id_fkey"
            columns: ["creditor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_debtor_id_fkey"
            columns: ["debtor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_analytics: {
        Row: {
          total_spent: number | null
          user_id: string | null
          venue_name: string | null
          visits: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_trip_quick_expense: {
        Args: {
          p_category?: string
          p_expense_at?: string
          p_payers?: Json
          p_session_id: string
          p_shares?: Json
          p_title: string
          p_trip_id: string
        }
        Returns: undefined
      }
      cancel_friend_request: {
        Args: { p_target_user_id: string }
        Returns: undefined
      }
      check_username_available: {
        Args: { p_username: string }
        Returns: boolean
      }
      connect_via_invite_qr: {
        Args: { p_friend_id: string; p_token: string }
        Returns: string
      }
      consume_ai_scan_quota: {
        Args: {
          p_monthly_limit?: number
          p_pro_fair_use_limit?: number
          p_user_id: string
        }
        Returns: {
          allowed: boolean
          is_pro: boolean
          scans_used: number
        }[]
      }
      create_session_room: {
        Args: {
          p_id: string
          p_name?: string
          p_pin: string
          p_trip_id?: string
        }
        Returns: undefined
      }
      create_trip_workspace: {
        Args: {
          p_end_date?: string
          p_grouping_mode?: string
          p_id: string
          p_members?: Json
          p_name: string
          p_pin: string
          p_start_date?: string
        }
        Returns: undefined
      }
      delete_user_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      get_friend_dossier: { Args: { p_friend_id: string }; Returns: Json }
      get_host_session_pin: { Args: { p_session_id: string }; Returns: string }
      get_personal_insights: { Args: { p_days?: number }; Returns: Json }
      get_profile_display_name: { Args: { p_user_id: string }; Returns: string }
      get_related_profiles: {
        Args: { p_user_ids: string[] }
        Returns: {
          avatar_url: string
          id: string
          name: string
          upi_id: string
        }[]
      }
      get_social_graph: { Args: Record<PropertyKey, never>; Returns: Json }
      get_trip_host_pin: { Args: { p_trip_id: string }; Returns: string }
      import_splitwise_balances: {
        Args: { p_entries: Json; p_session_id: string }
        Returns: number
      }
      is_session_host: { Args: { p_session_id: string }; Returns: boolean }
      is_session_participant: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      is_trip_host: { Args: { p_trip_id: string }; Returns: boolean }
      is_trip_participant: { Args: { p_trip_id: string }; Returns: boolean }
      join_session_with_pin: {
        Args: { p_pin?: string; p_session_id: string }
        Returns: boolean
      }
      join_trip_with_pin: {
        Args: { p_pin?: string; p_trip_id: string }
        Returns: boolean
      }
      link_session_to_trip: {
        Args: { p_session_id: string; p_trip_id?: string }
        Returns: undefined
      }
      lookup_user_by_handle: {
        Args: { p_handle: string }
        Returns: {
          avatar_url: string
          id: string
          name: string
          relation_status: string
          username: string
        }[]
      }
      parse_claim_qty: { Args: { p_val: string }; Returns: number }
      prune_stale_data: { Args: Record<PropertyKey, never>; Returns: undefined }
      refund_ai_scan_quota: { Args: { p_user_id: string }; Returns: undefined }
      replace_session_ledger: {
        Args: { p_entries: Json; p_session_id: string }
        Returns: {
          amount: number
          created_at: string | null
          creditor_fallback_name: string | null
          creditor_id: string | null
          debtor_fallback_name: string | null
          debtor_id: string | null
          id: string
          session_id: string
          settled: boolean | null
        }[]
        SetofOptions: {
          from: "*"
          to: "ledger"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      replace_session_tax_presets: {
        Args: { p_presets: Json; p_session_id: string }
        Returns: undefined
      }
      respond_friend_request: {
        Args: { p_accept: boolean; p_requester_id: string }
        Returns: string
      }
      rotate_invite_token: { Args: Record<PropertyKey, never>; Returns: string }
      search_venue_items: {
        Args: { p_search_term: string; p_venue_name: string }
        Returns: {
          name: string
          price: number
        }[]
      }
      search_venues: {
        Args: { search_term: string }
        Returns: {
          id: string
          name: string
          service_charge_rate: number
          similarity: number
          tax_presets: Json
        }[]
      }
      send_friend_request: {
        Args: { p_target_user_id: string }
        Returns: string
      }
      settle_trip_ledger: {
        Args: {
          p_party_a_id?: string
          p_party_a_name?: string
          p_party_b_id?: string
          p_party_b_name?: string
          p_trip_id: string
        }
        Returns: number
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      toggle_item_claim: {
        Args: { p_item_id: string; p_member_id?: string; p_session_id: string }
        Returns: {
          item_id: string
          member_id: string
          session_id: string
          value: string
        }[]
        SetofOptions: {
          from: "*"
          to: "claims"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      unlock_session_room: {
        Args: { p_session_id: string }
        Returns: undefined
      }
      verify_session_pin: {
        Args: { p_pin: string; p_session_id: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const

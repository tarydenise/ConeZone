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
      assignments: {
        Row: {
          checked_in_at: string | null
          checked_out_at: string | null
          created_at: string
          id: number
          is_job_supervisor: boolean
          job_id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string | null
          checked_out_at?: string | null
          created_at?: string
          id?: never
          is_job_supervisor?: boolean
          job_id: number
          user_id: string
        }
        Update: {
          checked_in_at?: string | null
          checked_out_at?: string | null
          created_at?: string
          id?: never
          is_job_supervisor?: boolean
          job_id?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          address: string
          client_name: string | null
          created_at: string
          created_by: string
          date: string
          end_time: string
          id: number
          notes: string | null
          start_time: string
          status: string
          title: string
          updated_at: string
          workers_needed: number
        }
        ComputedFields: never
        Insert: {
          address: string
          client_name?: string | null
          created_at?: string
          created_by?: string
          date: string
          end_time: string
          id?: never
          notes?: string | null
          start_time: string
          status?: string
          title: string
          updated_at?: string
          workers_needed?: number
        }
        Update: {
          address?: string
          client_name?: string | null
          created_at?: string
          created_by?: string
          date?: string
          end_time?: string
          id?: never
          notes?: string | null
          start_time?: string
          status?: string
          title?: string
          updated_at?: string
          workers_needed?: number
        }
        Relationships: [
          {
            foreignKeyName: "jobs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          author_id: string
          body: string
          created_at: string
          edited_at: string | null
          id: number
          is_announcement: boolean
          job_id: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: never
          is_announcement?: boolean
          job_id?: number | null
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: never
          is_announcement?: boolean
          job_id?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          is_active?: boolean
          name: string
          role?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          role?: string
        }
        Relationships: []
      }
      profile_details: {
        Row: {
          certifications: string | null
          phone: string | null
          user_id: string
        }
        Insert: {
          certifications?: string | null
          phone?: string | null
          user_id: string
        }
        Update: {
          certifications?: string | null
          phone?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_details_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      assign_workers: {
        Args: {
          p_job_id: number
          p_supervisor_id?: string
          p_user_ids: string[]
        }
        Returns: undefined
      }
      check_in: { Args: { p_job_id: number }; Returns: string }
      check_in_problem: {
        Args: {
          p_date: string
          p_end: string
          p_now: string
          p_start: string
          p_status: string
        }
        Returns: string
      }
      check_out: { Args: { p_job_id: number }; Returns: string }
      company_time_zone: { Args: Record<PropertyKey, never>; Returns: string }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_job_member: { Args: { p_job_id: number }; Returns: boolean }
      is_office: { Args: Record<PropertyKey, never>; Returns: boolean }
      job_check_ins: {
        Args: { p_job_id: number }
        Returns: {
          checked_in_at: string
          checked_out_at: string
          user_id: string
        }[]
      }
      list_announcements: {
        Args: {
          p_before_created_at?: string
          p_before_id?: number
          p_limit?: number
        }
        Returns: {
          author_id: string
          author_name: string
          author_role: string
          body: string
          created_at: string
          id: number
        }[]
      }
      list_job_messages: {
        Args: {
          p_before_created_at?: string
          p_before_id?: number
          p_job_id: number
          p_limit?: number
        }
        Returns: {
          author_id: string
          author_is_active: boolean
          author_name: string
          author_role: string
          body: string
          created_at: string
          edited_at: string
          id: number
        }[]
      }
      list_users: {
        Args: { p_role?: string; p_search?: string }
        Returns: {
          email: string
          id: string
          is_active: boolean
          name: string
          role: string
        }[]
      }
      my_check_ins: {
        Args: Record<PropertyKey, never>
        Returns: {
          checked_in_at: string
          checked_out_at: string
          job_id: number
        }[]
      }
      my_role: { Args: Record<PropertyKey, never>; Returns: string }
      update_my_profile: {
        Args: { p_certifications: string; p_name: string; p_phone: string }
        Returns: undefined
      }
      remove_assignment: {
        Args: { p_assignment_id: number }
        Returns: undefined
      }
      set_job_status: {
        Args: { p_job_id: number; p_status: string }
        Returns: undefined
      }
      set_job_supervisor: {
        Args: { p_assignment_id: number; p_is_job_supervisor: boolean }
        Returns: undefined
      }
      set_user_active: {
        Args: { p_is_active: boolean; p_user_id: string }
        Returns: undefined
      }
      set_user_role: {
        Args: { p_role: string; p_user_id: string }
        Returns: undefined
      }
      shares_job_with: { Args: { p_user_id: string }; Returns: boolean }
      sync_job_status: { Args: { p_job_id: number }; Returns: undefined }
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

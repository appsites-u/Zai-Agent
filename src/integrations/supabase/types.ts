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
      agents: {
        Row: {
          created_at: string
          created_by: string | null
          department_id: string | null
          enabled: boolean
          id: string
          model_id: string
          name: string
          role: string
          system_instructions: string
          temperature: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          enabled?: boolean
          id?: string
          model_id?: string
          name: string
          role?: string
          system_instructions?: string
          temperature?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          enabled?: boolean
          id?: string
          model_id?: string
          name?: string
          role?: string
          system_instructions?: string
          temperature?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          created_at: string
          error_code: string | null
          id: number
          latency_ms: number | null
          model_id: string | null
          source: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          id?: number
          latency_ms?: number | null
          model_id?: string | null
          source: string
          status: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          error_code?: string | null
          id?: number
          latency_ms?: number | null
          model_id?: string | null
          source?: string
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      approvals: {
        Row: {
          action: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          requested_by: string
          status: string
          summary: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          requested_by?: string
          status?: string
          summary?: string
          target_id: string
        }
        Update: {
          action?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          requested_by?: string
          status?: string
          summary?: string
          target_id?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: number
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: number
        }
        Relationships: []
      }
      conversations: {
        Row: {
          agent_id: string | null
          created_at: string
          id: string
          owner_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          id?: string
          owner_id?: string
          title?: string
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          id?: string
          owner_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      integrations: {
        Row: {
          created_at: string
          env_vars: string[]
          id: string
          kind: string
          last_checked_at: string | null
          name: string
          notes: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          env_vars?: string[]
          id?: string
          kind?: string
          last_checked_at?: string | null
          name: string
          notes?: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          env_vars?: string[]
          id?: string
          kind?: string
          last_checked_at?: string | null
          name?: string
          notes?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          error_code: string | null
          id: string
          model_id: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          error_code?: string | null
          id?: string
          model_id?: string | null
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          error_code?: string | null
          id?: string
          model_id?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
        }
        Relationships: []
      }
      projects: {
        Row: {
          created_at: string
          created_by: string | null
          department_id: string | null
          description: string
          id: string
          name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string
          id?: string
          name: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string
          id?: string
          name?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      task_runs: {
        Row: {
          agent_id: string | null
          attempt: number
          created_at: string
          error: string | null
          error_code: string | null
          finished_at: string | null
          id: string
          latency_ms: number | null
          model_id: string | null
          output: string | null
          started_at: string | null
          status: string
          task_id: string
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attempt?: number
          created_at?: string
          error?: string | null
          error_code?: string | null
          finished_at?: string | null
          id?: string
          latency_ms?: number | null
          model_id?: string | null
          output?: string | null
          started_at?: string | null
          status?: string
          task_id: string
          triggered_by?: string | null
        }
        Update: {
          agent_id?: string | null
          attempt?: number
          created_at?: string
          error?: string | null
          error_code?: string | null
          finished_at?: string | null
          id?: string
          latency_ms?: number | null
          model_id?: string | null
          output?: string | null
          started_at?: string | null
          status?: string
          task_id?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_runs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          agent_id: string | null
          approved_at: string | null
          created_at: string
          created_by: string | null
          description: string
          id: string
          priority: string
          project_id: string
          requires_approval: boolean
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          approved_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          priority?: string
          project_id: string
          requires_approval?: boolean
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          approved_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          priority?: string
          project_id?: string
          requires_approval?: boolean
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      zai_core_audit: {
        Row: {
          action: string
          actor_id: string | null
          client_id: string | null
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          client_id?: string | null
          created_at?: string
          id?: never
        }
        Update: {
          action?: string
          actor_id?: string | null
          client_id?: string | null
          created_at?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "zai_core_audit_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "zai_core_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      zai_core_client_keys: {
        Row: {
          client_id: string
          created_at: string
          expires_at: string | null
          id: string
          key_id: string
          last_used_at: string | null
          revoked_at: string | null
          secret_hash: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          key_id: string
          last_used_at?: string | null
          revoked_at?: string | null
          secret_hash: string
        }
        Update: {
          client_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          key_id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          secret_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "zai_core_client_keys_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "zai_core_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      zai_core_clients: {
        Row: {
          allowed_models: string[]
          created_at: string
          daily_quota: number
          enabled: boolean
          id: string
          requests_per_minute: number
          scopes: string[]
          slug: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_models?: string[]
          created_at?: string
          daily_quota?: number
          enabled?: boolean
          id?: string
          requests_per_minute?: number
          scopes?: string[]
          slug: string
          tenant_id: string
        }
        Update: {
          allowed_models?: string[]
          created_at?: string
          daily_quota?: number
          enabled?: boolean
          id?: string
          requests_per_minute?: number
          scopes?: string[]
          slug?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "zai_core_clients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "zai_core_tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      zai_core_config: {
        Row: {
          gate_hash: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          gate_hash: string
          singleton?: boolean
        }
        Update: {
          gate_hash?: string
          singleton?: boolean
        }
        Relationships: []
      }
      zai_core_rate_limits: {
        Row: {
          client_id: string
          request_count: number
          window_start: string
          window_type: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          request_count?: number
          window_start: string
          window_type: string
        }
        Update: {
          client_id?: string
          request_count?: number
          window_start?: string
          window_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "zai_core_rate_limits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "zai_core_clients"
            referencedColumns: ["id"]
          },
        ]
      }
      zai_core_requests: {
        Row: {
          client_id: string
          created_at: string
          error_code: string | null
          finished_at: string | null
          http_status: number | null
          input_chars: number
          key_id: string
          latency_ms: number | null
          model: string
          output_chars: number
          request_id: string
          status: string
          stream: boolean
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          error_code?: string | null
          finished_at?: string | null
          http_status?: number | null
          input_chars?: number
          key_id: string
          latency_ms?: number | null
          model: string
          output_chars?: number
          request_id: string
          status?: string
          stream?: boolean
          tenant_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          error_code?: string | null
          finished_at?: string | null
          http_status?: number | null
          input_chars?: number
          key_id?: string
          latency_ms?: number | null
          model?: string
          output_chars?: number
          request_id?: string
          status?: string
          stream?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "zai_core_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "zai_core_clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zai_core_requests_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "zai_core_client_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "zai_core_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "zai_core_tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      zai_core_tenants: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          name: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_write: { Args: { _user_id: string }; Returns: boolean }
      decide_approval: {
        Args: { _approve: boolean; _id: string; _note?: string }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_member: { Args: { _user_id: string }; Returns: boolean }
      revoke_user_access: { Args: { _user_id: string }; Returns: undefined }
      set_user_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: undefined
      }
      zai_core_authenticate: {
        Args: { _credential: string; _gate: string; _scope: string }
        Returns: Json
      }
      zai_core_begin: {
        Args: {
          _credential: string
          _gate: string
          _input_chars: number
          _model: string
          _request_id: string
          _stream: boolean
        }
        Returns: Json
      }
      zai_core_client_update: {
        Args: {
          _client_id: string
          _models: string[]
          _quota: number
          _rpm: number
          _scopes: string[]
        }
        Returns: undefined
      }
      zai_core_finish: {
        Args: {
          _error_code: string
          _gate: string
          _http_status: number
          _latency_ms: number
          _output_chars: number
          _request_id: string
          _status: string
        }
        Returns: undefined
      }
      zai_core_initialize: { Args: { _gate_hash: string }; Returns: undefined }
      zai_core_key_metadata: {
        Args: Record<PropertyKey, never>
        Returns: {
          client_id: string
          created_at: string
          expires_at: string
          id: string
          key_id: string
          last_used_at: string
          revoked_at: string
        }[]
      }
      zai_core_manage: {
        Args: { _client_id: string; _enabled: boolean; _revoke_key?: string }
        Returns: undefined
      }
      zai_core_provision: {
        Args: {
          _app_slug: string
          _key_id: string
          _models: string[]
          _quota: number
          _rpm: number
          _scopes: string[]
          _secret_hash: string
          _tenant_slug: string
        }
        Returns: string
      }
      zai_core_provision_expiring: {
        Args: {
          _app_slug: string
          _expires_at: string
          _key_id: string
          _models: string[]
          _quota: number
          _rpm: number
          _scopes: string[]
          _secret_hash: string
          _tenant_slug: string
        }
        Returns: string
      }
      zai_core_rotate: {
        Args: {
          _client_id: string
          _expires_at: string
          _key_id: string
          _secret_hash: string
        }
        Returns: undefined
      }
      zai_core_status: { Args: Record<PropertyKey, never>; Returns: boolean }
      zai_core_tenant_manage: {
        Args: { _enabled: boolean; _name: string; _tenant_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "operator" | "viewer"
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
      app_role: ["admin", "operator", "viewer"],
    },
  },
} as const

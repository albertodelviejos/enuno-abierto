export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      account_invites: {
        Row: {
          accepted_at: string | null
          account_id: string
          created_at: string
          email: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          accepted_at?: string | null
          account_id: string
          created_at?: string
          email: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          accepted_at?: string | null
          account_id?: string
          created_at?: string
          email?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "account_invites_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      account_secrets: {
        Row: {
          account_id: string
          stripe_secret_key: string | null
          stripe_webhook_secret: string | null
        }
        Insert: {
          account_id: string
          stripe_secret_key?: string | null
          stripe_webhook_secret?: string | null
        }
        Update: {
          account_id?: string
          stripe_secret_key?: string | null
          stripe_webhook_secret?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_secrets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      accounts: {
        Row: {
          created_at: string
          custom_domain: string | null
          id: string
          logo_url: string | null
          name: string
          plan: string
          primary_color: string | null
          slug: string
          status: string
        }
        Insert: {
          created_at?: string
          custom_domain?: string | null
          id?: string
          logo_url?: string | null
          name: string
          plan?: string
          primary_color?: string | null
          slug: string
          status?: string
        }
        Update: {
          created_at?: string
          custom_domain?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          plan?: string
          primary_color?: string | null
          slug?: string
          status?: string
        }
        Relationships: []
      }
      achievement_defs: {
        Row: {
          account_id: string | null
          description: string
          icon: string
          id: string
          position: number
          title: string
        }
        Insert: {
          account_id?: string | null
          description?: string
          icon?: string
          id: string
          position?: number
          title: string
        }
        Update: {
          account_id?: string | null
          description?: string
          icon?: string
          id?: string
          position?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "achievement_defs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_rules: {
        Row: {
          account_id: string
          active: boolean
          created_at: string
          id: number
          rule: string
          scope: string
        }
        Insert: {
          account_id: string
          active?: boolean
          created_at?: string
          id?: never
          rule: string
          scope?: string
        }
        Update: {
          account_id?: string
          active?: boolean
          created_at?: string
          id?: never
          rule?: string
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_rules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          account_id: string
          created_at: string
          id: string
          kind: string
          user_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          kind?: string
          user_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      app_versions: {
        Row: {
          latest: string
          min_supported: string
          platform: string
          updated_at: string
        }
        Insert: {
          latest?: string
          min_supported?: string
          platform: string
          updated_at?: string
        }
        Update: {
          latest?: string
          min_supported?: string
          platform?: string
          updated_at?: string
        }
        Relationships: []
      }
      appointments: {
        Row: {
          account_id: string
          closer_id: string
          created_at: string
          id: string
          lead_id: string
          meet_link: string
          starts_at: string
          status: Database["public"]["Enums"]["appointment_status"]
        }
        Insert: {
          account_id: string
          closer_id: string
          created_at?: string
          id?: string
          lead_id: string
          meet_link?: string
          starts_at: string
          status?: Database["public"]["Enums"]["appointment_status"]
        }
        Update: {
          account_id?: string
          closer_id?: string
          created_at?: string
          id?: string
          lead_id?: string
          meet_link?: string
          starts_at?: string
          status?: Database["public"]["Enums"]["appointment_status"]
        }
        Relationships: [
          {
            foreignKeyName: "appointments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_closer_id_fkey"
            columns: ["closer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_attempts: {
        Row: {
          account_id: string
          created_at: string
          email_hash: string | null
          id: number
          ip_hash: string
          kind: string
        }
        Insert: {
          account_id: string
          created_at?: string
          email_hash?: string | null
          id?: never
          ip_hash: string
          kind: string
        }
        Update: {
          account_id?: string
          created_at?: string
          email_hash?: string | null
          id?: never
          ip_hash?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_attempts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_settings: {
        Row: {
          account_id: string
          book_ahead_days: number
          min_cancel_hours: number
          reminder_hours: number
        }
        Insert: {
          account_id: string
          book_ahead_days?: number
          min_cancel_hours?: number
          reminder_hours?: number
        }
        Update: {
          account_id?: string
          book_ahead_days?: number
          min_cancel_hours?: number
          reminder_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "booking_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      calendly_settings: {
        Row: {
          account_id: string
          connected_email: string
          created_at: string
          organization: string
          signing_key: string
        }
        Insert: {
          account_id: string
          connected_email?: string
          created_at?: string
          organization?: string
          signing_key: string
        }
        Update: {
          account_id?: string
          connected_email?: string
          created_at?: string
          organization?: string
          signing_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendly_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      cardio_templates: {
        Row: {
          account_id: string
          author: string
          created_at: string
          description: string
          id: string
          image_url: string
          name: string
          source_ref: string | null
        }
        Insert: {
          account_id: string
          author?: string
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          name: string
          source_ref?: string | null
        }
        Update: {
          account_id?: string
          author?: string
          created_at?: string
          description?: string
          id?: string
          image_url?: string
          name?: string
          source_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cardio_templates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_broadcasts: {
        Row: {
          account_id: string
          body: string
          created_at: string
          filters: Json
          id: string
          recipients: number
          sender_id: string
        }
        Insert: {
          account_id: string
          body: string
          created_at?: string
          filters?: Json
          id?: string
          recipients?: number
          sender_id: string
        }
        Update: {
          account_id?: string
          body?: string
          created_at?: string
          filters?: Json
          id?: string
          recipients?: number
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_broadcasts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_broadcasts_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          account_id: string
          author_id: string
          body: string
          channel: string
          created_at: string
          id: number
        }
        Insert: {
          account_id: string
          author_id: string
          body: string
          channel?: string
          created_at?: string
          id?: never
        }
        Update: {
          account_id?: string
          author_id?: string
          body?: string
          channel?: string
          created_at?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_reads: {
        Row: {
          account_id: string
          last_read_at: string
          thread_id: string
          user_id: string
        }
        Insert: {
          account_id: string
          last_read_at?: string
          thread_id: string
          user_id: string
        }
        Update: {
          account_id?: string
          last_read_at?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_reads_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_reads_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_thread_messages: {
        Row: {
          account_id: string
          attachment_kind: string
          attachment_path: string
          author_id: string
          body: string
          created_at: string
          id: number
          thread_id: string
        }
        Insert: {
          account_id: string
          attachment_kind?: string
          attachment_path?: string
          author_id: string
          body?: string
          created_at?: string
          id?: never
          thread_id: string
        }
        Update: {
          account_id?: string
          attachment_kind?: string
          attachment_path?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: never
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_thread_messages_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_thread_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_threads: {
        Row: {
          account_id: string
          client_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["chat_thread_kind"]
          program_id: string | null
          title: string
        }
        Insert: {
          account_id: string
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["chat_thread_kind"]
          program_id?: string | null
          title?: string
        }
        Update: {
          account_id?: string
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["chat_thread_kind"]
          program_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_threads_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_threads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_threads_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: true
            referencedRelation: "program_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_threads_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: true
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      checkin_goal_values: {
        Row: {
          account_id: string
          checkin_id: string
          client_id: string
          goal_id: string
          id: string
          value: number
        }
        Insert: {
          account_id: string
          checkin_id: string
          client_id: string
          goal_id: string
          id?: string
          value: number
        }
        Update: {
          account_id?: string
          checkin_id?: string
          client_id?: string
          goal_id?: string
          id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "checkin_goal_values_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkin_goal_values_checkin_id_fkey"
            columns: ["checkin_id"]
            isOneToOne: false
            referencedRelation: "client_checkins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkin_goal_values_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checkin_goal_values_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "client_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      client_achievements: {
        Row: {
          account_id: string
          achievement_id: string
          client_id: string
          id: number
          unlocked_at: string
        }
        Insert: {
          account_id: string
          achievement_id: string
          client_id: string
          id?: never
          unlocked_at?: string
        }
        Update: {
          account_id?: string
          achievement_id?: string
          client_id?: string
          id?: never
          unlocked_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_achievements_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_achievements_achievement_id_fkey"
            columns: ["achievement_id"]
            isOneToOne: false
            referencedRelation: "achievement_defs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_achievements_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_calls: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          created_by: string | null
          date: string
          id: string
          summary: string
          title: string
          transcript: string
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          summary?: string
          title?: string
          transcript?: string
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          summary?: string
          title?: string
          transcript?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_calls_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_calls_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_calls_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_checkins: {
        Row: {
          account_id: string
          block_results: string
          checkpoint_id: string
          client_id: string
          coach_rating: number | null
          created_at: string
          date: string
          id: string
          new_objective: string
          rating: number | null
          renewed: boolean | null
          result: string
          summary: string
        }
        Insert: {
          account_id: string
          block_results?: string
          checkpoint_id: string
          client_id: string
          coach_rating?: number | null
          created_at?: string
          date?: string
          id?: string
          new_objective?: string
          rating?: number | null
          renewed?: boolean | null
          result?: string
          summary?: string
        }
        Update: {
          account_id?: string
          block_results?: string
          checkpoint_id?: string
          client_id?: string
          coach_rating?: number | null
          created_at?: string
          date?: string
          id?: string
          new_objective?: string
          rating?: number | null
          renewed?: boolean | null
          result?: string
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_checkins_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_checkins_checkpoint_id_fkey"
            columns: ["checkpoint_id"]
            isOneToOne: false
            referencedRelation: "plan_checkpoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_checkins_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_constraints: {
        Row: {
          account_id: string
          active: boolean
          client_id: string
          created_at: string
          exercise_id: number | null
          id: number
          kind: string
          note: string
        }
        Insert: {
          account_id: string
          active?: boolean
          client_id: string
          created_at?: string
          exercise_id?: number | null
          id?: never
          kind?: string
          note?: string
        }
        Update: {
          account_id?: string
          active?: boolean
          client_id?: string
          created_at?: string
          exercise_id?: number | null
          id?: never
          kind?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_constraints_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_constraints_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_constraints_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_goals: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          current_value: number | null
          id: string
          name: string
          start_value: number
          target_value: number
          unit: string
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          current_value?: number | null
          id?: string
          name: string
          start_value: number
          target_value: number
          unit?: string
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          current_value?: number | null
          id?: string
          name?: string
          start_value?: number
          target_value?: number
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_goals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_goals_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_internal: {
        Row: {
          account_id: string
          anamnesis: string
          at_risk: boolean
          client_id: string
          commercial_flags: string[]
          health_detail: Json
          health_level: string
          health_override: string | null
          health_override_at: string | null
          health_override_by: string | null
          health_override_reason: string
          health_override_until: string | null
          notes: string
          risk_checked_at: string | null
          risk_reasons: string[]
        }
        Insert: {
          account_id: string
          anamnesis?: string
          at_risk?: boolean
          client_id: string
          commercial_flags?: string[]
          health_detail?: Json
          health_level?: string
          health_override?: string | null
          health_override_at?: string | null
          health_override_by?: string | null
          health_override_reason?: string
          health_override_until?: string | null
          notes?: string
          risk_checked_at?: string | null
          risk_reasons?: string[]
        }
        Update: {
          account_id?: string
          anamnesis?: string
          at_risk?: boolean
          client_id?: string
          commercial_flags?: string[]
          health_detail?: Json
          health_level?: string
          health_override?: string | null
          health_override_at?: string | null
          health_override_by?: string | null
          health_override_reason?: string
          health_override_until?: string | null
          notes?: string
          risk_checked_at?: string | null
          risk_reasons?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "client_internal_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_internal_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_internal_health_override_by_fkey"
            columns: ["health_override_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      client_metrics: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          date: string
          id: number
          metric_id: number
          value: number
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          date?: string
          id?: never
          metric_id: number
          value: number
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          date?: string
          id?: never
          metric_id?: number
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_metrics_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_metrics_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "metric_defs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_metrics_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_programs: {
        Row: {
          account_id: string
          active: boolean
          client_id: string
          created_at: string
          id: string
          program_id: string
          start_date: string
        }
        Insert: {
          account_id: string
          active?: boolean
          client_id: string
          created_at?: string
          id?: string
          program_id: string
          start_date: string
        }
        Update: {
          account_id?: string
          active?: boolean
          client_id?: string
          created_at?: string
          id?: string
          program_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_programs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_programs_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_programs_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "program_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_programs_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      client_resources: {
        Row: {
          account_id: string
          created_at: string
          description: string
          id: number
          position: number
          title: string
          url: string
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string
          id?: never
          position?: number
          title: string
          url?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string
          id?: never
          position?: number
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_resources_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      client_sessions: {
        Row: {
          account_id: string
          assignment_id: string | null
          blocks: Json
          client_id: string
          completed_at: string | null
          date: string
          feedback: string
          id: string
          pain: number | null
          rpe: number | null
          status: string
          tasks: Json
          title: string
        }
        Insert: {
          account_id: string
          assignment_id?: string | null
          blocks?: Json
          client_id: string
          completed_at?: string | null
          date: string
          feedback?: string
          id?: string
          pain?: number | null
          rpe?: number | null
          status?: string
          tasks?: Json
          title: string
        }
        Update: {
          account_id?: string
          assignment_id?: string | null
          blocks?: Json
          client_id?: string
          completed_at?: string | null
          date?: string
          feedback?: string
          id?: string
          pain?: number | null
          rpe?: number | null
          status?: string
          tasks?: Json
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_sessions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "client_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_sessions_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_task_logs: {
        Row: {
          account_id: string
          client_id: string
          done_at: string
          id: number
          kind: string
          session_id: string
          task_index: number
        }
        Insert: {
          account_id: string
          client_id: string
          done_at?: string
          id?: never
          kind?: string
          session_id: string
          task_index: number
        }
        Update: {
          account_id?: string
          client_id?: string
          done_at?: string
          id?: never
          kind?: string
          session_id?: string
          task_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_task_logs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_task_logs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_task_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "client_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          account_id: string
          activity_level: string | null
          agreed_price: number | null
          amount_paid: number | null
          anamnesis: string
          archived_at: string | null
          archived_by: string | null
          at_risk: boolean
          birth_date: string | null
          coach_id: string | null
          commercial_flags: string[]
          created_at: string
          daily_reminder: boolean
          email: string
          food_preferences: string
          food_restrictions: string
          full_name: string
          health_detail: Json
          health_level: string
          health_override: string | null
          health_override_at: string | null
          health_override_by: string | null
          health_override_reason: string
          health_override_until: string | null
          height_cm: number | null
          id: string
          instagram: string
          lead_id: string | null
          notes: string
          objective: string
          paused_until: string | null
          payment_failed_at: string | null
          payment_mode: string | null
          payment_option_id: string | null
          period_end: string | null
          period_start: string | null
          phone: string
          plan_id: string | null
          program: string
          programmed_until: string | null
          referral_code: string
          referred_by: string | null
          risk_checked_at: string | null
          risk_reasons: string[]
          sex: string | null
          status: Database["public"]["Enums"]["client_status"]
          stripe_subscription_id: string | null
          tax_address: string
          tax_id: string
          tax_name: string
          user_id: string | null
          whatsapp_group: string
        }
        Insert: {
          account_id: string
          activity_level?: string | null
          agreed_price?: number | null
          amount_paid?: number | null
          anamnesis?: string
          archived_at?: string | null
          archived_by?: string | null
          at_risk?: boolean
          birth_date?: string | null
          coach_id?: string | null
          commercial_flags?: string[]
          created_at?: string
          daily_reminder?: boolean
          email?: string
          food_preferences?: string
          food_restrictions?: string
          full_name: string
          health_detail?: Json
          health_level?: string
          health_override?: string | null
          health_override_at?: string | null
          health_override_by?: string | null
          health_override_reason?: string
          health_override_until?: string | null
          height_cm?: number | null
          id?: string
          instagram?: string
          lead_id?: string | null
          notes?: string
          objective?: string
          paused_until?: string | null
          payment_failed_at?: string | null
          payment_mode?: string | null
          payment_option_id?: string | null
          period_end?: string | null
          period_start?: string | null
          phone?: string
          plan_id?: string | null
          program?: string
          programmed_until?: string | null
          referral_code?: string
          referred_by?: string | null
          risk_checked_at?: string | null
          risk_reasons?: string[]
          sex?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          stripe_subscription_id?: string | null
          tax_address?: string
          tax_id?: string
          tax_name?: string
          user_id?: string | null
          whatsapp_group?: string
        }
        Update: {
          account_id?: string
          activity_level?: string | null
          agreed_price?: number | null
          amount_paid?: number | null
          anamnesis?: string
          archived_at?: string | null
          archived_by?: string | null
          at_risk?: boolean
          birth_date?: string | null
          coach_id?: string | null
          commercial_flags?: string[]
          created_at?: string
          daily_reminder?: boolean
          email?: string
          food_preferences?: string
          food_restrictions?: string
          full_name?: string
          health_detail?: Json
          health_level?: string
          health_override?: string | null
          health_override_at?: string | null
          health_override_by?: string | null
          health_override_reason?: string
          health_override_until?: string | null
          height_cm?: number | null
          id?: string
          instagram?: string
          lead_id?: string | null
          notes?: string
          objective?: string
          paused_until?: string | null
          payment_failed_at?: string | null
          payment_mode?: string | null
          payment_option_id?: string | null
          period_end?: string | null
          period_start?: string | null
          phone?: string
          plan_id?: string | null
          program?: string
          programmed_until?: string | null
          referral_code?: string
          referred_by?: string | null
          risk_checked_at?: string | null
          risk_reasons?: string[]
          sex?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          stripe_subscription_id?: string | null
          tax_address?: string
          tax_id?: string
          tax_name?: string
          user_id?: string | null
          whatsapp_group?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_health_override_by_fkey"
            columns: ["health_override_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_payment_option_id_fkey"
            columns: ["payment_option_id"]
            isOneToOne: false
            referencedRelation: "plan_payment_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clients_referred_by_fkey"
            columns: ["referred_by"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patients_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      closer_schedules: {
        Row: {
          account_id: string
          closer_id: string
          end_time: string
          id: number
          slot_minutes: number
          start_time: string
          weekday: number
        }
        Insert: {
          account_id: string
          closer_id: string
          end_time: string
          id?: never
          slot_minutes?: number
          start_time: string
          weekday: number
        }
        Update: {
          account_id?: string
          closer_id?: string
          end_time?: string
          id?: never
          slot_minutes?: number
          start_time?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "closer_schedules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "closer_schedules_closer_id_fkey"
            columns: ["closer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      community_posts: {
        Row: {
          account_id: string
          author_id: string
          body: string
          created_at: string
          id: string
          media_url: string
          pinned: boolean
        }
        Insert: {
          account_id: string
          author_id: string
          body: string
          created_at?: string
          id?: string
          media_url?: string
          pinned?: boolean
        }
        Update: {
          account_id?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          media_url?: string
          pinned?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "community_posts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_ideas: {
        Row: {
          account_id: string
          created_at: string
          id: number
          kind: string
          tags: string
          text: string
          used: boolean
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: never
          kind?: string
          tags?: string
          text: string
          used?: boolean
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: never
          kind?: string
          tags?: string
          text?: string
          used?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "content_ideas_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      content_pieces: {
        Row: {
          account_id: string
          angle: string
          assignee_id: string | null
          campaign: string
          caption: string
          comments: number | null
          created_at: string
          dms: number | null
          due_date: string | null
          editor_notes: string
          final_url: string
          hook: string
          id: string
          kind: string
          likes: number | null
          reach: number | null
          saves: number | null
          script: string
          status: string
          title: string
          week_id: string | null
        }
        Insert: {
          account_id: string
          angle?: string
          assignee_id?: string | null
          campaign?: string
          caption?: string
          comments?: number | null
          created_at?: string
          dms?: number | null
          due_date?: string | null
          editor_notes?: string
          final_url?: string
          hook?: string
          id?: string
          kind?: string
          likes?: number | null
          reach?: number | null
          saves?: number | null
          script?: string
          status?: string
          title: string
          week_id?: string | null
        }
        Update: {
          account_id?: string
          angle?: string
          assignee_id?: string | null
          campaign?: string
          caption?: string
          comments?: number | null
          created_at?: string
          dms?: number | null
          due_date?: string | null
          editor_notes?: string
          final_url?: string
          hook?: string
          id?: string
          kind?: string
          likes?: number | null
          reach?: number | null
          saves?: number | null
          script?: string
          status?: string
          title?: string
          week_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_pieces_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pieces_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pieces_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "content_weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      content_weeks: {
        Row: {
          account_id: string
          created_at: string
          id: string
          keyword: string
          kind: string
          lead_magnet: string
          strategy_url: string
          theme: string
          week_start: string
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          keyword?: string
          kind?: string
          lead_magnet?: string
          strategy_url?: string
          theme?: string
          week_start: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          keyword?: string
          kind?: string
          lead_magnet?: string
          strategy_url?: string
          theme?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_weeks_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          account_id: string
          client_id: string
          contract_text: string
          dni: string
          signature: string
          signed_at: string
        }
        Insert: {
          account_id: string
          client_id: string
          contract_text: string
          dni: string
          signature: string
          signed_at?: string
        }
        Update: {
          account_id?: string
          client_id?: string
          contract_text?: string
          dni?: string
          signature?: string
          signed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      course_lessons: {
        Row: {
          account_id: string
          content: string
          course_id: string
          id: string
          position: number
          section: string
          title: string
          video_url: string
        }
        Insert: {
          account_id: string
          content?: string
          course_id: string
          id?: string
          position?: number
          section?: string
          title: string
          video_url?: string
        }
        Update: {
          account_id?: string
          content?: string
          course_id?: string
          id?: string
          position?: number
          section?: string
          title?: string
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_lessons_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          account_id: string
          created_at: string
          description: string
          id: string
          position: number
          published: boolean
          title: string
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string
          id?: string
          position?: number
          published?: boolean
          title: string
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string
          id?: string
          position?: number
          published?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      device_tokens: {
        Row: {
          account_id: string
          created_at: string
          id: string
          last_seen_at: string
          modelo: string
          plataforma: string
          token: string
          user_id: string
          version_app: string
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          last_seen_at?: string
          modelo?: string
          plataforma: string
          token: string
          user_id: string
          version_app?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          last_seen_at?: string
          modelo?: string
          plataforma?: string
          token?: string
          user_id?: string
          version_app?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_tokens_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      exercises: {
        Row: {
          account_id: string | null
          author: string
          body_zone: string
          created_at: string
          equipment: string
          id: number
          muscle_group: string
          name: string
          notes: string
          source_ref: string | null
          tags: string
          technique: string
          thumbnail_url: string
          video_url: string
        }
        Insert: {
          account_id?: string | null
          author?: string
          body_zone?: string
          created_at?: string
          equipment?: string
          id?: never
          muscle_group?: string
          name: string
          notes?: string
          source_ref?: string | null
          tags?: string
          technique?: string
          thumbnail_url?: string
          video_url?: string
        }
        Update: {
          account_id?: string | null
          author?: string
          body_zone?: string
          created_at?: string
          equipment?: string
          id?: never
          muscle_group?: string
          name?: string
          notes?: string
          source_ref?: string | null
          tags?: string
          technique?: string
          thumbnail_url?: string
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "exercises_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          account_id: string
          amount: number
          category: string
          concept: string
          created_at: string
          date: string
          id: number
        }
        Insert: {
          account_id: string
          amount: number
          category?: string
          concept: string
          created_at?: string
          date?: string
          id?: never
        }
        Update: {
          account_id?: string
          amount?: number
          category?: string
          concept?: string
          created_at?: string
          date?: string
          id?: never
        }
        Relationships: [
          {
            foreignKeyName: "expenses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      foods: {
        Row: {
          account_id: string | null
          carbs_g: number
          category: string
          created_at: string
          fat_g: number
          fiber_g: number
          id: number
          kcal: number
          name: string
          off_code: string
          protein_g: number
          source: string
          unit_grams: number | null
        }
        Insert: {
          account_id?: string | null
          carbs_g?: number
          category?: string
          created_at?: string
          fat_g?: number
          fiber_g?: number
          id?: never
          kcal?: number
          name: string
          off_code?: string
          protein_g?: number
          source?: string
          unit_grams?: number | null
        }
        Update: {
          account_id?: string | null
          carbs_g?: number
          category?: string
          created_at?: string
          fat_g?: number
          fiber_g?: number
          id?: never
          kcal?: number
          name?: string
          off_code?: string
          protein_g?: number
          source?: string
          unit_grams?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "foods_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      form_requests: {
        Row: {
          account_id: string
          checkpoint_id: string | null
          client_id: string
          created_at: string
          form_id: string
          id: string
          submitted_at: string | null
        }
        Insert: {
          account_id: string
          checkpoint_id?: string | null
          client_id: string
          created_at?: string
          form_id: string
          id?: string
          submitted_at?: string | null
        }
        Update: {
          account_id?: string
          checkpoint_id?: string | null
          client_id?: string
          created_at?: string
          form_id?: string
          id?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "form_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_requests_checkpoint_id_fkey"
            columns: ["checkpoint_id"]
            isOneToOne: false
            referencedRelation: "plan_checkpoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_requests_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      form_submissions: {
        Row: {
          account_id: string
          answers: Json
          client_id: string
          created_at: string
          form_id: string
          id: string
          request_id: string | null
        }
        Insert: {
          account_id: string
          answers?: Json
          client_id: string
          created_at?: string
          form_id: string
          id?: string
          request_id?: string | null
        }
        Update: {
          account_id?: string
          answers?: Json
          client_id?: string
          created_at?: string
          form_id?: string
          id?: string
          request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "form_submissions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_submissions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_submissions_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_submissions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "form_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      forms: {
        Row: {
          account_id: string
          active: boolean
          created_at: string
          fields: Json
          id: string
          in_progress: boolean
          kind: string
          name: string
        }
        Insert: {
          account_id: string
          active?: boolean
          created_at?: string
          fields?: Json
          id?: string
          in_progress?: boolean
          kind?: string
          name: string
        }
        Update: {
          account_id?: string
          active?: boolean
          created_at?: string
          fields?: Json
          id?: string
          in_progress?: boolean
          kind?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "forms_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      google_tokens: {
        Row: {
          access_token: string
          account_id: string
          created_at: string
          email: string
          expires_at: string
          refresh_token: string
          user_id: string
        }
        Insert: {
          access_token?: string
          account_id: string
          created_at?: string
          email?: string
          expires_at?: string
          refresh_token: string
          user_id: string
        }
        Update: {
          access_token?: string
          account_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          refresh_token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_tokens_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_sessions: {
        Row: {
          account_id: string
          canceled_at: string | null
          capacity: number
          coach_id: string
          created_at: string
          description: string
          duration_min: number
          id: string
          kind: string
          location: string
          meet_link: string
          program_id: string | null
          series_id: string | null
          starts_at: string
          title: string
        }
        Insert: {
          account_id: string
          canceled_at?: string | null
          capacity?: number
          coach_id: string
          created_at?: string
          description?: string
          duration_min?: number
          id?: string
          kind?: string
          location?: string
          meet_link?: string
          program_id?: string | null
          series_id?: string | null
          starts_at: string
          title: string
        }
        Update: {
          account_id?: string
          canceled_at?: string | null
          capacity?: number
          coach_id?: string
          created_at?: string
          description?: string
          duration_min?: number
          id?: string
          kind?: string
          location?: string
          meet_link?: string
          program_id?: string | null
          series_id?: string | null
          starts_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_sessions_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_sessions_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "program_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_sessions_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      impersonations: {
        Row: {
          account_id: string
          admin_id: string
          created_at: string
          id: number
          target_id: string
        }
        Insert: {
          account_id: string
          admin_id: string
          created_at?: string
          id?: never
          target_id: string
        }
        Update: {
          account_id?: string
          admin_id?: string
          created_at?: string
          id?: never
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "impersonations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "impersonations_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "impersonations_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      internal_resources: {
        Row: {
          account_id: string
          created_at: string
          description: string
          id: number
          title: string
          url: string
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string
          id?: never
          title: string
          url?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string
          id?: never
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "internal_resources_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          account_id: string
          buyer: Json
          client_id: string | null
          concept: string
          created_at: string
          date: string
          id: string
          payment_id: string
          seller: Json
          seq: number
          total: number
          vat_rate: number
          year: number
        }
        Insert: {
          account_id: string
          buyer?: Json
          client_id?: string | null
          concept: string
          created_at?: string
          date?: string
          id?: string
          payment_id: string
          seller?: Json
          seq: number
          total: number
          vat_rate?: number
          year: number
        }
        Update: {
          account_id?: string
          buyer?: Json
          client_id?: string | null
          concept?: string
          created_at?: string
          date?: string
          id?: string
          payment_id?: string
          seller?: Json
          seq?: number
          total?: number
          vat_rate?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      landing_config: {
        Row: {
          account_id: string
          data: Json
        }
        Insert: {
          account_id: string
          data?: Json
        }
        Update: {
          account_id?: string
          data?: Json
        }
        Relationships: [
          {
            foreignKeyName: "landing_config_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          account_id: string
          booked_by_ia: boolean
          created_at: string
          email: string
          form: Json
          full_name: string
          ia_summary: string
          id: string
          instagram: string
          phone: string
          referred_by: string | null
          source: string
          status: Database["public"]["Enums"]["lead_status"]
        }
        Insert: {
          account_id: string
          booked_by_ia?: boolean
          created_at?: string
          email?: string
          form?: Json
          full_name: string
          ia_summary?: string
          id?: string
          instagram?: string
          phone?: string
          referred_by?: string | null
          source?: string
          status?: Database["public"]["Enums"]["lead_status"]
        }
        Update: {
          account_id?: string
          booked_by_ia?: boolean
          created_at?: string
          email?: string
          form?: Json
          full_name?: string
          ia_summary?: string
          id?: string
          instagram?: string
          phone?: string
          referred_by?: string | null
          source?: string
          status?: Database["public"]["Enums"]["lead_status"]
        }
        Relationships: [
          {
            foreignKeyName: "leads_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_referred_by_fkey"
            columns: ["referred_by"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_alternatives: {
        Row: {
          account_id: string
          id: number
          meal_id: string
          note: string
          position: number
          recipe_id: string
        }
        Insert: {
          account_id: string
          id?: never
          meal_id: string
          note?: string
          position?: number
          recipe_id: string
        }
        Update: {
          account_id?: string
          id?: never
          meal_id?: string
          note?: string
          position?: number
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_alternatives_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_alternatives_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_alternatives_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_logs: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          date: string
          done: boolean
          id: number
          meal_id: string
          note: string
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          date?: string
          done?: boolean
          id?: never
          meal_id: string
          note?: string
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          date?: string
          done?: boolean
          id?: never
          meal_id?: string
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_logs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_logs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_logs_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plan_days: {
        Row: {
          account_id: string
          day_index: number
          id: string
          name: string
          plan_id: string
        }
        Insert: {
          account_id: string
          day_index: number
          id?: string
          name?: string
          plan_id: string
        }
        Update: {
          account_id?: string
          day_index?: number
          id?: string
          name?: string
          plan_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plan_days_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_days_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "meal_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plans: {
        Row: {
          account_id: string
          active: boolean
          client_id: string | null
          created_at: string
          id: string
          name: string
          notes: string
          target_carbs_g: number | null
          target_fat_g: number | null
          target_kcal: number | null
          target_protein_g: number | null
        }
        Insert: {
          account_id: string
          active?: boolean
          client_id?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string
          target_carbs_g?: number | null
          target_fat_g?: number | null
          target_kcal?: number | null
          target_protein_g?: number | null
        }
        Update: {
          account_id?: string
          active?: boolean
          client_id?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string
          target_carbs_g?: number | null
          target_fat_g?: number | null
          target_kcal?: number | null
          target_protein_g?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "meal_plans_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plans_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      meals: {
        Row: {
          account_id: string
          day_id: string
          free_text: string
          id: string
          notes: string
          position: number
          recipe_id: string | null
          slot: string
        }
        Insert: {
          account_id: string
          day_id: string
          free_text?: string
          id?: string
          notes?: string
          position?: number
          recipe_id?: string | null
          slot: string
        }
        Update: {
          account_id?: string
          day_id?: string
          free_text?: string
          id?: string
          notes?: string
          position?: number
          recipe_id?: string | null
          slot?: string
        }
        Relationships: [
          {
            foreignKeyName: "meals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meals_day_id_fkey"
            columns: ["day_id"]
            isOneToOne: false
            referencedRelation: "meal_plan_days"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meals_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_cases: {
        Row: {
          account_id: string
          client_id: string | null
          id: number
          meeting_id: string
          proposal: string
          situation: string
          status: string
        }
        Insert: {
          account_id: string
          client_id?: string | null
          id?: never
          meeting_id: string
          proposal?: string
          situation?: string
          status?: string
        }
        Update: {
          account_id?: string
          client_id?: string | null
          id?: never
          meeting_id?: string
          proposal?: string
          situation?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_cases_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_cases_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_cases_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          account_id: string
          agenda: string
          attendees: string[]
          created_at: string
          date: string
          id: string
          kind: string
          minutes: string
          prep: string
        }
        Insert: {
          account_id: string
          agenda?: string
          attendees?: string[]
          created_at?: string
          date: string
          id?: string
          kind?: string
          minutes?: string
          prep?: string
        }
        Update: {
          account_id?: string
          agenda?: string
          attendees?: string[]
          created_at?: string
          date?: string
          id?: string
          kind?: string
          minutes?: string
          prep?: string
        }
        Relationships: [
          {
            foreignKeyName: "meetings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      member_terms: {
        Row: {
          account_id: string
          base_salary: number
          commission_pct: number
          irpf_pct: number
          tax_address: string
          tax_id: string
          tax_name: string
          user_id: string
        }
        Insert: {
          account_id: string
          base_salary?: number
          commission_pct?: number
          irpf_pct?: number
          tax_address?: string
          tax_id?: string
          tax_name?: string
          user_id: string
        }
        Update: {
          account_id?: string
          base_salary?: number
          commission_pct?: number
          irpf_pct?: number
          tax_address?: string
          tax_id?: string
          tax_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_terms_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_terms_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          account_id: string | null
          body: string
          context: string
          id: number
          label: string
          owner_id: string | null
        }
        Insert: {
          account_id?: string | null
          body: string
          context: string
          id?: never
          label: string
          owner_id?: string | null
        }
        Update: {
          account_id?: string | null
          body?: string
          context?: string
          id?: never
          label?: string
          owner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_templates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_templates_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      metric_defs: {
        Row: {
          account_id: string | null
          created_at: string
          id: number
          name: string
          unit: string
        }
        Insert: {
          account_id?: string | null
          created_at?: string
          id?: never
          name: string
          unit?: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          id?: never
          name?: string
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "metric_defs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          account_id: string
          body: string | null
          created_at: string
          id: number
          link: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          account_id: string
          body?: string | null
          created_at?: string
          id?: never
          link?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          account_id?: string
          body?: string | null
          created_at?: string
          id?: never
          link?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_links: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          expires_at: string
          id: string
          used_at: string | null
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          expires_at?: string
          id?: string
          used_at?: string | null
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pack_uses: {
        Row: {
          account_id: string
          booking_id: string | null
          created_at: string
          id: number
          pack_id: string
        }
        Insert: {
          account_id: string
          booking_id?: string | null
          created_at?: string
          id?: never
          pack_id: string
        }
        Update: {
          account_id?: string
          booking_id?: string | null
          created_at?: string
          id?: never
          pack_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pack_uses_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pack_uses_booking_fk"
            columns: ["booking_id"]
            isOneToOne: true
            referencedRelation: "session_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pack_uses_pack_id_fkey"
            columns: ["pack_id"]
            isOneToOne: false
            referencedRelation: "session_packs"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_failures: {
        Row: {
          account_id: string
          amount: number | null
          attempt: number
          client_id: string
          created_at: string
          hosted_invoice_url: string
          id: number
          next_retry_at: string | null
          resolved_at: string | null
          stripe_invoice_id: string
        }
        Insert: {
          account_id: string
          amount?: number | null
          attempt?: number
          client_id: string
          created_at?: string
          hosted_invoice_url?: string
          id?: never
          next_retry_at?: string | null
          resolved_at?: string | null
          stripe_invoice_id: string
        }
        Update: {
          account_id?: string
          amount?: number | null
          attempt?: number
          client_id?: string
          created_at?: string
          hosted_invoice_url?: string
          id?: never
          next_retry_at?: string | null
          resolved_at?: string | null
          stripe_invoice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_failures_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_failures_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          account_id: string
          amount: number
          client_id: string | null
          created_at: string
          id: string
          kind: string
          lead_id: string | null
          months: number
          paid_at: string | null
          payment_mode: string
          plan_id: string | null
          program: string
          status: string
          stripe_invoice_id: string | null
          stripe_payment_link: string
          stripe_url: string
        }
        Insert: {
          account_id: string
          amount: number
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          lead_id?: string | null
          months?: number
          paid_at?: string | null
          payment_mode?: string
          plan_id?: string | null
          program: string
          status?: string
          stripe_invoice_id?: string | null
          stripe_payment_link?: string
          stripe_url?: string
        }
        Update: {
          account_id?: string
          amount?: number
          client_id?: string | null
          created_at?: string
          id?: string
          kind?: string
          lead_id?: string | null
          months?: number
          paid_at?: string | null
          payment_mode?: string
          plan_id?: string | null
          program?: string
          status?: string
          stripe_invoice_id?: string | null
          stripe_payment_link?: string
          stripe_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_patient_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_boards: {
        Row: {
          account_id: string
          day_targets: string
          focus_month: string
          notes: string
          user_id: string
          week_goals: string
        }
        Insert: {
          account_id: string
          day_targets?: string
          focus_month?: string
          notes?: string
          user_id: string
          week_goals?: string
        }
        Update: {
          account_id?: string
          day_targets?: string
          focus_month?: string
          notes?: string
          user_id?: string
          week_goals?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_boards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_boards_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_checkpoints: {
        Row: {
          account_id: string
          form_id: string | null
          id: string
          kind: string
          plan_id: string
          position: number
          title: string
        }
        Insert: {
          account_id: string
          form_id?: string | null
          id?: string
          kind?: string
          plan_id: string
          position: number
          title?: string
        }
        Update: {
          account_id?: string
          form_id?: string | null
          id?: string
          kind?: string
          plan_id?: string
          position?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_checkpoints_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_checkpoints_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_checkpoints_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_payment_options: {
        Row: {
          account_id: string
          created_at: string
          id: string
          installment_amount: number | null
          installments: number | null
          label: string
          plan_id: string
          total: number
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          installment_amount?: number | null
          installments?: number | null
          label: string
          plan_id: string
          total: number
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          installment_amount?: number | null
          installments?: number | null
          label?: string
          plan_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "plan_payment_options_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_payment_options_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          account_id: string
          created_at: string
          description: string
          id: string
          installment_amount: number | null
          installments: number | null
          months: number
          name: string
          offer_price: number | null
          price: number | null
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string
          id?: string
          installment_amount?: number | null
          installments?: number | null
          months?: number
          name: string
          offer_price?: number | null
          price?: number | null
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string
          id?: string
          installment_amount?: number | null
          installments?: number | null
          months?: number
          name?: string
          offer_price?: number | null
          price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "plans_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_id: string | null
          active: boolean
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          account_id?: string | null
          active?: boolean
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          account_id?: string | null
          active?: boolean
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      program_message_sends: {
        Row: {
          account_id: string
          assignment_id: string
          id: number
          program_message_id: string
          sent_at: string
        }
        Insert: {
          account_id: string
          assignment_id: string
          id?: never
          program_message_id: string
          sent_at?: string
        }
        Update: {
          account_id?: string
          assignment_id?: string
          id?: never
          program_message_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_message_sends_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_message_sends_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "client_programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_message_sends_program_message_id_fkey"
            columns: ["program_message_id"]
            isOneToOne: false
            referencedRelation: "program_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      program_messages: {
        Row: {
          account_id: string
          body: string
          created_at: string
          id: string
          program_id: string
          send_hour: number
          week: number
          weekday: number
        }
        Insert: {
          account_id: string
          body: string
          created_at?: string
          id?: string
          program_id: string
          send_hour?: number
          week: number
          weekday: number
        }
        Update: {
          account_id?: string
          body?: string
          created_at?: string
          id?: string
          program_id?: string
          send_hour?: number
          week?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "program_messages_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_messages_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "program_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_messages_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      program_sessions: {
        Row: {
          account_id: string
          blocks: Json
          id: string
          program_id: string
          tasks: Json
          title: string
          week: number
          weekday: number
        }
        Insert: {
          account_id: string
          blocks?: Json
          id?: string
          program_id: string
          tasks?: Json
          title?: string
          week?: number
          weekday: number
        }
        Update: {
          account_id?: string
          blocks?: Json
          id?: string
          program_id?: string
          tasks?: Json
          title?: string
          week?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "program_sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_sessions_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "program_summaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_sessions_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          account_id: string
          author: string
          body_zone: string
          created_at: string
          description: string
          id: string
          name: string
          rolling: boolean
          source_ref: string | null
          week_messages: Json
          weeks: number
        }
        Insert: {
          account_id: string
          author?: string
          body_zone?: string
          created_at?: string
          description?: string
          id?: string
          name: string
          rolling?: boolean
          source_ref?: string | null
          week_messages?: Json
          weeks?: number
        }
        Update: {
          account_id?: string
          author?: string
          body_zone?: string
          created_at?: string
          description?: string
          id?: string
          name?: string
          rolling?: boolean
          source_ref?: string | null
          week_messages?: Json
          weeks?: number
        }
        Relationships: [
          {
            foreignKeyName: "programs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      progress_photos: {
        Row: {
          account_id: string
          caption: string
          client_id: string
          created_at: string
          date: string
          id: string
          path: string
        }
        Insert: {
          account_id: string
          caption?: string
          client_id: string
          created_at?: string
          date?: string
          id?: string
          path: string
        }
        Update: {
          account_id?: string
          caption?: string
          client_id?: string
          created_at?: string
          date?: string
          id?: string
          path?: string
        }
        Relationships: [
          {
            foreignKeyName: "progress_photos_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progress_photos_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          account_id: string
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          user_agent: string
          user_id: string
        }
        Insert: {
          account_id: string
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          user_agent?: string
          user_id: string
        }
        Update: {
          account_id?: string
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          user_agent?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ingredients: {
        Row: {
          account_id: string
          food_id: number
          grams: number
          id: number
          note: string
          position: number
          recipe_id: string
        }
        Insert: {
          account_id: string
          food_id: number
          grams: number
          id?: never
          note?: string
          position?: number
          recipe_id: string
        }
        Update: {
          account_id?: string
          food_id?: number
          grams?: number
          id?: never
          note?: string
          position?: number
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ingredients_food_id_fkey"
            columns: ["food_id"]
            isOneToOne: false
            referencedRelation: "foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          account_id: string
          created_at: string
          description: string
          id: string
          name: string
          preparation: string
          servings: number
          tags: string
        }
        Insert: {
          account_id: string
          created_at?: string
          description?: string
          id?: string
          name: string
          preparation?: string
          servings?: number
          tags?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          description?: string
          id?: string
          name?: string
          preparation?: string
          servings?: number
          tags?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_settings: {
        Row: {
          account_id: string
          reward: string
        }
        Insert: {
          account_id: string
          reward?: string
        }
        Update: {
          account_id?: string
          reward?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      reminder_sends: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          day: string
          id: string
          kind: string
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          day: string
          id?: string
          kind: string
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          day?: string
          id?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminder_sends_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminder_sends_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      role_tabs: {
        Row: {
          id: number
          label: string
          position: number
          role: Database["public"]["Enums"]["app_role"]
          tab_key: string
          visible: boolean
        }
        Insert: {
          id?: never
          label: string
          position?: number
          role: Database["public"]["Enums"]["app_role"]
          tab_key: string
          visible?: boolean
        }
        Update: {
          id?: never
          label?: string
          position?: number
          role?: Database["public"]["Enums"]["app_role"]
          tab_key?: string
          visible?: boolean
        }
        Relationships: []
      }
      routine_templates: {
        Row: {
          account_id: string
          author: string
          blocks: Json
          created_at: string
          description: string
          id: string
          name: string
          source_ref: string | null
          tags: string
        }
        Insert: {
          account_id: string
          author?: string
          blocks?: Json
          created_at?: string
          description?: string
          id?: string
          name: string
          source_ref?: string | null
          tags?: string
        }
        Update: {
          account_id?: string
          author?: string
          blocks?: Json
          created_at?: string
          description?: string
          id?: string
          name?: string
          source_ref?: string | null
          tags?: string
        }
        Relationships: [
          {
            foreignKeyName: "routine_templates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      session_bookings: {
        Row: {
          account_id: string
          canceled_at: string | null
          client_id: string
          created_at: string
          id: string
          pack_id: string | null
          promoted_from_waitlist: boolean
          reminder_sent_at: string | null
          session_id: string
          status: string
        }
        Insert: {
          account_id: string
          canceled_at?: string | null
          client_id: string
          created_at?: string
          id?: string
          pack_id?: string | null
          promoted_from_waitlist?: boolean
          reminder_sent_at?: string | null
          session_id: string
          status?: string
        }
        Update: {
          account_id?: string
          canceled_at?: string | null
          client_id?: string
          created_at?: string
          id?: string
          pack_id?: string | null
          promoted_from_waitlist?: boolean
          reminder_sent_at?: string | null
          session_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_bookings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_bookings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_bookings_pack_id_fkey"
            columns: ["pack_id"]
            isOneToOne: false
            referencedRelation: "session_packs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_bookings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "group_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_packs: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          name: string
          total_uses: number
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          name?: string
          total_uses: number
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          name?: string
          total_uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "session_packs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_packs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_packs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      session_waitlist: {
        Row: {
          account_id: string
          client_id: string
          created_at: string
          id: number
          session_id: string
        }
        Insert: {
          account_id: string
          client_id: string
          created_at?: string
          id?: never
          session_id: string
        }
        Update: {
          account_id?: string
          client_id?: string
          created_at?: string
          id?: never
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_waitlist_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_waitlist_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_waitlist_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "group_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      set_logs: {
        Row: {
          account_id: string
          block_index: number
          client_id: string
          completed: boolean
          created_at: string
          exercise_id: number | null
          exercise_index: number
          id: number
          notes: string
          reps: number | null
          session_id: string
          set_no: number
          weight: number | null
        }
        Insert: {
          account_id: string
          block_index?: number
          client_id: string
          completed?: boolean
          created_at?: string
          exercise_id?: number | null
          exercise_index?: number
          id?: never
          notes?: string
          reps?: number | null
          session_id: string
          set_no: number
          weight?: number | null
        }
        Update: {
          account_id?: string
          block_index?: number
          client_id?: string
          completed?: boolean
          created_at?: string
          exercise_id?: number | null
          exercise_index?: number
          id?: never
          notes?: string
          reps?: number | null
          session_id?: string
          set_no?: number
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "set_logs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "set_logs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "set_logs_exercise_id_fkey"
            columns: ["exercise_id"]
            isOneToOne: false
            referencedRelation: "exercises"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "set_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "client_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_events: {
        Row: {
          account_id: string
          attempts: number
          db_result: Json | null
          event_id: string
          id: string
          last_error: string | null
          locked_until: string | null
          outcome: string | null
          processed_at: string | null
          received_at: string
          steps: string[]
          type: string
        }
        Insert: {
          account_id: string
          attempts?: number
          db_result?: Json | null
          event_id: string
          id?: string
          last_error?: string | null
          locked_until?: string | null
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          steps?: string[]
          type?: string
        }
        Update: {
          account_id?: string
          attempts?: number
          db_result?: Json | null
          event_id?: string
          id?: string
          last_error?: string | null
          locked_until?: string | null
          outcome?: string | null
          processed_at?: string | null
          received_at?: string
          steps?: string[]
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "stripe_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      success_stories: {
        Row: {
          account_id: string
          created_at: string
          id: number
          name: string
          notes: string
          problem: string
          video_url: string
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: never
          name: string
          notes?: string
          problem: string
          video_url?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: never
          name?: string
          notes?: string
          problem?: string
          video_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "success_stories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          account_id: string
          assignee_id: string | null
          created_at: string
          created_by: string | null
          done_at: string | null
          due_date: string | null
          id: number
          link: string
          meeting_id: string | null
          recurring: string
          role: Database["public"]["Enums"]["app_role"] | null
          title: string
        }
        Insert: {
          account_id: string
          assignee_id?: string | null
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_date?: string | null
          id?: never
          link?: string
          meeting_id?: string | null
          recurring?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          title: string
        }
        Update: {
          account_id?: string
          assignee_id?: string | null
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          due_date?: string | null
          id?: never
          link?: string
          meeting_id?: string | null
          recurring?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_invoices: {
        Row: {
          account_id: string
          base: number
          buyer: Json
          commission: number
          created_at: string
          id: string
          irpf_pct: number
          month: number
          paid_at: string | null
          sales_total: number
          seller: Json
          status: string
          user_id: string
          year: number
        }
        Insert: {
          account_id: string
          base: number
          buyer?: Json
          commission: number
          created_at?: string
          id?: string
          irpf_pct: number
          month: number
          paid_at?: string | null
          sales_total: number
          seller?: Json
          status?: string
          user_id: string
          year: number
        }
        Update: {
          account_id?: string
          base?: number
          buyer?: Json
          commission?: number
          created_at?: string
          id?: string
          irpf_pct?: number
          month?: number
          paid_at?: string | null
          sales_total?: number
          seller?: Json
          status?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "team_invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invoices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vacations: {
        Row: {
          account_id: string
          created_at: string
          end_date: string
          id: number
          start_date: string
          user_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          end_date: string
          id?: never
          start_date: string
          user_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          end_date?: string
          id?: never
          start_date?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      video_sessions: {
        Row: {
          account_id: string
          author: string
          created_at: string
          description: string
          duration_seconds: number | null
          id: string
          source_ref: string | null
          thumbnail_url: string
          title: string
          url: string
        }
        Insert: {
          account_id: string
          author?: string
          created_at?: string
          description?: string
          duration_seconds?: number | null
          id?: string
          source_ref?: string | null
          thumbnail_url?: string
          title: string
          url: string
        }
        Update: {
          account_id?: string
          author?: string
          created_at?: string
          description?: string
          duration_seconds?: number | null
          id?: string
          source_ref?: string | null
          thumbnail_url?: string
          title?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_sessions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      program_summaries: {
        Row: {
          account_id: string | null
          author: string | null
          body_zone: string | null
          created_at: string | null
          description: string | null
          id: string | null
          message_count: number | null
          name: string | null
          session_count: number | null
          source_ref: string | null
          weeks: number | null
        }
        Insert: {
          account_id?: string | null
          author?: string | null
          body_zone?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          message_count?: never
          name?: string | null
          session_count?: never
          source_ref?: string | null
          weeks?: number | null
        }
        Update: {
          account_id?: string | null
          author?: string | null
          body_zone?: string | null
          created_at?: string | null
          description?: string | null
          id?: string | null
          message_count?: never
          name?: string | null
          session_count?: never
          source_ref?: string | null
          weeks?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "programs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      routine_summaries: {
        Row: {
          account_id: string | null
          author: string | null
          block_count: number | null
          created_at: string | null
          description: string | null
          exercise_count: number | null
          id: string | null
          name: string | null
          source_ref: string | null
          tags: string | null
        }
        Insert: {
          account_id?: string | null
          author?: string | null
          block_count?: never
          created_at?: string | null
          description?: string | null
          exercise_count?: never
          id?: string | null
          name?: string | null
          source_ref?: string | null
          tags?: string | null
        }
        Update: {
          account_id?: string | null
          author?: string | null
          block_count?: never
          created_at?: string | null
          description?: string | null
          exercise_count?: never
          id?: string | null
          name?: string | null
          source_ref?: string | null
          tags?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "routine_templates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_invite_for_user: {
        Args: {
          p_email: string
          p_full_name: string
          p_uid: string
          p_verified: boolean
        }
        Returns: boolean
      }
      account_by_host: { Args: { p_host: string }; Returns: string }
      active_account_for_user: { Args: { p_uid: string }; Returns: string }
      ads_kpis: { Args: { p_from: string; p_to: string }; Returns: Json }
      appointment_public: {
        Args: { p_id: string }
        Returns: {
          closer_name: string
          starts_at: string
        }[]
      }
      assign_coach: {
        Args: { p_client: string; p_coach: string }
        Returns: undefined
      }
      assign_program: {
        Args: { p_client: string; p_program: string; p_start: string }
        Returns: string
      }
      available_group_sessions: {
        Args: never
        Returns: {
          booked: number
          capacity: number
          coach_name: string
          description: string
          duration_min: number
          id: string
          kind: string
          location: string
          meet_link: string
          my_booking_id: string
          my_status: string
          starts_at: string
          title: string
          waitlist_pos: number
        }[]
      }
      available_slots: {
        Args: { days_ahead?: number; p_account: string }
        Returns: {
          closer_id: string
          starts_at: string
        }[]
      }
      book_group_session: {
        Args: { p_client?: string; p_session: string }
        Returns: string
      }
      branding_by_host: { Args: { p_host: string }; Returns: Json }
      branding_for_account: { Args: { p_account: string }; Returns: Json }
      business_kpis: { Args: { p_from: string; p_to: string }; Returns: Json }
      can_access_thread: { Args: { p_thread: string }; Returns: boolean }
      can_manage_client: { Args: { p_patient: string }; Returns: boolean }
      can_manage_meal_plan: { Args: { p_plan: string }; Returns: boolean }
      cancel_group_booking: { Args: { p_booking: string }; Returns: string }
      cancel_group_session: { Args: { p_session: string }; Returns: Json }
      check_booking_rate: {
        Args: {
          p_account: string
          p_email_hash?: string
          p_ip_hash: string
          p_kind: string
        }
        Returns: string
      }
      claim_client: { Args: never; Returns: string }
      commercial_metrics: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      complete_my_session: {
        Args: {
          p_feedback?: string
          p_pain?: number
          p_rpe?: number
          p_session: string
          p_status: string
        }
        Returns: undefined
      }
      complete_onboarding: {
        Args: {
          p_answers: Json
          p_form: string
          p_signature: string
          p_tax_address: string
          p_tax_id: string
          p_tax_name: string
          p_token: string
        }
        Returns: string
      }
      consume_ai_quota: { Args: { p_kind: string }; Returns: boolean }
      create_invoice: { Args: { p_payment: string }; Returns: string }
      create_team_invoice: {
        Args: { p_month: number; p_user: string; p_year: number }
        Returns: string
      }
      current_account_id: { Args: never; Returns: string }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      deactivate_assignment: {
        Args: { p_assignment: string }
        Returns: undefined
      }
      direct_thread: { Args: { p_client: string }; Returns: string }
      duplicate_meal_plan: {
        Args: { p_client?: string; p_name?: string; p_plan: string }
        Returns: string
      }
      evaluate_achievements: { Args: never; Returns: number }
      evaluate_client_risk: {
        Args: never
        Returns: {
          client_id: string
          client_name: string
          coach_id: string
          level: string
          reasons: string[]
        }[]
      }
      finance_summary: { Args: { p_from: string; p_to: string }; Returns: Json }
      food_categories: { Args: never; Returns: string[] }
      gen_referral_code: { Args: never; Returns: string }
      goal_progress: {
        Args: { p_current: number; p_start: number; p_target: number }
        Returns: number
      }
      group_booking_metrics: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      group_stats: { Args: { p_from: string; p_to: string }; Returns: Json }
      health_level_from: {
        Args: { score: number; umbral_ambar: number; umbral_verde: number }
        Returns: string
      }
      is_my_meal_plan: { Args: { p_plan: string }; Returns: boolean }
      is_my_session_booking: { Args: { p_session: string }; Returns: boolean }
      landing_by_host: { Args: { p_host: string }; Returns: Json }
      leave_session_waitlist: {
        Args: { p_client?: string; p_session: string }
        Returns: undefined
      }
      link_client_for_user: {
        Args: { p_eligible: boolean; p_email: string; p_uid: string }
        Returns: string
      }
      meal_plan_of_day: { Args: { p_day: string }; Returns: string }
      meal_plan_of_meal: { Args: { p_meal: string }; Returns: string }
      member_sales: {
        Args: { p_month: number; p_user: string; p_year: number }
        Returns: number
      }
      my_accounts: { Args: never; Returns: Json }
      my_branding: { Args: never; Returns: Json }
      my_client_id: { Args: never; Returns: string }
      my_compensation: { Args: never; Returns: Json }
      my_direct_thread: { Args: never; Returns: string }
      my_referred_count: { Args: never; Returns: number }
      my_role: { Args: never; Returns: Database["public"]["Enums"]["app_role"] }
      my_unread_by_thread: {
        Args: never
        Returns: {
          thread_id: string
          unread: number
        }[]
      }
      my_unread_messages: { Args: never; Returns: number }
      my_week_messages: {
        Args: never
        Returns: {
          message: string
        }[]
      }
      panel_kpis: { Args: { p_debtors_limit?: number }; Returns: Json }
      pick_client_pack: {
        Args: { p_client: string; p_when: string }
        Returns: string
      }
      profile_id_by_email: { Args: { p_email: string }; Returns: string }
      progress_pct: {
        Args: { g: Database["public"]["Tables"]["client_goals"]["Row"] }
        Returns: number
      }
      provision_account: {
        Args: {
          p_admin_email: string
          p_custom_domain?: string
          p_name: string
          p_slug: string
        }
        Returns: string
      }
      register_device_token: {
        Args: {
          p_modelo?: string
          p_plataforma: string
          p_token: string
          p_version_app?: string
        }
        Returns: undefined
      }
      register_vacation: {
        Args: { p_end: string; p_start: string; p_user: string }
        Returns: number
      }
      schema_version: { Args: never; Returns: string }
      search_foods: {
        Args: { p_query?: string }
        Returns: {
          account_id: string | null
          carbs_g: number
          category: string
          created_at: string
          fat_g: number
          fiber_g: number
          id: number
          kcal: number
          name: string
          off_code: string
          protein_g: number
          source: string
          unit_grams: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "foods"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      send_broadcast: {
        Args: {
          p_body: string
          p_plan?: string
          p_program?: string
          p_status?: Database["public"]["Enums"]["client_status"]
        }
        Returns: number
      }
      session_booked_counts: {
        Args: { p_from: string }
        Returns: {
          booked: number
          session_id: string
          waiting: number
        }[]
      }
      session_roster: {
        Args: { p_session: string }
        Returns: {
          booking_id: string
          client_id: string
          client_name: string
          created_at: string
          has_pack: boolean
          promoted: boolean
          status: string
          waitlist_id: number
        }[]
      }
      set_active_account: { Args: { p_account: string }; Returns: Json }
      set_booking_attendance: {
        Args: { p_booking: string; p_status: string }
        Returns: undefined
      }
      set_landing_data_key: {
        Args: { p_key: string; p_value: string }
        Returns: undefined
      }
      stripe_apply_checkout_paid: {
        Args: {
          p_account: string
          p_amount_cents: number
          p_currency: string
          p_event_id: string
          p_payment: string
          p_payment_link: string
          p_subscription: string
        }
        Returns: Json
      }
      stripe_apply_invoice_failed: {
        Args: {
          p_account: string
          p_amount_due_cents: number
          p_attempt: number
          p_event_id: string
          p_hosted_url: string
          p_invoice: string
          p_next_retry: string
          p_subscription: string
        }
        Returns: Json
      }
      stripe_apply_invoice_paid: {
        Args: {
          p_account: string
          p_amount_cents: number
          p_currency: string
          p_event_id: string
          p_invoice: string
          p_subscription: string
        }
        Returns: Json
      }
      stripe_apply_subscription_delinquent: {
        Args: {
          p_account: string
          p_event_id: string
          p_status: string
          p_subscription: string
        }
        Returns: Json
      }
      stripe_event_claim: {
        Args: { p_account: string; p_event_id: string; p_type: string }
        Returns: Json
      }
      stripe_event_lock: {
        Args: { p_account: string; p_event_id: string }
        Returns: {
          account_id: string
          attempts: number
          db_result: Json | null
          event_id: string
          id: string
          last_error: string | null
          locked_until: string | null
          outcome: string | null
          processed_at: string | null
          received_at: string
          steps: string[]
          type: string
        }
        SetofOptions: {
          from: "*"
          to: "stripe_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      stripe_notify_team: {
        Args: {
          p_account: string
          p_body: string
          p_coach: string
          p_link: string
          p_title: string
        }
        Returns: undefined
      }
      stripe_plan_progress: {
        Args: { p_account: string; p_client: string; p_plan: string }
        Returns: Json
      }
      submit_form_request: {
        Args: { p_answers: Json; p_request: string }
        Returns: string
      }
      thread_member_names: {
        Args: { p_thread: string }
        Returns: {
          name: string
          user_id: string
        }[]
      }
      unregister_device_token: { Args: { p_token: string }; Returns: undefined }
      update_my_profile: {
        Args: {
          p_daily_reminder: boolean
          p_phone: string
          p_tax_address: string
          p_tax_id: string
          p_tax_name: string
        }
        Returns: undefined
      }
      worst_health_level: { Args: { levels: string[] }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "comercial" | "coach"
      appointment_status: "agendada" | "realizada" | "no_acude" | "cancelada"
      chat_thread_kind: "directo" | "grupo"
      client_status: "por_asignar" | "activo" | "pausado" | "finalizado"
      lead_status:
        | "sin_contactar"
        | "avisado"
        | "caso_enviado"
        | "recordado"
        | "vendido"
        | "perdido"
        | "cancelado"
        | "no_acude"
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
      app_role: ["admin", "comercial", "coach"],
      appointment_status: ["agendada", "realizada", "no_acude", "cancelada"],
      chat_thread_kind: ["directo", "grupo"],
      client_status: ["por_asignar", "activo", "pausado", "finalizado"],
      lead_status: [
        "sin_contactar",
        "avisado",
        "caso_enviado",
        "recordado",
        "vendido",
        "perdido",
        "cancelado",
        "no_acude",
      ],
    },
  },
} as const


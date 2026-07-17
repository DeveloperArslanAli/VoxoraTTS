/**
 * Supabase Database TypeScript Definitions
 *
 * This file is a MANUAL STUB matching 07-DATABASE-SCHEMA.md.
 * It will be replaced by auto-generated types once the database
 * is live:
 *
 *   npm run db:types
 *
 * @see docs/07-DATABASE-SCHEMA.md
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          role: Database['public']['Enums']['role_enum'];
          status: Database['public']['Enums']['status_enum'];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          avatar_url?: string | null;
          role?: Database['public']['Enums']['role_enum'];
          status?: Database['public']['Enums']['status_enum'];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          avatar_url?: string | null;
          role?: Database['public']['Enums']['role_enum'];
          status?: Database['public']['Enums']['status_enum'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_id_fkey';
            columns: ['id'];
            isOneToOne: true;
            referencedRelation: 'users';
            referencedColumns: ['id'];
          },
        ];
      };
      admin_audit_logs: {
        Row: {
          id: string;
          admin_user_id: string;
          target_user_id: string;
          action:
            | 'role_changed'
            | 'status_changed'
            | 'provider_config_updated'
            | 'provider_circuit_config_updated'
            | 'provider_circuit_override'
            | 'plan_config_updated';
          before_value: string | null;
          after_value: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          admin_user_id: string;
          target_user_id: string;
          action:
            | 'role_changed'
            | 'status_changed'
            | 'provider_config_updated'
            | 'provider_circuit_config_updated'
            | 'provider_circuit_override'
            | 'plan_config_updated';
          before_value?: string | null;
          after_value?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          admin_user_id?: string;
          target_user_id?: string;
          action?:
            | 'role_changed'
            | 'status_changed'
            | 'provider_config_updated'
            | 'provider_circuit_config_updated'
            | 'provider_circuit_override'
            | 'plan_config_updated';
          before_value?: string | null;
          after_value?: string | null;
          metadata?: Json;
        };
        Relationships: [
          {
            foreignKeyName: 'admin_audit_logs_admin_user_id_fkey';
            columns: ['admin_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'admin_audit_logs_target_user_id_fkey';
            columns: ['target_user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      plans: {
        Row: {
          id: string;
          name: string;
          slug: string;
          price_pkr: number;
          monthly_tokens: number;
          max_voice_profiles: number;
          provider_quality: string;
          queue_priority: string;
          features: Json;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          price_pkr: number;
          monthly_tokens: number;
          max_voice_profiles: number;
          provider_quality?: string;
          queue_priority?: string;
          features?: Json;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          price_pkr?: number;
          monthly_tokens?: number;
          max_voice_profiles?: number;
          provider_quality?: string;
          queue_priority?: string;
          features?: Json;
          is_active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          plan_id: string;
          token_balance: number;
          tokens_used: number;
          billing_cycle_day: number;
          status: Database['public']['Enums']['sub_status_enum'];
          started_at: string;
          expires_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          plan_id: string;
          token_balance?: number;
          tokens_used?: number;
          billing_cycle_day: number;
          status?: Database['public']['Enums']['sub_status_enum'];
          started_at?: string;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          plan_id?: string;
          token_balance?: number;
          tokens_used?: number;
          billing_cycle_day?: number;
          status?: Database['public']['Enums']['sub_status_enum'];
          expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'subscriptions_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
        ];
      };
      credit_transactions: {
        Row: {
          id: string;
          user_id: string;
          type: Database['public']['Enums']['txn_type_enum'];
          amount: number;
          balance_after: number;
          reference_id: string | null;
          description: string | null;
          idempotency_key: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: Database['public']['Enums']['txn_type_enum'];
          amount: number;
          balance_after: number;
          reference_id?: string | null;
          description?: string | null;
          idempotency_key?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          type?: Database['public']['Enums']['txn_type_enum'];
          amount?: number;
          balance_after?: number;
          reference_id?: string | null;
          description?: string | null;
          idempotency_key?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'credit_transactions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      voice_profiles: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          model_type: Database['public']['Enums']['voice_model_type'];
          status: Database['public']['Enums']['voice_status_enum'];
          sample_storage_path: string | null;
          sample_duration_seconds: number | null;
          embedding_data: Json | null;
          provider_voice_id: string | null;
          provider_id: string | null;
          is_favorite: boolean;
          usage_count: number;
          last_used_at: string | null;
          metadata: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          description?: string | null;
          model_type?: Database['public']['Enums']['voice_model_type'];
          status?: Database['public']['Enums']['voice_status_enum'];
          sample_storage_path?: string | null;
          sample_duration_seconds?: number | null;
          embedding_data?: Json | null;
          provider_voice_id?: string | null;
          provider_id?: string | null;
          is_favorite?: boolean;
          usage_count?: number;
          last_used_at?: string | null;
          metadata?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          name?: string;
          description?: string | null;
          model_type?: Database['public']['Enums']['voice_model_type'];
          status?: Database['public']['Enums']['voice_status_enum'];
          sample_storage_path?: string | null;
          sample_duration_seconds?: number | null;
          embedding_data?: Json | null;
          provider_voice_id?: string | null;
          provider_id?: string | null;
          is_favorite?: boolean;
          usage_count?: number;
          last_used_at?: string | null;
          metadata?: Json | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'voice_profiles_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'voice_profiles_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'provider_config';
            referencedColumns: ['id'];
          },
        ];
      };
      style_presets: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string;
          is_system: boolean;
          is_premium_only: boolean;
          user_id: string | null;
          parameters: Json;
          icon: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string;
          is_system?: boolean;
          is_premium_only?: boolean;
          user_id?: string | null;
          parameters?: Json;
          icon?: string;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          description?: string;
          is_system?: boolean;
          is_premium_only?: boolean;
          user_id?: string | null;
          parameters?: Json;
          icon?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'style_presets_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      usage_logs: {
        Row: {
          id: string;
          user_id: string;
          type: Database['public']['Enums']['gen_type_enum'];
          tokens_consumed: number;
          provider_used: string | null;
          latency_ms: number | null;
          status: Database['public']['Enums']['gen_status_enum'];
          input_chars: number;
          output_format: string | null;
          voice_profile_id: string | null;
          style_preset: string | null;
          style_params: Json | null;
          error_message: string | null;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: Database['public']['Enums']['gen_type_enum'];
          tokens_consumed: number;
          provider_used?: string | null;
          latency_ms?: number | null;
          status?: Database['public']['Enums']['gen_status_enum'];
          input_chars: number;
          output_format?: string | null;
          voice_profile_id?: string | null;
          style_preset?: string | null;
          style_params?: Json | null;
          error_message?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          type?: Database['public']['Enums']['gen_type_enum'];
          tokens_consumed?: number;
          provider_used?: string | null;
          latency_ms?: number | null;
          status?: Database['public']['Enums']['gen_status_enum'];
          input_chars?: number;
          output_format?: string | null;
          voice_profile_id?: string | null;
          style_preset?: string | null;
          style_params?: Json | null;
          error_message?: string | null;
          metadata?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'usage_logs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'usage_logs_voice_profile_id_fkey';
            columns: ['voice_profile_id'];
            isOneToOne: false;
            referencedRelation: 'voice_profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      audio_files: {
        Row: {
          id: string;
          user_id: string;
          usage_log_id: string;
          storage_path: string;
          format: string;
          duration_sec: number | null;
          file_size_bytes: number | null;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          usage_log_id: string;
          storage_path: string;
          format: string;
          duration_sec?: number | null;
          file_size_bytes?: number | null;
          expires_at: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          usage_log_id?: string;
          storage_path?: string;
          format?: string;
          duration_sec?: number | null;
          file_size_bytes?: number | null;
          expires_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'audio_files_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'audio_files_usage_log_id_fkey';
            columns: ['usage_log_id'];
            isOneToOne: false;
            referencedRelation: 'usage_logs';
            referencedColumns: ['id'];
          },
        ];
      };
      storage_retention_policies: {
        Row: {
          bucket: 'audio' | 'voices' | 'tmp';
          max_age_days: number;
          max_size_mb: number;
          auto_cleanup: boolean;
          cleanup_schedule: 'hourly' | 'daily' | 'weekly' | 'manual';
          protect_premium: boolean;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          bucket: 'audio' | 'voices' | 'tmp';
          max_age_days: number;
          max_size_mb: number;
          auto_cleanup?: boolean;
          cleanup_schedule?: 'hourly' | 'daily' | 'weekly' | 'manual';
          protect_premium?: boolean;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          max_age_days?: number;
          max_size_mb?: number;
          auto_cleanup?: boolean;
          cleanup_schedule?: 'hourly' | 'daily' | 'weekly' | 'manual';
          protect_premium?: boolean;
          updated_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'storage_retention_policies_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      monitoring_health_checks: {
        Row: {
          id: string;
          component:
            | 'supabase_database'
            | 'supabase_auth'
            | 'supabase_storage'
            | 'tts_provider_primary'
            | 'tts_provider_backup'
            | 'vercel_functions';
          is_healthy: boolean;
          latency_ms: number | null;
          details: Json;
          checked_at: string;
        };
        Insert: {
          id?: string;
          component:
            | 'supabase_database'
            | 'supabase_auth'
            | 'supabase_storage'
            | 'tts_provider_primary'
            | 'tts_provider_backup'
            | 'vercel_functions';
          is_healthy: boolean;
          latency_ms?: number | null;
          details?: Json;
          checked_at?: string;
        };
        Update: {
          component?:
            | 'supabase_database'
            | 'supabase_auth'
            | 'supabase_storage'
            | 'tts_provider_primary'
            | 'tts_provider_backup'
            | 'vercel_functions';
          is_healthy?: boolean;
          latency_ms?: number | null;
          details?: Json;
          checked_at?: string;
        };
        Relationships: [];
      };
      monitoring_alert_rules: {
        Row: {
          id: string;
          component: 'database' | 'auth' | 'storage_any' | 'tts_provider' | 'api' | 'queue';
          metric: 'latency' | 'error_rate' | 'storage' | 'queue_depth';
          operator: '>' | '<' | '>=';
          threshold: number;
          unit: 'ms' | '%' | 'MB' | 'count';
          severity: 'warning' | 'critical';
          enabled: boolean;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          component: 'database' | 'auth' | 'storage_any' | 'tts_provider' | 'api' | 'queue';
          metric: 'latency' | 'error_rate' | 'storage' | 'queue_depth';
          operator: '>' | '<' | '>=';
          threshold: number;
          unit: 'ms' | '%' | 'MB' | 'count';
          severity: 'warning' | 'critical';
          enabled?: boolean;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          component?: 'database' | 'auth' | 'storage_any' | 'tts_provider' | 'api' | 'queue';
          metric?: 'latency' | 'error_rate' | 'storage' | 'queue_depth';
          operator?: '>' | '<' | '>=';
          threshold?: number;
          unit?: 'ms' | '%' | 'MB' | 'count';
          severity?: 'warning' | 'critical';
          enabled?: boolean;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'monitoring_alert_rules_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'monitoring_alert_rules_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      monitoring_alerts: {
        Row: {
          id: string;
          rule_id: string | null;
          component: string;
          metric: 'latency' | 'error_rate' | 'storage' | 'queue_depth';
          current_value: number;
          threshold: number;
          unit: 'ms' | '%' | 'MB' | 'count';
          severity: 'warning' | 'critical';
          status: 'active' | 'acknowledged' | 'resolved';
          message: string;
          note: string | null;
          triggered_at: string;
          acknowledged_at: string | null;
          acknowledged_by: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          rule_id?: string | null;
          component: string;
          metric: 'latency' | 'error_rate' | 'storage' | 'queue_depth';
          current_value: number;
          threshold: number;
          unit: 'ms' | '%' | 'MB' | 'count';
          severity: 'warning' | 'critical';
          status?: 'active' | 'acknowledged' | 'resolved';
          message: string;
          note?: string | null;
          triggered_at?: string;
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          updated_at?: string;
        };
        Update: {
          rule_id?: string | null;
          component?: string;
          metric?: 'latency' | 'error_rate' | 'storage' | 'queue_depth';
          current_value?: number;
          threshold?: number;
          unit?: 'ms' | '%' | 'MB' | 'count';
          severity?: 'warning' | 'critical';
          status?: 'active' | 'acknowledged' | 'resolved';
          message?: string;
          note?: string | null;
          triggered_at?: string;
          acknowledged_at?: string | null;
          acknowledged_by?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'monitoring_alerts_rule_id_fkey';
            columns: ['rule_id'];
            isOneToOne: false;
            referencedRelation: 'monitoring_alert_rules';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'monitoring_alerts_acknowledged_by_fkey';
            columns: ['acknowledged_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'monitoring_alerts_resolved_by_fkey';
            columns: ['resolved_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      video_jobs: {
        Row: {
          id: string;
          user_id: string;
          audio_file_id: string | null;
          status: Database['public']['Enums']['video_job_status'];
          resolution: Database['public']['Enums']['video_resolution'];
          title: string | null;
          input_text: string | null;
          media_asset_id: string | null;
          template_id: string | null;
          text_overlay: string | null;
          text_position: Database['public']['Enums']['text_position'];
          output_url: string | null;
          output_size_bytes: number | null;
          duration_seconds: number | null;
          tokens_charged: number;
          error_message: string | null;
          started_at: string | null;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          audio_file_id?: string | null;
          status?: Database['public']['Enums']['video_job_status'];
          resolution?: Database['public']['Enums']['video_resolution'];
          title?: string | null;
          input_text?: string | null;
          media_asset_id?: string | null;
          template_id?: string | null;
          text_overlay?: string | null;
          text_position?: Database['public']['Enums']['text_position'];
          output_url?: string | null;
          output_size_bytes?: number | null;
          duration_seconds?: number | null;
          tokens_charged?: number;
          error_message?: string | null;
          started_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          audio_file_id?: string | null;
          status?: Database['public']['Enums']['video_job_status'];
          resolution?: Database['public']['Enums']['video_resolution'];
          title?: string | null;
          input_text?: string | null;
          media_asset_id?: string | null;
          template_id?: string | null;
          text_overlay?: string | null;
          text_position?: Database['public']['Enums']['text_position'];
          output_url?: string | null;
          output_size_bytes?: number | null;
          duration_seconds?: number | null;
          tokens_charged?: number;
          error_message?: string | null;
          started_at?: string | null;
          completed_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'video_jobs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'video_jobs_audio_file_id_fkey';
            columns: ['audio_file_id'];
            isOneToOne: false;
            referencedRelation: 'audio_files';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'video_jobs_media_asset_id_fkey';
            columns: ['media_asset_id'];
            isOneToOne: false;
            referencedRelation: 'media_assets';
            referencedColumns: ['id'];
          },
        ];
      };
      media_assets: {
        Row: {
          id: string;
          user_id: string | null;
          type: Database['public']['Enums']['media_type'];
          name: string;
          description: string | null;
          storage_path: string;
          mime_type: string;
          size_bytes: number;
          width: number | null;
          height: number | null;
          duration_seconds: number | null;
          thumbnail_path: string | null;
          is_system: boolean;
          category: string | null;
          tags: string[];
          usage_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          type: Database['public']['Enums']['media_type'];
          name: string;
          description?: string | null;
          storage_path: string;
          mime_type: string;
          size_bytes: number;
          width?: number | null;
          height?: number | null;
          duration_seconds?: number | null;
          thumbnail_path?: string | null;
          is_system?: boolean;
          category?: string | null;
          tags?: string[];
          usage_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string | null;
          type?: Database['public']['Enums']['media_type'];
          name?: string;
          description?: string | null;
          storage_path?: string;
          mime_type?: string;
          size_bytes?: number;
          width?: number | null;
          height?: number | null;
          duration_seconds?: number | null;
          thumbnail_path?: string | null;
          is_system?: boolean;
          category?: string | null;
          tags?: string[];
          usage_count?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'media_assets_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      media_templates: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          category: string;
          storage_path: string;
          thumbnail_path: string;
          media_type: Database['public']['Enums']['media_type'];
          width: number;
          height: number;
          duration_seconds: number | null;
          is_animated: boolean;
          is_premium: boolean;
          tags: string[];
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          category: string;
          storage_path: string;
          thumbnail_path: string;
          media_type: Database['public']['Enums']['media_type'];
          width: number;
          height: number;
          duration_seconds?: number | null;
          is_animated?: boolean;
          is_premium?: boolean;
          tags?: string[];
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          description?: string | null;
          category?: string;
          storage_path?: string;
          thumbnail_path?: string;
          media_type?: Database['public']['Enums']['media_type'];
          width?: number;
          height?: number;
          duration_seconds?: number | null;
          is_animated?: boolean;
          is_premium?: boolean;
          tags?: string[];
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      provider_config: {
        Row: {
          id: string;
          name: string;
          slug: string;
          enabled: boolean;
          weight: number;
          priority: number;
          quality_tier: string;
          cost_per_token: number;
          api_endpoint: string | null;
          capabilities: Json;
          config: Json;
          timeout_ms: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          enabled?: boolean;
          weight?: number;
          priority?: number;
          quality_tier?: string;
          cost_per_token?: number;
          api_endpoint?: string | null;
          capabilities?: Json;
          config?: Json;
          timeout_ms?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          enabled?: boolean;
          weight?: number;
          priority?: number;
          quality_tier?: string;
          cost_per_token?: number;
          api_endpoint?: string | null;
          capabilities?: Json;
          config?: Json;
          timeout_ms?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      provider_health: {
        Row: {
          id: string;
          provider_id: string;
          status: Database['public']['Enums']['health_status_enum'];
          latency_ms: number | null;
          success_rate: number | null;
          failure_count: number;
          circuit_state: Database['public']['Enums']['circuit_enum'];
          last_checked_at: string | null;
          last_failure_at: string | null;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          provider_id: string;
          status: Database['public']['Enums']['health_status_enum'];
          latency_ms?: number | null;
          success_rate?: number | null;
          failure_count?: number;
          circuit_state?: Database['public']['Enums']['circuit_enum'];
          last_checked_at?: string | null;
          last_failure_at?: string | null;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: {
          provider_id?: string;
          status?: Database['public']['Enums']['health_status_enum'];
          latency_ms?: number | null;
          success_rate?: number | null;
          failure_count?: number;
          circuit_state?: Database['public']['Enums']['circuit_enum'];
          last_checked_at?: string | null;
          last_failure_at?: string | null;
          metadata?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'provider_health_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'provider_config';
            referencedColumns: ['id'];
          },
        ];
      };
      provider_health_logs: {
        Row: {
          id: string;
          provider_id: string;
          is_healthy: boolean;
          latency_ms: number | null;
          error_message: string | null;
          event_type:
            | 'health_check'
            | 'opened'
            | 'closed'
            | 'half_open'
            | 'manual_open'
            | 'manual_close'
            | 'reset';
          trigger_mode: 'auto' | 'manual';
          details: Json;
          checked_at: string;
        };
        Insert: {
          id?: string;
          provider_id: string;
          is_healthy: boolean;
          latency_ms?: number | null;
          error_message?: string | null;
          event_type?:
            | 'health_check'
            | 'opened'
            | 'closed'
            | 'half_open'
            | 'manual_open'
            | 'manual_close'
            | 'reset';
          trigger_mode?: 'auto' | 'manual';
          details?: Json;
          checked_at?: string;
        };
        Update: {
          provider_id?: string;
          is_healthy?: boolean;
          latency_ms?: number | null;
          error_message?: string | null;
          event_type?:
            | 'health_check'
            | 'opened'
            | 'closed'
            | 'half_open'
            | 'manual_open'
            | 'manual_close'
            | 'reset';
          trigger_mode?: 'auto' | 'manual';
          details?: Json;
          checked_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'provider_health_logs_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'provider_config';
            referencedColumns: ['id'];
          },
        ];
      };
      tts_jobs: {
        Row: {
          id: string;
          user_id: string;
          subscription_id: string;
          status: Database['public']['Enums']['tts_job_status'];
          priority: number;
          input_text: string;
          input_chars: number;
          voice_id: string | null;
          style_id: string | null;
          output_format: string;
          quality: string;
          tokens_charged: number;
          idempotency_key: string;
          provider_id: string | null;
          audio_url: string | null;
          audio_duration_seconds: number | null;
          error_message: string | null;
          attempts: number;
          max_attempts: number;
          started_at: string | null;
          completed_at: string | null;
          fallback_from: string | null;
          fallback_to: string | null;
          fallback_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          subscription_id: string;
          status?: Database['public']['Enums']['tts_job_status'];
          priority?: number;
          input_text: string;
          input_chars: number;
          voice_id?: string | null;
          style_id?: string | null;
          output_format?: string;
          quality?: string;
          tokens_charged: number;
          idempotency_key: string;
          provider_id?: string | null;
          audio_url?: string | null;
          audio_duration_seconds?: number | null;
          error_message?: string | null;
          attempts?: number;
          max_attempts?: number;
          started_at?: string | null;
          completed_at?: string | null;
          fallback_from?: string | null;
          fallback_to?: string | null;
          fallback_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          subscription_id?: string;
          status?: Database['public']['Enums']['tts_job_status'];
          priority?: number;
          input_text?: string;
          input_chars?: number;
          voice_id?: string | null;
          style_id?: string | null;
          output_format?: string;
          quality?: string;
          tokens_charged?: number;
          idempotency_key?: string;
          provider_id?: string | null;
          audio_url?: string | null;
          audio_duration_seconds?: number | null;
          error_message?: string | null;
          attempts?: number;
          max_attempts?: number;
          started_at?: string | null;
          completed_at?: string | null;
          fallback_from?: string | null;
          fallback_to?: string | null;
          fallback_reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tts_jobs_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tts_jobs_subscription_id_fkey';
            columns: ['subscription_id'];
            isOneToOne: false;
            referencedRelation: 'subscriptions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tts_jobs_voice_id_fkey';
            columns: ['voice_id'];
            isOneToOne: false;
            referencedRelation: 'voice_profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'tts_jobs_provider_id_fkey';
            columns: ['provider_id'];
            isOneToOne: false;
            referencedRelation: 'provider_config';
            referencedColumns: ['id'];
          },
        ];
      };
      system_voices: {
        Row: {
          id: string;
          name: string;
          provider_name: string;
          provider_voice_id: string;
          language: string;
          gender: 'male' | 'female' | 'neutral';
          description: string | null;
          preview_url: string | null;
          tags: string[];
          is_active: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          provider_name: string;
          provider_voice_id: string;
          language?: string;
          gender?: 'male' | 'female' | 'neutral';
          description?: string | null;
          preview_url?: string | null;
          tags?: string[];
          is_active?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          name?: string;
          provider_name?: string;
          provider_voice_id?: string;
          language?: string;
          gender?: 'male' | 'female' | 'neutral';
          description?: string | null;
          preview_url?: string | null;
          tags?: string[];
          is_active?: boolean;
          sort_order?: number;
        };
        Relationships: [];
      };
      voice_favorites: {
        Row: {
          id: string;
          user_id: string;
          voice_type: 'system' | 'cloned';
          voice_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          voice_type: 'system' | 'cloned';
          voice_id: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          voice_type?: 'system' | 'cloned';
          voice_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'voice_favorites_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      deduct_tokens: {
        Args: {
          p_user_id: string;
          p_amount: number;
          p_reference_id?: string;
          p_description?: string;
          p_idempotency_key?: string;
        };
        Returns: {
          success: boolean;
          new_balance: number;
          message: string;
        }[];
      };
      admin_adjust_tokens: {
        Args: {
          p_admin_user_id: string;
          p_user_id: string;
          p_amount: number;
          p_reason?: string;
          p_idempotency_key?: string;
          p_reference_id?: string;
        };
        Returns: {
          success: boolean;
          new_balance: number;
          applied_amount: number;
          transaction_id: string | null;
          message: string | null;
        }[];
      };
      get_audio_storage_bytes: {
        Args: Record<string, never>;
        Returns: number;
      };
      refund_tokens: {
        Args: {
          p_user_id: string;
          p_amount: number;
          p_reference_id?: string;
          p_description?: string;
          p_idempotency_key?: string;
        };
        Returns: {
          success: boolean;
          new_balance: number;
        }[];
      };
      reset_monthly_tokens: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      check_voice_profile_limit: {
        Args: {
          p_user_id: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      role_enum: 'user' | 'admin';
      status_enum: 'active' | 'disabled';
      sub_status_enum: 'active' | 'paused' | 'cancelled' | 'expired';
      txn_type_enum: 'deduction' | 'refund' | 'monthly_reset' | 'manual_adjustment';
      voice_model_type: 'cloned' | 'system' | 'imported';
      voice_status_enum: 'pending' | 'processing' | 'ready' | 'failed';
      gen_type_enum: 'tts' | 'clone' | 'style' | 'video';
      gen_status_enum: 'pending' | 'processing' | 'completed' | 'failed';
      job_status_enum: 'pending' | 'processing' | 'completed' | 'failed';
      tts_job_status: 'pending' | 'processing' | 'completed' | 'failed' | 'timeout';
      health_status_enum: 'healthy' | 'degraded' | 'unhealthy' | 'offline';
      circuit_enum: 'closed' | 'open' | 'half_open';
      // Video generation enums (S4.01)
      video_job_status:
        | 'pending'
        | 'processing'
        | 'rendering'
        | 'complete'
        | 'failed'
        | 'cancelled';
      video_resolution: '720p' | '1080p';
      media_type: 'image' | 'video' | 'template';
      text_position:
        | 'top-left'
        | 'top-center'
        | 'top-right'
        | 'center-left'
        | 'center'
        | 'center-right'
        | 'bottom-left'
        | 'bottom-center'
        | 'bottom-right';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

/**
 * Convenience type helpers for use throughout the application.
 */
export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
export type InsertTables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];
export type UpdateTables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];
export type Enums<T extends keyof Database['public']['Enums']> = Database['public']['Enums'][T];

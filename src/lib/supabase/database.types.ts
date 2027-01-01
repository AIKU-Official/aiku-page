export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      active_ob_members: {
        Row: {
          created_at: string;
          member_id: string;
        };
        Insert: {
          created_at?: string;
          member_id: string;
        };
        Update: {
          created_at?: string;
          member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "active_ob_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_programs: {
        Row: {
          code: string;
          name: string;
          sort_order: number;
        };
        Insert: {
          code: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          code?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      activity_sessions: {
        Row: {
          created_at: string;
          ends_on: string | null;
          held_on: string;
          id: string;
          kind: string;
          note: string | null;
          notion_page_id: string | null;
          number: number | null;
          run_id: string | null;
          season_id: string;
          source_key: string | null;
          title: string;
        };
        Insert: {
          created_at?: string;
          ends_on?: string | null;
          held_on: string;
          id?: string;
          kind: string;
          note?: string | null;
          notion_page_id?: string | null;
          number?: number | null;
          run_id?: string | null;
          season_id: string;
          source_key?: string | null;
          title: string;
        };
        Update: {
          created_at?: string;
          ends_on?: string | null;
          held_on?: string;
          id?: string;
          kind?: string;
          note?: string | null;
          notion_page_id?: string | null;
          number?: number | null;
          run_id?: string | null;
          season_id?: string;
          source_key?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activity_sessions_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "session_kinds";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "activity_sessions_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "program_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activity_sessions_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_change_batches: {
        Row: {
          created_at: string;
          id: string;
          member_id: string | null;
          reverts: string | null;
          summary: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          member_id?: string | null;
          reverts?: string | null;
          summary?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          member_id?: string | null;
          reverts?: string | null;
          summary?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "admin_change_batches_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "admin_change_batches_reverts_fkey";
            columns: ["reverts"];
            isOneToOne: true;
            referencedRelation: "admin_change_batches";
            referencedColumns: ["id"];
          },
        ];
      };
      admin_change_log: {
        Row: {
          batch_id: string;
          id: number;
          new_row: Json | null;
          old_row: Json | null;
          op: string;
          table_name: string;
        };
        Insert: {
          batch_id: string;
          id?: never;
          new_row?: Json | null;
          old_row?: Json | null;
          op: string;
          table_name: string;
        };
        Update: {
          batch_id?: string;
          id?: never;
          new_row?: Json | null;
          old_row?: Json | null;
          op?: string;
          table_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "admin_change_log_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "admin_change_batches";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_applications: {
        Row: {
          aikuthon_id: string;
          contests: string;
          created_at: string;
          id: string;
          major: string;
          member_id: string;
          school_year: number;
          study: string;
          updated_at: string;
        };
        Insert: {
          aikuthon_id: string;
          contests: string;
          created_at?: string;
          id?: string;
          major: string;
          member_id: string;
          school_year: number;
          study: string;
          updated_at?: string;
        };
        Update: {
          aikuthon_id?: string;
          contests?: string;
          created_at?: string;
          id?: string;
          major?: string;
          member_id?: string;
          school_year?: number;
          study?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_applications_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "aikuthon_applications_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_award_members: {
        Row: {
          award_id: string;
          created_at: string;
          id: string;
          member_id: string | null;
          name: string;
          sort_order: number;
        };
        Insert: {
          award_id: string;
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name: string;
          sort_order?: number;
        };
        Update: {
          award_id?: string;
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_award_members_award_id_fkey";
            columns: ["award_id"];
            isOneToOne: false;
            referencedRelation: "aikuthon_awards";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "aikuthon_award_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_awards: {
        Row: {
          aikuthon_id: string;
          created_at: string;
          id: string;
          prize: string;
          rank: number;
          sort_order: number;
          team_name: string;
        };
        Insert: {
          aikuthon_id: string;
          created_at?: string;
          id?: string;
          prize?: string;
          rank: number;
          sort_order?: number;
          team_name?: string;
        };
        Update: {
          aikuthon_id?: string;
          created_at?: string;
          id?: string;
          prize?: string;
          rank?: number;
          sort_order?: number;
          team_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_awards_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_organizers: {
        Row: {
          aikuthon_id: string;
          created_at: string;
          id: string;
          member_id: string | null;
          name: string;
          sort_order: number;
        };
        Insert: {
          aikuthon_id: string;
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name: string;
          sort_order?: number;
        };
        Update: {
          aikuthon_id?: string;
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_organizers_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "aikuthon_organizers_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_partners: {
        Row: {
          aikuthon_id: string;
          created_at: string;
          id: string;
          name: string;
          role: string;
          sort_order: number;
        };
        Insert: {
          aikuthon_id: string;
          created_at?: string;
          id?: string;
          name: string;
          role: string;
          sort_order?: number;
        };
        Update: {
          aikuthon_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          role?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_partners_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_tags: {
        Row: {
          aikuthon_id: string;
          sort_order: number;
          tag_id: string;
        };
        Insert: {
          aikuthon_id: string;
          sort_order?: number;
          tag_id: string;
        };
        Update: {
          aikuthon_id?: string;
          sort_order?: number;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_tags_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "aikuthon_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_team_members: {
        Row: {
          aikuthon_id: string;
          id: string;
          member_id: string;
          name: string;
          sort_order: number;
          team_id: string;
        };
        Insert: {
          aikuthon_id: string;
          id?: string;
          member_id: string;
          name?: string;
          sort_order?: number;
          team_id: string;
        };
        Update: {
          aikuthon_id?: string;
          id?: string;
          member_id?: string;
          name?: string;
          sort_order?: number;
          team_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_team_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "aikuthon_team_members_team";
            columns: ["team_id", "aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthon_teams";
            referencedColumns: ["id", "aikuthon_id"];
          },
        ];
      };
      aikuthon_teams: {
        Row: {
          aikuthon_id: string;
          created_at: string;
          id: string;
          number: number;
        };
        Insert: {
          aikuthon_id: string;
          created_at?: string;
          id?: string;
          number: number;
        };
        Update: {
          aikuthon_id?: string;
          created_at?: string;
          id?: string;
          number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_teams_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthon_tracks: {
        Row: {
          aikuthon_id: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
        };
        Insert: {
          aikuthon_id: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          aikuthon_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthon_tracks_aikuthon_id_fkey";
            columns: ["aikuthon_id"];
            isOneToOne: false;
            referencedRelation: "aikuthons";
            referencedColumns: ["id"];
          },
        ];
      };
      aikuthons: {
        Row: {
          announced_from: string | null;
          announced_until: string | null;
          apply_close_day: string | null;
          apply_start_day: string | null;
          apply_url: string | null;
          competition_url: string | null;
          created_at: string;
          date_precision: string;
          edition: number | null;
          ends_on: string | null;
          format: string;
          id: string;
          kind: string;
          metric: string;
          mode: string;
          name: string;
          overnight: boolean | null;
          platform: string;
          season_id: string;
          source_key: string | null;
          starts_on: string;
          task_description: string;
          task_reveal: string;
          task_title: string;
          team_size_max: number | null;
          team_size_min: number | null;
          teams_reveal: string;
          updated_at: string;
          venue: string;
        };
        Insert: {
          announced_from?: string | null;
          announced_until?: string | null;
          apply_close_day?: string | null;
          apply_start_day?: string | null;
          apply_url?: string | null;
          competition_url?: string | null;
          created_at?: string;
          date_precision?: string;
          edition?: number | null;
          ends_on?: string | null;
          format?: string;
          id?: string;
          kind?: string;
          metric?: string;
          mode?: string;
          name: string;
          overnight?: boolean | null;
          platform?: string;
          season_id: string;
          source_key?: string | null;
          starts_on: string;
          task_description?: string;
          task_reveal?: string;
          task_title?: string;
          team_size_max?: number | null;
          team_size_min?: number | null;
          teams_reveal?: string;
          updated_at?: string;
          venue?: string;
        };
        Update: {
          announced_from?: string | null;
          announced_until?: string | null;
          apply_close_day?: string | null;
          apply_start_day?: string | null;
          apply_url?: string | null;
          competition_url?: string | null;
          created_at?: string;
          date_precision?: string;
          edition?: number | null;
          ends_on?: string | null;
          format?: string;
          id?: string;
          kind?: string;
          metric?: string;
          mode?: string;
          name?: string;
          overnight?: boolean | null;
          platform?: string;
          season_id?: string;
          source_key?: string | null;
          starts_on?: string;
          task_description?: string;
          task_reveal?: string;
          task_title?: string;
          team_size_max?: number | null;
          team_size_min?: number | null;
          teams_reveal?: string;
          updated_at?: string;
          venue?: string;
        };
        Relationships: [
          {
            foreignKeyName: "aikuthons_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance: {
        Row: {
          created_at: string;
          member_id: string;
          reason: string;
          session_id: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          member_id: string;
          reason?: string;
          session_id: string;
          status: string;
        };
        Update: {
          created_at?: string;
          member_id?: string;
          reason?: string;
          session_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "activity_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      generations: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          number: number;
          season_id: string | null;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          number: number;
          season_id?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          number?: number;
          season_id?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "generations_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      login_attempts: {
        Row: {
          created_at: string;
          id: number;
          ip: string;
        };
        Insert: {
          created_at?: string;
          id?: never;
          ip: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          ip?: string;
        };
        Relationships: [];
      };
      member_access: {
        Row: {
          created_at: string;
          generation_number: number | null;
          id: string;
          level: string;
          member_id: string;
        };
        Insert: {
          created_at?: string;
          generation_number?: number | null;
          id?: string;
          level: string;
          member_id: string;
        };
        Update: {
          created_at?: string;
          generation_number?: number | null;
          id?: string;
          level?: string;
          member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_access_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      member_accounts: {
        Row: {
          created_at: string;
          member_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          member_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          member_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_accounts_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      member_positions: {
        Row: {
          created_at: string;
          generation_number: number;
          id: string;
          member_id: string;
          title: string;
        };
        Insert: {
          created_at?: string;
          generation_number: number;
          id?: string;
          member_id: string;
          title: string;
        };
        Update: {
          created_at?: string;
          generation_number?: number;
          id?: string;
          member_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_positions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_title_fkey";
            columns: ["title"];
            isOneToOne: false;
            referencedRelation: "positions";
            referencedColumns: ["title"];
          },
        ];
      };
      member_profiles: {
        Row: {
          avatar_path: string | null;
          bio: string;
          contact_email: string | null;
          created_at: string;
          experience: Json;
          focus: string[];
          github_url: string | null;
          headline: string;
          instagram_url: string | null;
          interests: Json;
          is_public: boolean;
          linkedin_url: string | null;
          member_id: string;
          skills: Json;
          tagline: string;
          updated_at: string;
          website_url: string | null;
        };
        Insert: {
          avatar_path?: string | null;
          bio?: string;
          contact_email?: string | null;
          created_at?: string;
          experience?: Json;
          focus?: string[];
          github_url?: string | null;
          headline?: string;
          instagram_url?: string | null;
          interests?: Json;
          is_public?: boolean;
          linkedin_url?: string | null;
          member_id: string;
          skills?: Json;
          tagline?: string;
          updated_at?: string;
          website_url?: string | null;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string;
          contact_email?: string | null;
          created_at?: string;
          experience?: Json;
          focus?: string[];
          github_url?: string | null;
          headline?: string;
          instagram_url?: string | null;
          interests?: Json;
          is_public?: boolean;
          linkedin_url?: string | null;
          member_id?: string;
          skills?: Json;
          tagline?: string;
          updated_at?: string;
          website_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_profiles_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      member_signup_requests: {
        Row: {
          attempts: number;
          created_at: string;
          email: string | null;
          generation_id: string | null;
          name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          attempts?: number;
          created_at?: string;
          email?: string | null;
          generation_id?: string | null;
          name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          email?: string | null;
          generation_id?: string | null;
          name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_signup_requests_generation_id_fkey";
            columns: ["generation_id"];
            isOneToOne: false;
            referencedRelation: "generations";
            referencedColumns: ["id"];
          },
        ];
      };
      member_student_ids: {
        Row: {
          created_at: string;
          digest: string;
          member_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          digest: string;
          member_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          digest?: string;
          member_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "member_student_ids_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: true;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      members: {
        Row: {
          created_at: string;
          department: string;
          generation_id: string;
          grade: string;
          grade_pinned: boolean;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          department?: string;
          generation_id: string;
          grade?: string;
          grade_pinned?: boolean;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          department?: string;
          generation_id?: string;
          grade?: string;
          grade_pinned?: boolean;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "members_generation_id_fkey";
            columns: ["generation_id"];
            isOneToOne: false;
            referencedRelation: "generations";
            referencedColumns: ["id"];
          },
        ];
      };
      news: {
        Row: {
          arxiv_url: string | null;
          created_at: string;
          github_url: string | null;
          huggingface_url: string | null;
          id: string;
          kind: string;
          link_label: string;
          link_url: string | null;
          people_count: number | null;
          project_url: string | null;
          published_on: string | null;
          published_precision: string;
          sort_order: number;
          summary: string;
          title: string;
          updated_at: string;
          venue: string;
          venue_name: string | null;
        };
        Insert: {
          arxiv_url?: string | null;
          created_at?: string;
          github_url?: string | null;
          huggingface_url?: string | null;
          id?: string;
          kind?: string;
          link_label?: string;
          link_url?: string | null;
          people_count?: number | null;
          project_url?: string | null;
          published_on?: string | null;
          published_precision?: string;
          sort_order?: number;
          summary?: string;
          title: string;
          updated_at?: string;
          venue?: string;
          venue_name?: string | null;
        };
        Update: {
          arxiv_url?: string | null;
          created_at?: string;
          github_url?: string | null;
          huggingface_url?: string | null;
          id?: string;
          kind?: string;
          link_label?: string;
          link_url?: string | null;
          people_count?: number | null;
          project_url?: string | null;
          published_on?: string | null;
          published_precision?: string;
          sort_order?: number;
          summary?: string;
          title?: string;
          updated_at?: string;
          venue?: string;
          venue_name?: string | null;
        };
        Relationships: [];
      };
      news_members: {
        Row: {
          author_equal: boolean;
          author_position: number | null;
          created_at: string;
          id: string;
          member_id: string | null;
          name: string;
          news_id: string;
          sort_order: number;
        };
        Insert: {
          author_equal?: boolean;
          author_position?: number | null;
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name: string;
          news_id: string;
          sort_order?: number;
        };
        Update: {
          author_equal?: boolean;
          author_position?: number | null;
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name?: string;
          news_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "news_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "news_members_news_id_fkey";
            columns: ["news_id"];
            isOneToOne: false;
            referencedRelation: "news";
            referencedColumns: ["id"];
          },
        ];
      };
      official_days: {
        Row: {
          code: string;
          created_at: string;
          days_after: number | null;
          follows: string | null;
          id: string;
          label: string;
          session_kind: string | null;
          sort_order: number;
        };
        Insert: {
          code: string;
          created_at?: string;
          days_after?: number | null;
          follows?: string | null;
          id?: string;
          label: string;
          session_kind?: string | null;
          sort_order: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          days_after?: number | null;
          follows?: string | null;
          id?: string;
          label?: string;
          session_kind?: string | null;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "official_days_follows_fkey";
            columns: ["follows"];
            isOneToOne: false;
            referencedRelation: "official_days";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "official_days_session_kind_fkey";
            columns: ["session_kind"];
            isOneToOne: false;
            referencedRelation: "session_kinds";
            referencedColumns: ["code"];
          },
        ];
      };
      point_event_members: {
        Row: {
          event_id: string;
          member_id: string;
        };
        Insert: {
          event_id: string;
          member_id: string;
        };
        Update: {
          event_id?: string;
          member_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "point_event_members_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "point_events";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "point_event_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
        ];
      };
      point_events: {
        Row: {
          created_at: string;
          held_on: string | null;
          id: string;
          quantity: number;
          rule_code: string;
          season_id: string;
          source_key: string | null;
          title: string;
        };
        Insert: {
          created_at?: string;
          held_on?: string | null;
          id?: string;
          quantity?: number;
          rule_code: string;
          season_id: string;
          source_key?: string | null;
          title: string;
        };
        Update: {
          created_at?: string;
          held_on?: string | null;
          id?: string;
          quantity?: number;
          rule_code?: string;
          season_id?: string;
          source_key?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "point_events_rule_code_fkey";
            columns: ["rule_code"];
            isOneToOne: false;
            referencedRelation: "point_rules";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "point_events_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      point_rules: {
        Row: {
          attendance_status: string | null;
          code: string;
          label: string;
          points: number;
          session_kind: string | null;
          sort_order: number;
        };
        Insert: {
          attendance_status?: string | null;
          code: string;
          label: string;
          points: number;
          session_kind?: string | null;
          sort_order?: number;
        };
        Update: {
          attendance_status?: string | null;
          code?: string;
          label?: string;
          points?: number;
          session_kind?: string | null;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "point_rules_session_kind_fkey";
            columns: ["session_kind"];
            isOneToOne: false;
            referencedRelation: "session_kinds";
            referencedColumns: ["code"];
          },
        ];
      };
      positions: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          level: string | null;
          officer: boolean;
          sort_order: number;
          title: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          level?: string | null;
          officer: boolean;
          sort_order: number;
          title: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          level?: string | null;
          officer?: boolean;
          sort_order?: number;
          title?: string;
        };
        Relationships: [];
      };
      program_run_tracks: {
        Row: {
          created_at: string;
          run_id: string;
          sort_order: number;
          tag_id: string;
        };
        Insert: {
          created_at?: string;
          run_id: string;
          sort_order?: number;
          tag_id: string;
        };
        Update: {
          created_at?: string;
          run_id?: string;
          sort_order?: number;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "program_run_tracks_run_id_fkey";
            columns: ["run_id"];
            isOneToOne: false;
            referencedRelation: "program_runs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "program_run_tracks_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      program_runs: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          notion_page_id: string | null;
          season_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          kind: string;
          notion_page_id?: string | null;
          season_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          notion_page_id?: string | null;
          season_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "program_runs_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "session_kinds";
            referencedColumns: ["code"];
          },
          {
            foreignKeyName: "program_runs_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      project_members: {
        Row: {
          created_at: string;
          id: string;
          member_id: string | null;
          name: string;
          project_id: string;
          role: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name: string;
          project_id: string;
          role?: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name?: string;
          project_id?: string;
          role?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "project_members_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_members_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      project_tags: {
        Row: {
          created_at: string;
          project_id: string;
          sort_order: number;
          tag_id: string;
        };
        Insert: {
          created_at?: string;
          project_id: string;
          sort_order?: number;
          tag_id: string;
        };
        Update: {
          created_at?: string;
          project_id?: string;
          sort_order?: number;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_tags_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_tags_tag_id_fkey";
            columns: ["tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          award_rank: number | null;
          created_at: string;
          github_url: string | null;
          id: string;
          image_paths: string[];
          markdown: string;
          notion_page_id: string | null;
          one_line: string;
          presentation_name: string | null;
          presentation_path: string | null;
          season_id: string;
          sort_order: number;
          title: string;
          updated_at: string;
        };
        Insert: {
          award_rank?: number | null;
          created_at?: string;
          github_url?: string | null;
          id?: string;
          image_paths?: string[];
          markdown?: string;
          notion_page_id?: string | null;
          one_line?: string;
          presentation_name?: string | null;
          presentation_path?: string | null;
          season_id: string;
          sort_order?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          award_rank?: number | null;
          created_at?: string;
          github_url?: string | null;
          id?: string;
          image_paths?: string[];
          markdown?: string;
          notion_page_id?: string | null;
          one_line?: string;
          presentation_name?: string | null;
          presentation_path?: string | null;
          season_id?: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_season_id_fkey";
            columns: ["season_id"];
            isOneToOne: false;
            referencedRelation: "seasons";
            referencedColumns: ["id"];
          },
        ];
      };
      recruitments: {
        Row: {
          announced_from: string;
          announced_until: string;
          apply_url: string;
          created_at: string;
          generation_number: number;
          id: string;
          recruiting_close_day: string;
          recruiting_final_day: string | null;
          recruiting_start_day: string;
        };
        Insert: {
          announced_from: string;
          announced_until: string;
          apply_url: string;
          created_at?: string;
          generation_number: number;
          id?: string;
          recruiting_close_day: string;
          recruiting_final_day?: string | null;
          recruiting_start_day: string;
        };
        Update: {
          announced_from?: string;
          announced_until?: string;
          apply_url?: string;
          created_at?: string;
          generation_number?: number;
          id?: string;
          recruiting_close_day?: string;
          recruiting_final_day?: string | null;
          recruiting_start_day?: string;
        };
        Relationships: [];
      };
      seasons: {
        Row: {
          counts_points: boolean;
          created_at: string;
          ends_on: string;
          id: string;
          name: string;
          sort_order: number;
          starts_on: string;
          term: string;
          updated_at: string;
          year: number;
        };
        Insert: {
          counts_points?: boolean;
          created_at?: string;
          ends_on: string;
          id?: string;
          name: string;
          sort_order?: number;
          starts_on: string;
          term: string;
          updated_at?: string;
          year: number;
        };
        Update: {
          counts_points?: boolean;
          created_at?: string;
          ends_on?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          starts_on?: string;
          term?: string;
          updated_at?: string;
          year?: number;
        };
        Relationships: [];
      };
      session_kind_days: {
        Row: {
          ends_at: string;
          in_vacation: boolean;
          kind: string;
          starts_at: string;
          weekday: number;
        };
        Insert: {
          ends_at: string;
          in_vacation: boolean;
          kind: string;
          starts_at: string;
          weekday: number;
        };
        Update: {
          ends_at?: string;
          in_vacation?: boolean;
          kind?: string;
          starts_at?: string;
          weekday?: number;
        };
        Relationships: [
          {
            foreignKeyName: "session_kind_days_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "session_kinds";
            referencedColumns: ["code"];
          },
        ];
      };
      session_kinds: {
        Row: {
          aliases: string[];
          asks: string[];
          code: string;
          has_talks: boolean;
          has_tracks: boolean;
          label: string;
          members_write: boolean;
          program: string | null;
          runs_in: string | null;
          sort_order: number;
          takes_attendance: boolean;
        };
        Insert: {
          aliases?: string[];
          asks?: string[];
          code: string;
          has_talks?: boolean;
          has_tracks?: boolean;
          label: string;
          members_write?: boolean;
          program?: string | null;
          runs_in?: string | null;
          sort_order?: number;
          takes_attendance?: boolean;
        };
        Update: {
          aliases?: string[];
          asks?: string[];
          code?: string;
          has_talks?: boolean;
          has_tracks?: boolean;
          label?: string;
          members_write?: boolean;
          program?: string | null;
          runs_in?: string | null;
          sort_order?: number;
          takes_attendance?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "session_kinds_program_fkey";
            columns: ["program"];
            isOneToOne: false;
            referencedRelation: "activity_programs";
            referencedColumns: ["code"];
          },
        ];
      };
      session_talk_files: {
        Row: {
          bytes: number | null;
          created_at: string;
          id: string;
          name: string;
          path: string;
          sort_order: number;
          source_key: string | null;
          talk_id: string;
        };
        Insert: {
          bytes?: number | null;
          created_at?: string;
          id?: string;
          name: string;
          path: string;
          sort_order?: number;
          source_key?: string | null;
          talk_id: string;
        };
        Update: {
          bytes?: number | null;
          created_at?: string;
          id?: string;
          name?: string;
          path?: string;
          sort_order?: number;
          source_key?: string | null;
          talk_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_talk_files_talk_id_fkey";
            columns: ["talk_id"];
            isOneToOne: false;
            referencedRelation: "session_talks";
            referencedColumns: ["id"];
          },
        ];
      };
      session_talk_speakers: {
        Row: {
          created_at: string;
          id: string;
          member_id: string | null;
          name: string;
          sort_order: number;
          talk_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name: string;
          sort_order?: number;
          talk_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          member_id?: string | null;
          name?: string;
          sort_order?: number;
          talk_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "session_talk_speakers_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_talk_speakers_talk_id_fkey";
            columns: ["talk_id"];
            isOneToOne: false;
            referencedRelation: "session_talks";
            referencedColumns: ["id"];
          },
        ];
      };
      session_talks: {
        Row: {
          created_at: string;
          id: string;
          keywords: string[];
          session_id: string;
          sort_order: number;
          source_key: string | null;
          title: string;
          track_tag_id: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          keywords?: string[];
          session_id: string;
          sort_order?: number;
          source_key?: string | null;
          title?: string;
          track_tag_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          keywords?: string[];
          session_id?: string;
          sort_order?: number;
          source_key?: string | null;
          title?: string;
          track_tag_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "session_talks_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "activity_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "session_talks_track_tag_id_fkey";
            columns: ["track_tag_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          abbreviation: string | null;
          created_at: string;
          id: string;
          name: string;
        };
        Insert: {
          abbreviation?: string | null;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          abbreviation?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      transition_members: {
        Row: {
          department: string;
          done_at: string | null;
          generation_number: number;
          grade: string;
          id: string;
          name: string;
          sort_order: number;
        };
        Insert: {
          department?: string;
          done_at?: string | null;
          generation_number: number;
          grade?: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          department?: string;
          done_at?: string | null;
          generation_number?: number;
          grade?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "transition_members_generation_number_fkey";
            columns: ["generation_number"];
            isOneToOne: false;
            referencedRelation: "transitions";
            referencedColumns: ["generation_number"];
          },
        ];
      };
      transition_sessions: {
        Row: {
          done_at: string | null;
          generation_number: number;
          held_on: string;
          id: string;
          kind: string;
        };
        Insert: {
          done_at?: string | null;
          generation_number: number;
          held_on: string;
          id?: string;
          kind: string;
        };
        Update: {
          done_at?: string | null;
          generation_number?: number;
          held_on?: string;
          id?: string;
          kind?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transition_sessions_generation_number_fkey";
            columns: ["generation_number"];
            isOneToOne: false;
            referencedRelation: "transitions";
            referencedColumns: ["generation_number"];
          },
          {
            foreignKeyName: "transition_sessions_kind_fkey";
            columns: ["kind"];
            isOneToOne: false;
            referencedRelation: "session_kinds";
            referencedColumns: ["code"];
          },
        ];
      };
      transitions: {
        Row: {
          active_ob_decided_at: string | null;
          created_at: string;
          finished_at: string | null;
          generation_number: number;
          started_at: string | null;
        };
        Insert: {
          active_ob_decided_at?: string | null;
          created_at?: string;
          finished_at?: string | null;
          generation_number: number;
          started_at?: string | null;
        };
        Update: {
          active_ob_decided_at?: string | null;
          created_at?: string;
          finished_at?: string | null;
          generation_number?: number;
          started_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      member_point_entries: {
        Row: {
          event_id: string | null;
          held_on: string | null;
          label: string | null;
          member_id: string | null;
          points: number | null;
          season_id: string | null;
          source: string | null;
          title: string | null;
        };
        Relationships: [];
      };
      public_positions: {
        Row: {
          generation: string | null;
          member_id: string | null;
          title: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "member_positions_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "member_positions_title_fkey";
            columns: ["title"];
            isOneToOne: false;
            referencedRelation: "positions";
            referencedColumns: ["title"];
          },
        ];
      };
    };
    Functions: {
      access_levels: { Args: never; Returns: string[] };
      admin_apply_batch: {
        Args: { p_changes: Json; p_member: string };
        Returns: Json;
      };
      admin_key_condition: {
        Args: { p_row: Json; p_table: string };
        Returns: string;
      };
      admin_revert_batch: {
        Args: { p_batch: string; p_member: string };
        Returns: Json;
      };
      admin_track: { Args: { p_table: string }; Returns: undefined };
      admin_undo_entry: {
        Args: { entry: Database["public"]["Tables"]["admin_change_log"]["Row"] };
        Returns: undefined;
      };
      aikuthon_revealed: {
        Args: {
          p_date_precision: string;
          p_reveal: string;
          p_starts_on: string;
        };
        Returns: boolean;
      };
      calendar_feed_key: { Args: { p_member: string }; Returns: string };
      calendar_feed_member: { Args: { p_key: string }; Returns: string };
      calendar_feed_renew: { Args: { p_member: string }; Returns: string };
      check_run_tracks: { Args: { run: string }; Returns: undefined };
      generation_in_office: { Args: never; Returns: number };
      generation_on: { Args: { p_day: string }; Returns: number };
      generation_terms: {
        Args: never;
        Returns: {
          begun: boolean;
          handover_day: string;
          number: number;
          open: boolean;
          seated: boolean;
          shared_rights_day: string;
        }[];
      };
      grade_on: {
        Args: {
          p_day: string;
          p_member: Database["public"]["Tables"]["members"]["Row"];
        };
        Returns: string;
      };
      grades_in: {
        Args: { p_seasons: string[] };
        Returns: {
          grade: string;
          member_id: string;
        }[];
      };
      juniorthon_skill: {
        Args: {
          p_contests: string;
          p_major: string;
          p_school_year: number;
          p_study: string;
        };
        Returns: number;
      };
      kind_asks: { Args: { p_grade: string; p_kind: string }; Returns: boolean };
      member_access_level: { Args: { p_member: string }; Returns: string };
      member_levels: {
        Args: { p_members: string[] };
        Returns: {
          level: string;
          member_id: string;
        }[];
      };
      member_titles: { Args: { p_member: string }; Returns: string[] };
      member_todos: { Args: { p_member: string }; Returns: Json };
      next_break: {
        Args: { p_term: string; p_year: number };
        Returns: Record<string, unknown>;
      };
      oauth_client: {
        Args: { p_client_id: string };
        Returns: {
          device: boolean;
          id: string;
          name: string;
          redirect_uris: string[];
        }[];
      };
      oauth_create_code: {
        Args: {
          p_client_id: string;
          p_code_challenge: string;
          p_code_hash: string;
          p_member: string;
          p_redirect_uri: string;
          p_resource: string;
        };
        Returns: undefined;
      };
      oauth_device_decide: {
        Args: { p_approve: boolean; p_member: string; p_user_code_hash: string };
        Returns: boolean;
      };
      oauth_device_show: {
        Args: { p_member: string; p_user_code_hash: string };
        Returns: {
          client_name: string;
          device_name: string;
          expires_at: string;
        }[];
      };
      oauth_exchange_code: {
        Args: {
          p_access_hash: string;
          p_client_id: string;
          p_code_challenge: string;
          p_code_hash: string;
          p_redirect_uri: string;
          p_refresh_hash: string;
          p_resource: string;
        };
        Returns: {
          expires_in: number;
          member_id: string;
        }[];
      };
      oauth_poll_device: {
        Args: {
          p_access_hash: string;
          p_client_id: string;
          p_device_code_hash: string;
          p_refresh_hash: string;
          p_resource: string;
        };
        Returns: {
          expires_in: number;
          member_id: string;
          status: string;
        }[];
      };
      oauth_refresh: {
        Args: {
          p_access_hash: string;
          p_client_id: string;
          p_new_refresh_hash: string;
          p_refresh_hash: string;
          p_resource: string;
        };
        Returns: {
          expires_in: number;
          member_id: string;
        }[];
      };
      oauth_register_client: {
        Args: { p_id: string; p_name: string; p_redirect_uris: string[] };
        Returns: undefined;
      };
      oauth_revoke: { Args: { p_token_hash: string }; Returns: undefined };
      oauth_start_device: {
        Args: {
          p_client_id: string;
          p_device_code_hash: string;
          p_device_name: string;
          p_resource: string;
          p_user_code_hash: string;
        };
        Returns: {
          expires_in: number;
          poll_interval: number;
        }[];
      };
      oauth_token_actor: {
        Args: { p_access_hash: string };
        Returns: {
          generation: string;
          level: string;
          member_id: string;
          name: string;
          resource: string;
        }[];
      };
      official_days_of: {
        Args: { p_generation: number };
        Returns: {
          code: string;
          day: string;
        }[];
      };
      open_terms: { Args: never; Returns: number[] };
      own_access_level: { Args: never; Returns: string };
      program_run_for: {
        Args: { p_day: string; p_kind: string };
        Returns: string;
      };
      public_generations: { Args: never; Returns: number[] };
      public_positions: {
        Args: { member: Database["public"]["Tables"]["members"]["Row"] };
        Returns: {
          generation: string | null;
          member_id: string | null;
          title: string | null;
        }[];
        SetofOptions: {
          from: "members";
          to: "public_positions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      reorder_items: {
        Args: { p_ids: string[]; p_scope?: string; p_table: string };
        Returns: undefined;
      };
      revealed_aikuthon_tasks: {
        Args: never;
        Returns: {
          aikuthon_id: string;
          competition_url: string;
          metric: string;
          task_description: string;
          task_title: string;
        }[];
      };
      root_member_ids: { Args: never; Returns: string[] };
      season_days: {
        Args: { p_term: string; p_year: number };
        Returns: Record<string, unknown>;
      };
      season_event_day: {
        Args: { p_kind: string; p_term: string; p_year: number };
        Returns: string;
      };
      season_for_date: {
        Args: { p_create?: boolean; p_day: string };
        Returns: string;
      };
      season_name_parts: {
        Args: { p_name: string };
        Returns: Record<string, unknown>;
      };
      season_opens: {
        Args: { p_term: string; p_year: number };
        Returns: string;
      };
      set_aikuthon_tags: {
        Args: { p_aikuthon_id: string; p_names: string[] };
        Returns: undefined;
      };
      set_project_tags: {
        Args: { p_names: string[]; p_project_id: string };
        Returns: undefined;
      };
      settle_grades: { Args: never; Returns: number };
      settle_grades_by_clock: { Args: never; Returns: undefined };
      settle_seasons: { Args: never; Returns: undefined };
      settled_grade: {
        Args: { p_age: number; p_grade: string; p_stays: boolean };
        Returns: string;
      };
      stays_active: { Args: { p_member: string }; Returns: boolean };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;

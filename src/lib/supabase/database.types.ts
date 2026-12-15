/**
 * Database types for the public schema.
 *
 * Regenerate after migrations with `pnpm db:types` while the local stack is
 * running. This file is checked in so the app typechecks before Docker is up.
 */

export type Json =
  string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      deck: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          is_default: boolean;
          new_per_day: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          is_default?: boolean;
          new_per_day?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          is_default?: boolean;
          new_per_day?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      card: {
        Row: {
          audio_clip_id: string | null;
          id: string;
          user_id: string;
          type: "vocab" | "grammar" | "sentence";
          dedupe_key: string;
          lemma: string | null;
          reading: string | null;
          pattern: string | null;
          text: string | null;
          meaning_zh: string | null;
          notes: string | null;
          tags: string[];
          deck_id: string;
          dict_entry_id: string | null;
          jlpt_level: number | null;
          source_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          audio_clip_id?: string | null;
          id?: string;
          user_id: string;
          type: "vocab" | "grammar" | "sentence";
          dedupe_key: string;
          lemma?: string | null;
          reading?: string | null;
          pattern?: string | null;
          text?: string | null;
          meaning_zh?: string | null;
          notes?: string | null;
          tags?: string[];
          deck_id: string;
          dict_entry_id?: string | null;
          jlpt_level?: number | null;
          source_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          audio_clip_id?: string | null;
          id?: string;
          user_id?: string;
          type?: "vocab" | "grammar" | "sentence";
          dedupe_key?: string;
          lemma?: string | null;
          reading?: string | null;
          pattern?: string | null;
          text?: string | null;
          meaning_zh?: string | null;
          notes?: string | null;
          tags?: string[];
          deck_id?: string;
          dict_entry_id?: string | null;
          jlpt_level?: number | null;
          source_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_audio_clip_same_user";
            columns: ["audio_clip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "audio_clip";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "card_dict_entry_id_fkey";
            columns: ["dict_entry_id"];
            isOneToOne: false;
            referencedRelation: "dict_entry";
            referencedColumns: ["id"];
          },
        ];
      };
      audio_clip: {
        Row: {
          id: string;
          user_id: string;
          text: string;
          text_hash: string;
          provider: string;
          model: string;
          voice: string;
          r2_key: string;
          duration_ms: number | null;
          bytes: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          text: string;
          text_hash: string;
          provider: string;
          model: string;
          voice: string;
          r2_key: string;
          duration_ms?: number | null;
          bytes: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          text?: string;
          text_hash?: string;
          provider?: string;
          model?: string;
          voice?: string;
          r2_key?: string;
          duration_ms?: number | null;
          bytes?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      dict_entry: {
        Row: {
          id: string;
          jmdict_seq: number;
          kanji: string[];
          kana: string[];
          common: boolean;
          senses: Json;
        };
        Insert: {
          id?: string;
          jmdict_seq: number;
          kanji?: string[];
          kana: string[];
          common?: boolean;
          senses: Json;
        };
        Update: Partial<Database["public"]["Tables"]["dict_entry"]["Insert"]>;
        Relationships: [];
      };
      dict_import: {
        Row: {
          version: string;
          sha256: string;
          entry_count: number;
          imported_at: string;
        };
        Insert: {
          version: string;
          sha256: string;
          entry_count: number;
          imported_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["dict_import"]["Insert"]>;
        Relationships: [];
      };
      card_context: {
        Row: {
          audio_clip_id: string | null;
          id: string;
          user_id: string;
          card_id: string;
          source_id: string | null;
          snippet: string;
          translation: string | null;
          note: string | null;
          created_at: string;
        };
        Insert: {
          audio_clip_id?: string | null;
          id?: string;
          user_id: string;
          card_id: string;
          source_id?: string | null;
          snippet: string;
          translation?: string | null;
          note?: string | null;
          created_at?: string;
        };
        Update: {
          audio_clip_id?: string | null;
          id?: string;
          user_id?: string;
          card_id?: string;
          source_id?: string | null;
          snippet?: string;
          translation?: string | null;
          note?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_context_audio_clip_same_user";
            columns: ["audio_clip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "audio_clip";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      import_batch: {
        Row: {
          id: string;
          user_id: string;
          source: string;
          filename: string;
          status: string;
          mapping: Json;
          counts: Json;
          started_at: string;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          source?: string;
          filename: string;
          status?: string;
          mapping?: Json;
          counts?: Json;
          started_at?: string;
          finished_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          source?: string;
          filename?: string;
          status?: string;
          mapping?: Json;
          counts?: Json;
          started_at?: string;
          finished_at?: string | null;
        };
        Relationships: [];
      };
      import_error: {
        Row: {
          id: string;
          user_id: string;
          batch_id: string;
          anki_note_id: number;
          reason: string;
          detail: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          batch_id: string;
          anki_note_id: number;
          reason: string;
          detail?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          batch_id?: string;
          anki_note_id?: number;
          reason?: string;
          detail?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "import_error_batch_id_user_id_fkey";
            columns: ["batch_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "import_batch";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      anki_import_note: {
        Row: {
          user_id: string;
          anki_guid: string;
          anki_note_id: number;
          card_id: string | null;
          batch_id: string;
        };
        Insert: {
          user_id: string;
          anki_guid: string;
          anki_note_id: number;
          card_id?: string | null;
          batch_id: string;
        };
        Update: {
          user_id?: string;
          anki_guid?: string;
          anki_note_id?: number;
          card_id?: string | null;
          batch_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "anki_import_note_batch_id_user_id_fkey";
            columns: ["batch_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "import_batch";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "anki_import_note_card_id_user_id_fkey";
            columns: ["card_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "card";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      source: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          raw_input: string;
          ai_output: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: string;
          raw_input: string;
          ai_output: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: string;
          raw_input?: string;
          ai_output?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      usage_event: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          provider: string;
          model: string;
          input_tokens: number;
          output_tokens: number;
          est_cost: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind: string;
          provider: string;
          model: string;
          input_tokens?: number;
          output_tokens?: number;
          est_cost?: number | string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: string;
          provider?: string;
          model?: string;
          input_tokens?: number;
          output_tokens?: number;
          est_cost?: number | string;
          created_at?: string;
        };
        Relationships: [];
      };
      interview_question: {
        Row: {
          id: string;
          user_id: string;
          category: string;
          text_ja: string;
          text_zh: string;
          keywords: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          category: string;
          text_ja: string;
          text_zh?: string;
          keywords?: string;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          category?: string;
          text_ja?: string;
          text_zh?: string;
          keywords?: string;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      interview_answer_version: {
        Row: {
          id: string;
          question_id: string;
          user_id: string;
          lang: string;
          script: string;
          keywords: string;
          note: string;
          is_current: boolean;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          question_id: string;
          user_id: string;
          lang: string;
          script: string;
          keywords?: string;
          note?: string;
          is_current?: boolean;
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          question_id?: string;
          user_id?: string;
          lang?: string;
          script?: string;
          keywords?: string;
          note?: string;
          is_current?: boolean;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      reading_session: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          text: string;
          text_hash: string;
          char_count: number;
          created_at: string;
          last_played_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          text: string;
          text_hash: string;
          char_count: number;
          created_at?: string;
          last_played_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          text?: string;
          text_hash?: string;
          char_count?: number;
          created_at?: string;
          last_played_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          settings: Json;
          last_active_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          settings?: Json;
          last_active_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          settings?: Json;
          last_active_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      review_state: {
        Row: {
          id: string;
          user_id: string;
          card_id: string;
          template: "recognition" | "cloze";
          state: number;
          due: string;
          stability: number;
          difficulty: number;
          elapsed_days: number;
          scheduled_days: number;
          reps: number;
          lapses: number;
          learning_steps: number;
          last_review: string | null;
          fsrs_version: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          card_id: string;
          template: "recognition" | "cloze";
          state: number;
          due: string;
          stability: number;
          difficulty: number;
          elapsed_days: number;
          scheduled_days: number;
          reps: number;
          lapses: number;
          learning_steps: number;
          last_review?: string | null;
          fsrs_version: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          card_id?: string;
          template?: "recognition" | "cloze";
          state?: number;
          due?: string;
          stability?: number;
          difficulty?: number;
          elapsed_days?: number;
          scheduled_days?: number;
          reps?: number;
          lapses?: number;
          learning_steps?: number;
          last_review?: string | null;
          fsrs_version?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      review_log: {
        Row: {
          id: string;
          user_id: string;
          card_id: string;
          template: "recognition" | "cloze";
          rating: number;
          state_before: number;
          state_after: number;
          reviewed_at: string;
          due_before: string;
          due_after: string;
          stability_after: number;
          difficulty_after: number;
          scheduled_days: number;
          elapsed_days: number;
          reps: number;
          lapses: number;
          learning_steps: number;
          duration_ms: number | null;
          source: "review" | "triage";
          created_at: string;
        };
        Insert: {
          id: string;
          user_id: string;
          card_id: string;
          template: "recognition" | "cloze";
          rating: number;
          state_before: number;
          state_after: number;
          reviewed_at: string;
          due_before: string;
          due_after: string;
          stability_after: number;
          difficulty_after: number;
          scheduled_days: number;
          elapsed_days: number;
          reps: number;
          lapses: number;
          learning_steps: number;
          duration_ms?: number | null;
          source?: "review" | "triage";
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          card_id?: string;
          template?: "recognition" | "cloze";
          rating?: number;
          state_before?: number;
          state_after?: number;
          reviewed_at?: string;
          due_before?: string;
          due_after?: string;
          stability_after?: number;
          difficulty_after?: number;
          scheduled_days?: number;
          elapsed_days?: number;
          reps?: number;
          lapses?: number;
          learning_steps?: number;
          duration_ms?: number | null;
          source?: "review" | "triage";
          created_at?: string;
        };
        Relationships: [];
      };
      word_lookup: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          lemma_key: string;
          reading_key: string;
          lookup_count: number;
          first_looked_up_at: string;
          last_looked_up_at: string;
          last_counted_at: string;
          card_id: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          kind?: string;
          lemma_key: string;
          reading_key?: string;
          lookup_count?: number;
          first_looked_up_at?: string;
          last_looked_up_at?: string;
          last_counted_at?: string;
          card_id?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: string;
          lemma_key?: string;
          reading_key?: string;
          lookup_count?: number;
          first_looked_up_at?: string;
          last_looked_up_at?: string;
          last_counted_at?: string;
          card_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      apply_anki_import_chunk: {
        Args: {
          p_user_id: string;
          p_batch_id: string;
          p_offset: number;
          p_notes: Json;
          p_finish: boolean;
        };
        Returns: Json;
      };
      apply_review: {
        Args: {
          p_card_id: string;
          p_difficulty_after: number;
          p_due_after: string;
          p_due_before: string;
          p_duration_ms?: number;
          p_elapsed_days: number;
          p_fsrs_version: string;
          p_id: string;
          p_lapses: number;
          p_learning_steps: number;
          p_rating: number;
          p_reps: number;
          p_reviewed_at: string;
          p_scheduled_days: number;
          p_stability_after: number;
          p_state_after: number;
          p_state_before: number;
          p_template: string;
        };
        Returns: {
          difficulty: number;
          due: string;
          duplicate: boolean;
          elapsed_days: number;
          lapses: number;
          last_review: string | null;
          learning_steps: number;
          reps: number;
          scheduled_days: number;
          stability: number;
          state: number;
        }[];
      };
      apply_triage: {
        Args: {
          p_id: string;
          p_card_id: string;
          p_template: "recognition" | "cloze";
          p_rating: number;
          p_reviewed_at: string;
          p_due_after: string;
          p_state_after: number;
          p_stability_after: number;
          p_difficulty_after: number;
          p_scheduled_days: number;
          p_reps: number;
          p_learning_steps: number;
          p_fsrs_version: string;
        };
        Returns: { state: number; due: string }[];
      };
      undo_triage: {
        Args: { p_log_id: string };
        Returns: boolean;
      };
      triage_cards: {
        Args: {
          p_tag?: string;
          p_level?: number;
          p_type?: string;
          p_card_ids?: string[];
          p_limit?: number;
        };
        Returns: { id: string; total: number }[];
      };
      card_tags_apply: {
        Args: { p_card_ids: string[]; p_add?: string[]; p_remove?: string[] };
        Returns: number;
      };
      card_tag_summary: {
        Args: { p_due_before: string };
        Returns: {
          tag: string;
          card_count: number;
          due_count: number;
          last_used_at: string;
        }[];
      };
      card_level_summary: {
        Args: { p_due_before: string };
        Returns: { jlpt_level: number; card_count: number; due_count: number }[];
      };
      jlpt_level_from_tags: {
        Args: { p_tags: string[] };
        Returns: number | null;
      };
      dict_import_database_size: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      save_dictionary_card: {
        Args: {
          p_entry_id: string;
          p_dedupe_key: string;
          p_lemma: string;
          p_reading: string;
          p_meaning: string;
          p_snippet: string;
          p_translation: string;
          p_lemma_key: string;
          p_reading_key: string;
        };
        Returns: { card_id: string; duplicate: boolean }[];
      };
      bump_word_lookup: {
        Args: {
          p_lemma_key: string;
          p_reading_key?: string;
          p_card_id?: string;
          p_kind?: string;
        };
        Returns: Database["public"]["Tables"]["word_lookup"]["Row"];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

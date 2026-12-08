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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          client_id: string | null
          company_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          metadata: Json | null
          summary: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json | null
          summary: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          metadata?: Json | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      app_secrets: {
        Row: {
          created_at: string
          id: number
          key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          key: string
        }
        Update: {
          created_at?: string
          id?: number
          key?: string
        }
        Relationships: []
      }
      browser_handoff_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_kind: string
          client_id: string
          created_at: string
          detail: NonNullable<Json>
          id: string
          link_id: string | null
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_kind: string
          client_id: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          link_id?: string | null
          session_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_kind?: string
          client_id?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          link_id?: string | null
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "browser_handoff_audit_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_audit_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      browser_handoff_authorizations: {
        Row: {
          agreement_version: string
          attested_by: string | null
          client_id: string
          created_at: string
          evidence_document_id: string | null
          id: string
          kind: string
          link_id: string | null
          revoked_at: string | null
          revoked_by: string | null
          session_id: string | null
          signed_at: string
          signer_ip: string | null
          signer_name: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          agreement_version: string
          attested_by?: string | null
          client_id: string
          created_at?: string
          evidence_document_id?: string | null
          id?: string
          kind: string
          link_id?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          session_id?: string | null
          signed_at: string
          signer_ip?: string | null
          signer_name: string
          user_agent?: string | null
        }
        Update: {
          agreement_version?: string
          attested_by?: string | null
          client_id?: string
          created_at?: string
          evidence_document_id?: string | null
          id?: string
          kind?: string
          link_id?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          session_id?: string | null
          signed_at?: string
          signer_ip?: string | null
          signer_name?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "browser_handoff_authorizations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_authorizations_evidence_document_id_fkey"
            columns: ["evidence_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_authorizations_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_authorizations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      browser_handoff_files: {
        Row: {
          content_type: string
          document_id: string | null
          id: string
          remote_name: string
          session_id: string
          size_bytes: number
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          document_id?: string | null
          id?: string
          remote_name: string
          session_id: string
          size_bytes: number
          uploaded_at?: string
        }
        Update: {
          content_type?: string
          document_id?: string | null
          id?: string
          remote_name?: string
          session_id?: string
          size_bytes?: number
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "browser_handoff_files_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_files_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      browser_handoff_links: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          portal: string
          purpose: string
          revoked_at: string | null
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          portal: string
          purpose: string
          revoked_at?: string | null
          token_hash: string
          used_at?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          portal?: string
          purpose?: string
          revoked_at?: string | null
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "browser_handoff_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      browser_handoff_sessions: {
        Row: {
          agent_token_hash: string
          authorization_id: string | null
          cdp_url: string | null
          client_id: string
          created_at: string
          created_by: string | null
          handed_over_at: string | null
          id: string
          link_id: string
          live_url: string | null
          mode: string
          portal: string
          provider: string | null
          provider_session_id: string | null
          status: string
          stop_reason: string | null
          stopped_at: string | null
          timeout_at: string
        }
        ComputedFields: never
        Insert: {
          agent_token_hash: string
          authorization_id?: string | null
          cdp_url?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          handed_over_at?: string | null
          id?: string
          link_id: string
          live_url?: string | null
          mode: string
          portal: string
          provider?: string | null
          provider_session_id?: string | null
          status: string
          stop_reason?: string | null
          stopped_at?: string | null
          timeout_at: string
        }
        Update: {
          agent_token_hash?: string
          authorization_id?: string | null
          cdp_url?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          handed_over_at?: string | null
          id?: string
          link_id?: string
          live_url?: string | null
          mode?: string
          portal?: string
          provider?: string | null
          provider_session_id?: string | null
          status?: string
          stop_reason?: string | null
          stopped_at?: string | null
          timeout_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "browser_handoff_sessions_authorization_id_fkey"
            columns: ["authorization_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_authorizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_sessions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "browser_handoff_sessions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "browser_handoff_links"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          all_day: boolean
          company_id: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          event_type: Database["public"]["Enums"]["event_type"]
          id: string
          notes: string | null
          starts_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          event_type?: Database["public"]["Enums"]["event_type"]
          id?: string
          notes?: string | null
          starts_at: string
          title: string
        }
        Update: {
          all_day?: boolean
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          event_type?: Database["public"]["Enums"]["event_type"]
          id?: string
          notes?: string | null
          starts_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      client_portal_users: {
        Row: {
          client_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_users_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          assigned_consultant: string | null
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          is_paying_client: boolean
          mailing_city: string | null
          mailing_line1: string | null
          mailing_line2: string | null
          mailing_state: string | null
          mailing_zip: string | null
          name: string
          notes: string | null
          paying_marked_at: string | null
          paying_marked_by: string | null
          paying_note: string | null
          phone: string | null
          status: Database["public"]["Enums"]["client_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_consultant?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          is_paying_client?: boolean
          mailing_city?: string | null
          mailing_line1?: string | null
          mailing_line2?: string | null
          mailing_state?: string | null
          mailing_zip?: string | null
          name: string
          notes?: string | null
          paying_marked_at?: string | null
          paying_marked_by?: string | null
          paying_note?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          updated_at?: string
        }
        Update: {
          assigned_consultant?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          is_paying_client?: boolean
          mailing_city?: string | null
          mailing_line1?: string | null
          mailing_line2?: string | null
          mailing_state?: string | null
          mailing_zip?: string | null
          name?: string
          notes?: string | null
          paying_marked_at?: string | null
          paying_marked_by?: string | null
          paying_note?: string | null
          phone?: string | null
          status?: Database["public"]["Enums"]["client_status"]
          updated_at?: string
        }
        Relationships: []
      }
      companies: {
        Row: {
          address_line1: string | null
          address_line2: string | null
          business_email: string | null
          business_phone: string | null
          city: string | null
          client_id: string
          created_at: string
          dba: string | null
          ein: string | null
          entity_type: Database["public"]["Enums"]["entity_type"] | null
          id: string
          industry: string | null
          lease_status: string | null
          legal_name: string
          postal_code: string | null
          state: string | null
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address_line1?: string | null
          address_line2?: string | null
          business_email?: string | null
          business_phone?: string | null
          city?: string | null
          client_id: string
          created_at?: string
          dba?: string | null
          ein?: string | null
          entity_type?: Database["public"]["Enums"]["entity_type"] | null
          id?: string
          industry?: string | null
          lease_status?: string | null
          legal_name: string
          postal_code?: string | null
          state?: string | null
          updated_at?: string
          website?: string | null
        }
        Update: {
          address_line1?: string | null
          address_line2?: string | null
          business_email?: string | null
          business_phone?: string | null
          city?: string | null
          client_id?: string
          created_at?: string
          dba?: string | null
          ein?: string | null
          entity_type?: Database["public"]["Enums"]["entity_type"] | null
          id?: string
          industry?: string | null
          lease_status?: string | null
          legal_name?: string
          postal_code?: string | null
          state?: string | null
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      credentials: {
        Row: {
          account_identifier: string | null
          category: Database["public"]["Enums"]["credential_category"]
          company_id: string
          created_at: string
          has_secret: boolean
          id: string
          label: string
          last_updated_at: string
          login_url: string | null
          provider: string | null
          secret_ciphertext: string | null
          status: string
          username: string | null
          username_hint: string | null
          vault_reference: string | null
        }
        ComputedFields: never
        Insert: {
          account_identifier?: string | null
          category?: Database["public"]["Enums"]["credential_category"]
          company_id: string
          created_at?: string
          has_secret?: boolean
          id?: string
          label: string
          last_updated_at?: string
          login_url?: string | null
          provider?: string | null
          secret_ciphertext?: string | null
          status?: string
          username?: string | null
          username_hint?: string | null
          vault_reference?: string | null
        }
        Update: {
          account_identifier?: string | null
          category?: Database["public"]["Enums"]["credential_category"]
          company_id?: string
          created_at?: string
          has_secret?: boolean
          id?: string
          label?: string
          last_updated_at?: string
          login_url?: string | null
          provider?: string | null
          secret_ciphertext?: string | null
          status?: string
          username?: string | null
          username_hint?: string | null
          vault_reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credentials_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_billing_vault: {
        Row: {
          client_id: string
          stripe_customer_id: string
          stripe_payment_method_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          stripe_customer_id: string
          stripe_payment_method_id?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string
          stripe_customer_id?: string
          stripe_payment_method_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_billing_vault_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_file_publications: {
        Row: {
          client_id: string
          id: string
          needs_from_you: string | null
          next_date: string | null
          published_at: string
          published_by: string | null
          status_sentence: string
          updated_at: string
          waiting_on: string
          waiting_on_name: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          id?: string
          needs_from_you?: string | null
          next_date?: string | null
          published_at?: string
          published_by?: string | null
          status_sentence: string
          updated_at?: string
          waiting_on: string
          waiting_on_name?: string | null
        }
        Update: {
          client_id?: string
          id?: string
          needs_from_you?: string | null
          next_date?: string | null
          published_at?: string
          published_by?: string | null
          status_sentence?: string
          updated_at?: string
          waiting_on?: string
          waiting_on_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credit_file_publications_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_mail_audit: {
        Row: {
          action: string
          actor_id: string | null
          client_id: string
          created_at: string
          detail: string | null
          id: string
          is_test: boolean
          mailing_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          client_id: string
          created_at?: string
          detail?: string | null
          id?: string
          is_test?: boolean
          mailing_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          client_id?: string
          created_at?: string
          detail?: string | null
          id?: string
          is_test?: boolean
          mailing_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credit_mail_audit_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_mail_audit_mailing_id_fkey"
            columns: ["mailing_id"]
            isOneToOne: false
            referencedRelation: "credit_mailings"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_mailing_fulfillment: {
        Row: {
          invoice_id: string | null
          letter_html: string | null
          lob_letter_id: string | null
          lob_proof_url: string | null
          lob_submitted_at: string | null
          mailing_id: string
          released_by: string | null
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          invoice_id?: string | null
          letter_html?: string | null
          lob_letter_id?: string | null
          lob_proof_url?: string | null
          lob_submitted_at?: string | null
          mailing_id: string
          released_by?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          updated_at?: string
        }
        Update: {
          invoice_id?: string | null
          letter_html?: string | null
          lob_letter_id?: string | null
          lob_proof_url?: string | null
          lob_submitted_at?: string | null
          mailing_id?: string
          released_by?: string | null
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_mailing_fulfillment_mailing_id_fkey"
            columns: ["mailing_id"]
            isOneToOne: true
            referencedRelation: "credit_mailings"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_mailings: {
        Row: {
          certified_cents: number
          client_id: string
          created_at: string
          customer_sentence: string
          delivered_on: string | null
          electronic_receipt_cents: number
          handling_fee_cents: number
          id: string
          is_test: boolean
          mailed_on: string | null
          packet_sha256: string | null
          packet_storage_path: string | null
          page_count: number
          payer: string
          postage_cents: number
          proof_on_file: boolean
          recipient_city: string
          recipient_line1: string
          recipient_line2: string | null
          recipient_name: string
          recipient_state: string
          recipient_zip: string
          response_due_on: string | null
          return_city: string | null
          return_line1: string | null
          return_line2: string | null
          return_name: string | null
          return_state: string | null
          return_zip: string | null
          status: string
          total_cents: number
          tracking_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          certified_cents: number
          client_id: string
          created_at?: string
          customer_sentence?: string
          delivered_on?: string | null
          electronic_receipt_cents: number
          handling_fee_cents: number
          id?: string
          is_test?: boolean
          mailed_on?: string | null
          packet_sha256?: string | null
          packet_storage_path?: string | null
          page_count: number
          payer?: string
          postage_cents: number
          proof_on_file?: boolean
          recipient_city: string
          recipient_line1: string
          recipient_line2?: string | null
          recipient_name: string
          recipient_state: string
          recipient_zip: string
          response_due_on?: string | null
          return_city?: string | null
          return_line1?: string | null
          return_line2?: string | null
          return_name?: string | null
          return_state?: string | null
          return_zip?: string | null
          status: string
          total_cents: number
          tracking_number?: string | null
          updated_at?: string
        }
        Update: {
          certified_cents?: number
          client_id?: string
          created_at?: string
          customer_sentence?: string
          delivered_on?: string | null
          electronic_receipt_cents?: number
          handling_fee_cents?: number
          id?: string
          is_test?: boolean
          mailed_on?: string | null
          packet_sha256?: string | null
          packet_storage_path?: string | null
          page_count?: number
          payer?: string
          postage_cents?: number
          proof_on_file?: boolean
          recipient_city?: string
          recipient_line1?: string
          recipient_line2?: string | null
          recipient_name?: string
          recipient_state?: string
          recipient_zip?: string
          response_due_on?: string | null
          return_city?: string | null
          return_line1?: string | null
          return_line2?: string | null
          return_name?: string | null
          return_state?: string | null
          return_zip?: string | null
          status?: string
          total_cents?: number
          tracking_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_mailings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_saved_cards: {
        Row: {
          brand: string | null
          client_id: string
          exp_month: number | null
          exp_year: number | null
          last4: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          client_id: string
          exp_month?: number | null
          exp_year?: number | null
          last4?: string | null
          updated_at?: string
        }
        Update: {
          brand?: string | null
          client_id?: string
          exp_month?: number | null
          exp_year?: number | null
          last4?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_saved_cards_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_webhook_events: {
        Row: {
          event_id: string
          event_type: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type: string
          received_at?: string
        }
        Update: {
          event_id?: string
          event_type?: string
          received_at?: string
        }
        Relationships: []
      }
      documents: {
        Row: {
          client_id: string | null
          company_id: string | null
          created_at: string
          file_name: string
          file_path: string
          folder: string
          id: string
          mime_type: string | null
          size_bytes: number | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          file_name: string
          file_path: string
          folder?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          uploaded_by?: string | null
        }
        Update: {
          client_id?: string | null
          company_id?: string | null
          created_at?: string
          file_name?: string
          file_path?: string
          folder?: string
          id?: string
          mime_type?: string | null
          size_bytes?: number | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      funding_applications: {
        Row: {
          approved_amount: number | null
          apr: number | null
          company_id: string
          created_at: string
          id: string
          lender: string
          notes: string | null
          position: number
          requested_amount: number | null
          stage: Database["public"]["Enums"]["funding_stage"]
          term_months: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_amount?: number | null
          apr?: number | null
          company_id: string
          created_at?: string
          id?: string
          lender: string
          notes?: string | null
          position?: number
          requested_amount?: number | null
          stage?: Database["public"]["Enums"]["funding_stage"]
          term_months?: number | null
          updated_at?: string
        }
        Update: {
          approved_amount?: number | null
          apr?: number | null
          company_id?: string
          created_at?: string
          id?: string
          lender?: string
          notes?: string | null
          position?: number
          requested_amount?: number | null
          stage?: Database["public"]["Enums"]["funding_stage"]
          term_months?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_applications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          client_id: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["app_role"]
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          client_id?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role: Database["public"]["Enums"]["app_role"]
          token?: string
        }
        Update: {
          accepted_at?: string | null
          client_id?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          amount: number
          created_at: string
          description: string
          id: string
          invoice_id: string
          quantity: number
          transaction_id: string | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          description: string
          id?: string
          invoice_id: string
          quantity?: number
          transaction_id?: string | null
          unit_price?: number
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string
          id?: string
          invoice_id?: string
          quantity?: number
          transaction_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          company_id: string
          created_at: string
          due_date: string | null
          id: string
          invoice_number: string
          issue_date: string
          notes: string | null
          paid_at: string | null
          pdf_path: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          tax: number
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_number: string
          issue_date?: string
          notes?: string | null
          paid_at?: string | null
          pdf_path?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          tax?: number
          total?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_number?: string
          issue_date?: string
          notes?: string | null
          paid_at?: string | null
          pdf_path?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          tax?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      loans: {
        Row: {
          account_number: string | null
          apr: number | null
          autopay: boolean
          balance: number
          company_id: string
          created_at: string
          id: string
          lender: string
          monthly_payment: number | null
          next_due_date: string | null
          notes: string | null
          original_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_number?: string | null
          apr?: number | null
          autopay?: boolean
          balance?: number
          company_id: string
          created_at?: string
          id?: string
          lender: string
          monthly_payment?: number | null
          next_due_date?: string | null
          notes?: string | null
          original_amount?: number | null
          updated_at?: string
        }
        Update: {
          account_number?: string | null
          apr?: number | null
          autopay?: boolean
          balance?: number
          company_id?: string
          created_at?: string
          id?: string
          lender?: string
          monthly_payment?: number | null
          next_due_date?: string | null
          notes?: string | null
          original_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          link: string | null
          message: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          link?: string | null
          message?: string | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link?: string | null
          message?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_schedules: {
        Row: {
          active: boolean
          amount: number
          auto_post: boolean
          category: Database["public"]["Enums"]["transaction_category"]
          company_id: string
          created_at: string
          created_by: string | null
          credential_id: string | null
          frequency: Database["public"]["Enums"]["schedule_frequency"]
          id: string
          last_posted_on: string | null
          memo: string | null
          method: string | null
          name: string
          next_run_date: string
          payee: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount?: number
          auto_post?: boolean
          category?: Database["public"]["Enums"]["transaction_category"]
          company_id: string
          created_at?: string
          created_by?: string | null
          credential_id?: string | null
          frequency?: Database["public"]["Enums"]["schedule_frequency"]
          id?: string
          last_posted_on?: string | null
          memo?: string | null
          method?: string | null
          name: string
          next_run_date: string
          payee?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          auto_post?: boolean
          category?: Database["public"]["Enums"]["transaction_category"]
          company_id?: string
          created_at?: string
          created_by?: string | null
          credential_id?: string | null
          frequency?: Database["public"]["Enums"]["schedule_frequency"]
          id?: string
          last_posted_on?: string | null
          memo?: string | null
          method?: string | null
          name?: string
          next_run_date?: string
          payee?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_schedules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_schedules_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          billable: boolean
          category: Database["public"]["Enums"]["transaction_category"]
          company_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          invoice_id: string | null
          occurred_on: string
          payee: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          billable?: boolean
          category?: Database["public"]["Enums"]["transaction_category"]
          company_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          invoice_id?: string | null
          occurred_on: string
          payee?: string | null
        }
        Update: {
          amount?: number
          billable?: boolean
          category?: Database["public"]["Enums"]["transaction_category"]
          company_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          invoice_id?: string | null
          occurred_on?: string
          payee?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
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
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_internal: { Args: { _user_id: string }; Returns: boolean }
      reveal_credential_secret: {
        Args: { _credential_id: string }
        Returns: string
      }
      set_credential_secret: {
        Args: { _credential_id: string; _plaintext: string }
        Returns: undefined
      }
      user_can_access_client: {
        Args: { _client_id: string; _user_id: string }
        Returns: boolean
      }
      user_can_access_company: {
        Args: { _company_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "consultant"
        | "assistant"
        | "bookkeeper"
        | "client"
      client_status: "active" | "prospect" | "inactive" | "archived"
      credential_category:
        | "banking"
        | "irs"
        | "state"
        | "payroll"
        | "software"
        | "utility"
        | "other"
        | "payment"
      entity_type:
        | "llc"
        | "c_corp"
        | "s_corp"
        | "sole_prop"
        | "partnership"
        | "nonprofit"
        | "other"
      event_type:
        | "loan_payment"
        | "follow_up"
        | "renewal"
        | "filing_deadline"
        | "meeting"
        | "other"
      funding_stage:
        | "researching"
        | "applied"
        | "under_review"
        | "approved"
        | "funded"
        | "denied"
        | "closed"
      invoice_status: "draft" | "sent" | "paid" | "overdue" | "void"
      schedule_frequency:
        | "weekly"
        | "biweekly"
        | "semimonthly"
        | "monthly"
        | "quarterly"
      transaction_category:
        | "revenue"
        | "cogs"
        | "operating"
        | "payroll"
        | "tax"
        | "loan_payment"
        | "owner_draw"
        | "other"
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
      app_role: [
        "super_admin",
        "consultant",
        "assistant",
        "bookkeeper",
        "client",
      ],
      client_status: ["active", "prospect", "inactive", "archived"],
      credential_category: [
        "banking",
        "irs",
        "state",
        "payroll",
        "software",
        "utility",
        "other",
        "payment",
      ],
      entity_type: [
        "llc",
        "c_corp",
        "s_corp",
        "sole_prop",
        "partnership",
        "nonprofit",
        "other",
      ],
      event_type: [
        "loan_payment",
        "follow_up",
        "renewal",
        "filing_deadline",
        "meeting",
        "other",
      ],
      funding_stage: [
        "researching",
        "applied",
        "under_review",
        "approved",
        "funded",
        "denied",
        "closed",
      ],
      invoice_status: ["draft", "sent", "paid", "overdue", "void"],
      schedule_frequency: [
        "weekly",
        "biweekly",
        "semimonthly",
        "monthly",
        "quarterly",
      ],
      transaction_category: [
        "revenue",
        "cogs",
        "operating",
        "payroll",
        "tax",
        "loan_payment",
        "owner_draw",
        "other",
      ],
    },
  },
} as const

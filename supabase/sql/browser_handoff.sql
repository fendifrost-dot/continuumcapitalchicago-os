-- Browser handoff: client consent, master sessions, and the audit log.
-- Apply in the Lovable SQL editor. This file is not applied to production by the pull request.
--
-- Client passwords are never stored. CDP and live-view URLs are secrets.
-- anon and authenticated have no privileges. The edge function uses the service role.

CREATE TABLE IF NOT EXISTS public.browser_handoff_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('client_login', 'standing_consent', 'master')),
  portal text NOT NULL CHECK (portal IN ('cfpb', 'state_ag')),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.browser_handoff_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('session_consent', 'standing_consent', 'written_attestation')),
  agreement_version text NOT NULL,
  signer_name text NOT NULL CHECK (char_length(signer_name) BETWEEN 2 AND 80),
  signed_at timestamptz NOT NULL,
  signer_ip text CHECK (signer_ip IS NULL OR char_length(signer_ip) <= 64),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 400),
  attested_by uuid,
  evidence_document_id uuid REFERENCES public.documents (id) ON DELETE SET NULL,
  revoked_at timestamptz,
  revoked_by uuid,
  session_id uuid,
  link_id uuid REFERENCES public.browser_handoff_links (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.browser_handoff_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  link_id uuid NOT NULL REFERENCES public.browser_handoff_links (id) ON DELETE CASCADE,
  authorization_id uuid REFERENCES public.browser_handoff_authorizations (id) ON DELETE SET NULL,
  mode text NOT NULL CHECK (mode IN ('client', 'master')),
  portal text NOT NULL CHECK (portal IN ('cfpb', 'state_ag')),
  provider text,
  provider_session_id text,
  status text NOT NULL CHECK (
    status IN (
      'awaiting_consent',
      'awaiting_login',
      'handed_over',
      'agent_active',
      'stopped',
      'expired',
      'revoked'
    )
  ),
  live_url text,
  cdp_url text,
  agent_token_hash text NOT NULL UNIQUE CHECK (agent_token_hash ~ '^[0-9a-f]{64}$'),
  timeout_at timestamptz NOT NULL,
  handed_over_at timestamptz,
  stopped_at timestamptz,
  stop_reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.browser_handoff_authorizations
  DROP CONSTRAINT IF EXISTS browser_handoff_authorizations_session_id_fkey;
ALTER TABLE public.browser_handoff_authorizations
  ADD CONSTRAINT browser_handoff_authorizations_session_id_fkey
  FOREIGN KEY (session_id) REFERENCES public.browser_handoff_sessions (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.browser_handoff_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.browser_handoff_sessions (id) ON DELETE CASCADE,
  document_id uuid REFERENCES public.documents (id) ON DELETE SET NULL,
  remote_name text NOT NULL,
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.browser_handoff_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES public.browser_handoff_sessions (id) ON DELETE CASCADE,
  link_id uuid REFERENCES public.browser_handoff_links (id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients (id) ON DELETE CASCADE,
  actor_kind text NOT NULL CHECK (actor_kind IN ('client_link', 'staff', 'agent', 'system')),
  actor_id uuid,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS browser_handoff_links_client_idx
  ON public.browser_handoff_links (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS browser_handoff_sessions_client_idx
  ON public.browser_handoff_sessions (client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS browser_handoff_authorizations_client_idx
  ON public.browser_handoff_authorizations (client_id, signed_at DESC);
CREATE INDEX IF NOT EXISTS browser_handoff_audit_session_idx
  ON public.browser_handoff_audit (session_id, created_at);

COMMENT ON COLUMN public.browser_handoff_sessions.cdp_url IS
  'Secret. Service role only. Never return this on a client link.';
COMMENT ON COLUMN public.browser_handoff_sessions.live_url IS
  'Secret live-view URL. Service role only. Returned to the link holder while the session is open.';
COMMENT ON COLUMN public.browser_handoff_sessions.agent_token_hash IS
  'SHA-256 of the one-time agent token. The raw token is not stored.';
COMMENT ON TABLE public.browser_handoff_authorizations IS
  'Signed consent or a staff attestation. Stores the typed name, time, IP, user agent, and agreement version. Does not store passwords.';

ALTER TABLE public.browser_handoff_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.browser_handoff_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.browser_handoff_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.browser_handoff_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.browser_handoff_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.browser_handoff_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.browser_handoff_authorizations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.browser_handoff_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.browser_handoff_files FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.browser_handoff_audit FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.browser_handoff_links TO service_role;
GRANT ALL ON public.browser_handoff_authorizations TO service_role;
GRANT ALL ON public.browser_handoff_sessions TO service_role;
GRANT ALL ON public.browser_handoff_files TO service_role;
GRANT ALL ON public.browser_handoff_audit TO service_role;

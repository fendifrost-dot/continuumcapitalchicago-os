import { supabase } from "@/integrations/supabase/client";

export type HandoffAuthorization = {
  id: string;
  kind: string;
  agreementVersion: string;
  signerName: string;
  signedAt: string;
  revokedAt: string | null;
  hasEvidence: boolean;
};

export type HandoffSessionSummary = {
  id: string;
  mode: string;
  portal: string;
  status: string;
  createdAt: string;
  timeoutAt: string;
  handedOverAt: string | null;
  stoppedAt: string | null;
};

export type HandoffPayload = {
  ok?: boolean;
  error?: string;
  code?: string;
  path?: string;
  agentToken?: string;
  sessionId?: string;
  linkId?: string;
  liveUrl?: string | null;
  expiresAt?: string;
  status?: string;
  purpose?: string;
  portal?: string;
  portalLabel?: string;
  portalUrl?: string;
  requiresAdmin?: boolean;
  agreementTitle?: string | null;
  agreementText?: string | null;
  agreementVersion?: string | null;
  configured?: boolean;
  provider?: string;
  resumed?: boolean;
  authorizations?: HandoffAuthorization[];
  sessions?: HandoffSessionSummary[];
  sessionStatus?: string;
};

export async function callHandoff(body: Record<string, unknown>): Promise<HandoffPayload> {
  const { data, error } = await supabase.functions.invoke("browser-handoff", { body });
  if (!error) return (data ?? { ok: true }) as HandoffPayload;

  const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
  if (context?.json) {
    try {
      const payload = await context.json();
      if (payload && typeof payload === "object") return payload as HandoffPayload;
    } catch {
      // The function body was not JSON.
    }
  }
  const raw = error.message ?? "";
  const friendly = /failed to send a request|edge function/i.test(raw)
    ? "The handoff service could not be reached. Ask Continuum for a new link if this keeps happening."
    : raw;
  return {
    ok: false,
    error: friendly || "The handoff service could not be reached.",
    code: "request_failed",
  };
}

export function handoffUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return `${window.location.origin}${path}`;
}

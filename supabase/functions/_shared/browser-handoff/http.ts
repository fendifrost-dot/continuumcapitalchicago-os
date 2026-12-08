import { bearerToken, looksLikeJwt } from "../mail-agent-auth.ts";
import { authorizeHandoffAgentKey } from "./agent-key.ts";
import { clientNetwork } from "./rules.ts";
import type { BrowserHandoffService } from "./service.ts";
import { HandoffError, isPortalId, parsePortalInput } from "./types.ts";

const STAFF_ACTIONS = new Set([
  "provider_status",
  "create_client_link",
  "create_standing_link",
  "attest",
  "create_master_session",
  "list",
  "revoke_authorization",
  "audit",
]);

const AGENT_ACTIONS = new Set(["connect", "attach", "agent_stop", "agent_log", "agent_status"]);

const PUBLIC_ACTIONS = new Set(["inspect", "sign", "handover", "resume", "client_revoke"]);

export type HandoffHttpDeps = {
  service: BrowserHandoffService;
  authenticateAdmin: (
    req: Request,
  ) => Promise<{ userId: string } | { error: string; status: number }>;
  /** Raw BROWSER_HANDOFF_AGENT_KEY. Empty means bot create_link is refused. */
  agentKey?: string;
  /** Allowlisted published origin. Null when APP_URL is unset. */
  publicOrigin: (req: Request) => string | null;
};

export async function handleBrowserHandoffRequest(
  req: Request,
  deps: HandoffHttpDeps,
): Promise<Response> {
  if (req.method !== "POST")
    return json({ ok: false, error: "Method not allowed", code: "method" }, 405);
  const raw = await req.text();
  if (raw.length > 20_000)
    return json({ ok: false, error: "Request is too large.", code: "too_large" }, 413);
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Request could not be read.", code: "bad_request" }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "";
  const bearer = bearerToken(req.headers.get("Authorization"));

  try {
    if (action === "create_link") {
      return json(await createLinkAction(body, req, deps));
    }
    if (action === "stop" && bearer && !looksLikeJwt(bearer)) {
      return json(
        await deps.service.stop({
          sessionId: stringField(body, "sessionId"),
          staffId: null,
          agentToken: bearer,
        }),
      );
    }
    if (AGENT_ACTIONS.has(action)) return json(await agentAction(action, body, bearer, deps));
    if (STAFF_ACTIONS.has(action) || action === "stop") {
      return json(await staffAction(action, body, req, deps));
    }
    if (PUBLIC_ACTIONS.has(action)) return json(await publicAction(action, body, req, deps));
    return json({ ok: false, error: "Unknown action.", code: "bad_action" }, 400);
  } catch (error) {
    if (error instanceof HandoffError) {
      return json(
        { ok: false, error: error.message, code: error.code, ...(error.extra ?? {}) },
        error.status,
      );
    }
    return json({ ok: false, error: "The handoff service failed.", code: "internal" }, 500);
  }
}

async function createLinkAction(
  body: Record<string, unknown>,
  req: Request,
  deps: HandoffHttpDeps,
) {
  const gate = await authorizeHandoffAgentKey(req.headers.get("Authorization"), deps.agentKey);
  if (!gate.ok) throw new HandoffError(gate.status, gate.code, gate.error);
  const origin = deps.publicOrigin(req);
  if (!origin) {
    throw new HandoffError(
      503,
      "app_url_not_configured",
      "Set APP_URL to the published Continuum site so the handoff link has an address.",
    );
  }
  const mode = stringField(body, "mode");
  if (mode !== "master" && mode !== "client") {
    throw new HandoffError(400, "bad_mode", "Mode must be master or client.");
  }
  const portalRaw = stringField(body, "portal") || "cfpb";
  return deps.service.createAgentLink({
    clientId: stringField(body, "client_id") || stringField(body, "clientId"),
    mode,
    portal: parsePortalInput(portalRaw),
    complaintRef:
      stringField(body, "complaint_ref") ||
      stringField(body, "complaintRef") ||
      stringField(body, "purpose"),
    publicOrigin: origin,
  });
}

async function staffAction(
  action: string,
  body: Record<string, unknown>,
  req: Request,
  deps: HandoffHttpDeps,
) {
  const admin = await deps.authenticateAdmin(req);
  if ("error" in admin) throw new HandoffError(admin.status, "unauthorized", admin.error);
  const staffId = admin.userId;
  const network = clientNetwork(req.headers);
  if (action === "provider_status") return deps.service.providerStatus();
  if (action === "create_client_link") {
    return deps.service.createClientLink({
      clientId: stringField(body, "clientId"),
      portal: portalField(body),
      staffId,
    });
  }
  if (action === "create_standing_link") {
    return deps.service.createStandingLink({ clientId: stringField(body, "clientId"), staffId });
  }
  if (action === "attest") {
    return deps.service.attest({
      clientId: stringField(body, "clientId"),
      staffId,
      signerName: stringField(body, "signerName"),
      documentId: stringField(body, "documentId"),
      accepted: body.accepted,
      ip: network.ip,
      userAgent: network.userAgent,
    });
  }
  if (action === "create_master_session") {
    return deps.service.createMasterSession({
      clientId: stringField(body, "clientId"),
      portal: portalField(body),
      staffId,
    });
  }
  if (action === "list") return deps.service.list(stringField(body, "clientId"));
  if (action === "stop") {
    return deps.service.stop({ sessionId: stringField(body, "sessionId"), staffId });
  }
  if (action === "revoke_authorization") {
    return deps.service.revokeAuthorization({
      authorizationId: stringField(body, "authorizationId"),
      staffId,
    });
  }
  if (action === "audit") return deps.service.auditLog(stringField(body, "sessionId"));
  throw new HandoffError(400, "bad_action", "Unknown action.");
}

async function agentAction(
  action: string,
  body: Record<string, unknown>,
  bearer: string,
  deps: HandoffHttpDeps,
) {
  if (!bearer || looksLikeJwt(bearer)) throw new HandoffError(401, "unauthorized", "Unauthorized.");
  const sessionId = stringField(body, "sessionId");
  if (action === "connect") return deps.service.connect({ sessionId, agentToken: bearer });
  if (action === "agent_status") return deps.service.agentStatus({ sessionId, agentToken: bearer });
  if (action === "agent_stop") {
    return deps.service.stop({ sessionId, staffId: null, agentToken: bearer });
  }
  if (action === "attach") {
    return deps.service.attach({
      sessionId,
      agentToken: bearer,
      documentIds: stringList(body, "documentIds"),
    });
  }
  if (action === "agent_log") {
    return deps.service.agentLog({
      sessionId,
      agentToken: bearer,
      action: stringField(body, "event"),
      detail: body.detail,
    });
  }
  throw new HandoffError(400, "bad_action", "Unknown action.");
}

async function publicAction(
  action: string,
  body: Record<string, unknown>,
  req: Request,
  deps: HandoffHttpDeps,
) {
  const token = stringField(body, "token");
  const staffId = await optionalAdmin(req, deps);
  const network = clientNetwork(req.headers);
  if (action === "inspect") return deps.service.inspect(token);
  if (action === "sign") {
    return deps.service.sign({
      token,
      accepted: body.accepted,
      signerName: stringField(body, "signerName"),
      ip: network.ip,
      userAgent: network.userAgent,
    });
  }
  if (action === "handover") return deps.service.handover({ token, staffId });
  if (action === "resume") return deps.service.resume({ token, staffId });
  if (action === "client_revoke") return deps.service.clientRevoke(token);
  throw new HandoffError(400, "bad_action", "Unknown action.");
}

async function optionalAdmin(req: Request, deps: HandoffHttpDeps): Promise<string | null> {
  const bearer = bearerToken(req.headers.get("Authorization"));
  if (!bearer || !looksLikeJwt(bearer)) return null;
  const admin = await deps.authenticateAdmin(req);
  if ("error" in admin) return null;
  return admin.userId;
}

function portalField(body: Record<string, unknown>) {
  const portal = stringField(body, "portal") || "cfpb";
  if (!isPortalId(portal))
    throw new HandoffError(400, "bad_portal", "That portal is not available.");
  return portal;
}

function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value.trim() : "";
}

function stringList(body: Record<string, unknown>, key: string): string[] {
  const value = body[key];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

import type { HandoffStore } from "./store.ts";
import { HandoffError, OPEN_SESSION_STATUSES } from "./types.ts";
import type {
  AuditRecord,
  AuthorizationKind,
  AuthorizationRecord,
  FileRecord,
  LinkPurpose,
  LinkRecord,
  PortalId,
  SessionMode,
  SessionRecord,
  SessionStatus,
  StoredDocument,
} from "./types.ts";

type Row = Record<string, unknown>;

type QueryResult = { data: Row[] | null; error: { message: string } | null };
type SingleResult = { data: Row | null; error: { message: string } | null };

interface Query extends PromiseLike<QueryResult> {
  select(columns?: string): Query;
  insert(row: unknown): Query;
  update(row: unknown): Query;
  eq(column: string, value: unknown): Query;
  is(column: string, value: null): Query;
  in(column: string, values: readonly string[]): Query;
  gt(column: string, value: string): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
  maybeSingle(): Promise<SingleResult>;
}

export interface HandoffDb {
  from(table: string): Query;
  storage: {
    from(bucket: string): {
      download(path: string): Promise<{ data: Blob | null; error: { message: string } | null }>;
    };
  };
}

const STORAGE_ERROR = "The handoff record could not be saved.";

export function createSupabaseHandoffStore(db: HandoffDb): HandoffStore {
  const fail = (error: { message: string } | null) => {
    if (error) throw new HandoffError(500, "storage", STORAGE_ERROR);
  };

  return {
    async clientExists(clientId) {
      const { data, error } = await db
        .from("clients")
        .select("id")
        .eq("id", clientId)
        .maybeSingle();
      fail(error);
      return Boolean(data);
    },

    async insertLink(row) {
      const { error } = await db.from("browser_handoff_links").insert(linkToRow(row));
      fail(error);
    },

    async findLinkByHash(hash) {
      const { data, error } = await db
        .from("browser_handoff_links")
        .select("*")
        .eq("token_hash", hash)
        .maybeSingle();
      fail(error);
      return data ? linkFromRow(data) : null;
    },

    async claimLink(id, at) {
      const { data, error } = await db
        .from("browser_handoff_links")
        .update({ used_at: at })
        .eq("id", id)
        .is("used_at", null)
        .select("id");
      fail(error);
      return (data?.length ?? 0) > 0;
    },

    async releaseLink(id) {
      const { error } = await db
        .from("browser_handoff_links")
        .update({ used_at: null })
        .eq("id", id);
      fail(error);
    },

    async revokeLink(id, at) {
      const { error } = await db
        .from("browser_handoff_links")
        .update({ revoked_at: at })
        .eq("id", id);
      fail(error);
    },

    async insertAuthorization(row) {
      const { error } = await db.from("browser_handoff_authorizations").insert(authToRow(row));
      fail(error);
    },

    async listAuthorizations(clientId) {
      const { data, error } = await db
        .from("browser_handoff_authorizations")
        .select("*")
        .eq("client_id", clientId)
        .order("signed_at", { ascending: false });
      fail(error);
      return (data ?? []).map(authFromRow);
    },

    async findAuthorization(id) {
      const { data, error } = await db
        .from("browser_handoff_authorizations")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      fail(error);
      return data ? authFromRow(data) : null;
    },

    async activeStandingAuthorization(clientId) {
      const { data, error } = await db
        .from("browser_handoff_authorizations")
        .select("*")
        .eq("client_id", clientId)
        .in("kind", ["standing_consent", "written_attestation"])
        .is("revoked_at", null)
        .order("signed_at", { ascending: false })
        .limit(1);
      fail(error);
      const row = data?.[0];
      return row ? authFromRow(row) : null;
    },

    async revokeAuthorization(id, at, by) {
      const { error } = await db
        .from("browser_handoff_authorizations")
        .update({ revoked_at: at, revoked_by: by })
        .eq("id", id)
        .is("revoked_at", null);
      fail(error);
    },

    async insertSession(row) {
      const { error } = await db.from("browser_handoff_sessions").insert(sessionToRow(row));
      fail(error);
    },

    async updateSession(id, patch) {
      const { error } = await db
        .from("browser_handoff_sessions")
        .update(sessionPatch(patch))
        .eq("id", id);
      fail(error);
    },

    async findSession(id) {
      const { data, error } = await db
        .from("browser_handoff_sessions")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      fail(error);
      return data ? sessionFromRow(data) : null;
    },

    async findSessionByLink(linkId) {
      const { data, error } = await db
        .from("browser_handoff_sessions")
        .select("*")
        .eq("link_id", linkId)
        .maybeSingle();
      fail(error);
      return data ? sessionFromRow(data) : null;
    },

    async listSessions(clientId) {
      const { data, error } = await db
        .from("browser_handoff_sessions")
        .select("*")
        .eq("client_id", clientId)
        .order("created_at", { ascending: false })
        .limit(20);
      fail(error);
      return (data ?? []).map(sessionFromRow);
    },

    async activeSessionForClient(clientId, nowIso) {
      const { data, error } = await db
        .from("browser_handoff_sessions")
        .select("*")
        .eq("client_id", clientId)
        .in("status", OPEN_SESSION_STATUSES)
        .gt("timeout_at", nowIso)
        .limit(1);
      fail(error);
      const row = data?.[0];
      return row ? sessionFromRow(row) : null;
    },

    async insertAudit(row) {
      const { error } = await db.from("browser_handoff_audit").insert({
        id: row.id,
        session_id: row.sessionId,
        link_id: row.linkId,
        client_id: row.clientId,
        actor_kind: row.actorKind,
        actor_id: row.actorId,
        action: row.action,
        detail: row.detail,
        created_at: row.createdAt,
      });
      fail(error);
    },

    async listAudit(sessionId) {
      const { data, error } = await db
        .from("browser_handoff_audit")
        .select("*")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true });
      fail(error);
      return (data ?? []).map(auditFromRow);
    },

    async insertFile(row) {
      const { error } = await db.from("browser_handoff_files").insert({
        id: row.id,
        session_id: row.sessionId,
        document_id: row.documentId,
        remote_name: row.remoteName,
        content_type: row.contentType,
        size_bytes: row.sizeBytes,
        uploaded_at: row.uploadedAt,
      });
      fail(error);
    },

    async listFiles(sessionId) {
      const { data, error } = await db
        .from("browser_handoff_files")
        .select("*")
        .eq("session_id", sessionId)
        .order("uploaded_at", { ascending: true });
      fail(error);
      return (data ?? []).map(fileFromRow);
    },

    async getDocument(documentId, clientId) {
      const { data, error } = await db
        .from("documents")
        .select("id, file_name, file_path, mime_type, size_bytes, client_id, company_id")
        .eq("id", documentId)
        .maybeSingle();
      fail(error);
      if (!data) return null;
      if (data.client_id === clientId) return documentFromRow(data);
      const companyId = typeof data.company_id === "string" ? data.company_id : "";
      if (!companyId) return null;
      const company = await db
        .from("companies")
        .select("id")
        .eq("id", companyId)
        .eq("client_id", clientId)
        .maybeSingle();
      fail(company.error);
      return company.data ? documentFromRow(data) : null;
    },

    async downloadDocument(filePath) {
      const { data, error } = await db.storage.from("documents").download(filePath);
      if (error || !data) {
        throw new HandoffError(404, "document_missing", "That document is not in storage.");
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

function linkToRow(row: LinkRecord) {
  return {
    id: row.id,
    client_id: row.clientId,
    purpose: row.purpose,
    portal: row.portal,
    token_hash: row.tokenHash,
    expires_at: row.expiresAt,
    used_at: row.usedAt,
    revoked_at: row.revokedAt,
    created_by: row.createdBy,
    created_at: row.createdAt,
  };
}

function linkFromRow(row: Row): LinkRecord {
  return {
    id: required(row, "id"),
    clientId: required(row, "client_id"),
    purpose: required(row, "purpose") as LinkPurpose,
    portal: required(row, "portal") as PortalId,
    tokenHash: required(row, "token_hash"),
    expiresAt: required(row, "expires_at"),
    usedAt: optional(row, "used_at"),
    revokedAt: optional(row, "revoked_at"),
    createdBy: required(row, "created_by"),
    createdAt: required(row, "created_at"),
  };
}

function authToRow(row: AuthorizationRecord) {
  return {
    id: row.id,
    client_id: row.clientId,
    kind: row.kind,
    agreement_version: row.agreementVersion,
    signer_name: row.signerName,
    signed_at: row.signedAt,
    signer_ip: row.signerIp,
    user_agent: row.userAgent,
    attested_by: row.attestedBy,
    evidence_document_id: row.evidenceDocumentId,
    revoked_at: row.revokedAt,
    revoked_by: row.revokedBy,
    session_id: row.sessionId,
    link_id: row.linkId,
  };
}

function authFromRow(row: Row): AuthorizationRecord {
  return {
    id: required(row, "id"),
    clientId: required(row, "client_id"),
    kind: required(row, "kind") as AuthorizationKind,
    agreementVersion: required(row, "agreement_version"),
    signerName: required(row, "signer_name"),
    signedAt: required(row, "signed_at"),
    signerIp: optional(row, "signer_ip") ?? "unknown",
    userAgent: optional(row, "user_agent") ?? "unknown",
    attestedBy: optional(row, "attested_by"),
    evidenceDocumentId: optional(row, "evidence_document_id"),
    revokedAt: optional(row, "revoked_at"),
    revokedBy: optional(row, "revoked_by"),
    sessionId: optional(row, "session_id"),
    linkId: optional(row, "link_id"),
  };
}

function sessionToRow(row: SessionRecord) {
  return {
    id: row.id,
    client_id: row.clientId,
    link_id: row.linkId,
    authorization_id: row.authorizationId,
    mode: row.mode,
    portal: row.portal,
    provider: row.provider,
    provider_session_id: row.providerSessionId,
    status: row.status,
    live_url: row.liveUrl,
    cdp_url: row.cdpUrl,
    agent_token_hash: row.agentTokenHash,
    timeout_at: row.timeoutAt,
    handed_over_at: row.handedOverAt,
    stopped_at: row.stoppedAt,
    stop_reason: row.stopReason,
    created_by: row.createdBy,
    created_at: row.createdAt,
  };
}

function sessionPatch(patch: Partial<SessionRecord>): Row {
  const map: Record<string, string> = {
    authorizationId: "authorization_id",
    provider: "provider",
    providerSessionId: "provider_session_id",
    status: "status",
    liveUrl: "live_url",
    cdpUrl: "cdp_url",
    timeoutAt: "timeout_at",
    handedOverAt: "handed_over_at",
    stoppedAt: "stopped_at",
    stopReason: "stop_reason",
  };
  const out: Row = {};
  for (const [key, column] of Object.entries(map)) {
    if (key in patch) out[column] = patch[key as keyof SessionRecord] ?? null;
  }
  return out;
}

function sessionFromRow(row: Row): SessionRecord {
  return {
    id: required(row, "id"),
    clientId: required(row, "client_id"),
    linkId: required(row, "link_id"),
    authorizationId: optional(row, "authorization_id"),
    mode: required(row, "mode") as SessionMode,
    portal: required(row, "portal") as PortalId,
    provider: optional(row, "provider"),
    providerSessionId: optional(row, "provider_session_id"),
    status: required(row, "status") as SessionStatus,
    liveUrl: optional(row, "live_url"),
    cdpUrl: optional(row, "cdp_url"),
    agentTokenHash: required(row, "agent_token_hash"),
    timeoutAt: required(row, "timeout_at"),
    handedOverAt: optional(row, "handed_over_at"),
    stoppedAt: optional(row, "stopped_at"),
    stopReason: optional(row, "stop_reason"),
    createdBy: required(row, "created_by"),
    createdAt: required(row, "created_at"),
  };
}

function auditFromRow(row: Row): AuditRecord {
  const detail = row.detail;
  return {
    id: required(row, "id"),
    sessionId: optional(row, "session_id"),
    linkId: optional(row, "link_id"),
    clientId: required(row, "client_id"),
    actorKind: required(row, "actor_kind") as AuditRecord["actorKind"],
    actorId: optional(row, "actor_id"),
    action: required(row, "action"),
    detail:
      detail && typeof detail === "object" && !Array.isArray(detail)
        ? (detail as Record<string, unknown>)
        : {},
    createdAt: required(row, "created_at"),
  };
}

function fileFromRow(row: Row): FileRecord {
  const size = row.size_bytes;
  return {
    id: required(row, "id"),
    sessionId: required(row, "session_id"),
    documentId: optional(row, "document_id") ?? "",
    remoteName: required(row, "remote_name"),
    contentType: required(row, "content_type"),
    sizeBytes: typeof size === "number" ? size : 0,
    uploadedAt: required(row, "uploaded_at"),
  };
}

function documentFromRow(row: Row): StoredDocument {
  const size = row.size_bytes;
  return {
    id: required(row, "id"),
    fileName: required(row, "file_name"),
    filePath: required(row, "file_path"),
    mimeType: optional(row, "mime_type"),
    sizeBytes: typeof size === "number" ? size : null,
  };
}

function required(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value) {
    throw new HandoffError(500, "storage", "The handoff record could not be read.");
  }
  return value;
}

function optional(row: Row, key: string): string | null {
  const value = row[key];
  if (value == null) return null;
  if (typeof value !== "string") {
    throw new HandoffError(500, "storage", "The handoff record could not be read.");
  }
  return value;
}

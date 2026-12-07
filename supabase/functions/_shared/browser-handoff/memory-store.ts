import type { HandoffStore } from "./store.ts";
import { OPEN_SESSION_STATUSES, type StoredDocument } from "./types.ts";
import type {
  AuditRecord,
  AuthorizationRecord,
  FileRecord,
  LinkRecord,
  SessionRecord,
} from "./types.ts";

type MemoryDocument = StoredDocument & { clientId: string; bytes: Uint8Array };

/** In-memory store for tests. Production uses the Supabase store. */
export class MemoryHandoffStore implements HandoffStore {
  clients = new Set<string>();
  links = new Map<string, LinkRecord>();
  authorizations = new Map<string, AuthorizationRecord>();
  sessions = new Map<string, SessionRecord>();
  audits: AuditRecord[] = [];
  files: FileRecord[] = [];
  documents = new Map<string, MemoryDocument>();

  clientExists(clientId: string): Promise<boolean> {
    return Promise.resolve(this.clients.has(clientId));
  }

  insertLink(row: LinkRecord): Promise<void> {
    this.links.set(row.id, row);
    return Promise.resolve();
  }

  findLinkByHash(hash: string): Promise<LinkRecord | null> {
    for (const link of this.links.values()) {
      if (link.tokenHash === hash) return Promise.resolve(link);
    }
    return Promise.resolve(null);
  }

  claimLink(id: string, at: string): Promise<boolean> {
    const link = this.links.get(id);
    if (!link || link.usedAt) return Promise.resolve(false);
    link.usedAt = at;
    return Promise.resolve(true);
  }

  releaseLink(id: string): Promise<void> {
    const link = this.links.get(id);
    if (link) link.usedAt = null;
    return Promise.resolve();
  }

  revokeLink(id: string, at: string): Promise<void> {
    const link = this.links.get(id);
    if (link) link.revokedAt = at;
    return Promise.resolve();
  }

  insertAuthorization(row: AuthorizationRecord): Promise<void> {
    this.authorizations.set(row.id, row);
    return Promise.resolve();
  }

  listAuthorizations(clientId: string): Promise<AuthorizationRecord[]> {
    return Promise.resolve(
      [...this.authorizations.values()].filter((row) => row.clientId === clientId),
    );
  }

  findAuthorization(id: string): Promise<AuthorizationRecord | null> {
    return Promise.resolve(this.authorizations.get(id) ?? null);
  }

  activeStandingAuthorization(clientId: string): Promise<AuthorizationRecord | null> {
    const rows = [...this.authorizations.values()].filter(
      (row) =>
        row.clientId === clientId &&
        !row.revokedAt &&
        (row.kind === "standing_consent" || row.kind === "written_attestation"),
    );
    rows.sort((a, b) => (a.signedAt < b.signedAt ? 1 : -1));
    return Promise.resolve(rows[0] ?? null);
  }

  revokeAuthorization(id: string, at: string, by: string | null): Promise<void> {
    const row = this.authorizations.get(id);
    if (row && !row.revokedAt) {
      row.revokedAt = at;
      row.revokedBy = by;
    }
    return Promise.resolve();
  }

  insertSession(row: SessionRecord): Promise<void> {
    this.sessions.set(row.id, row);
    return Promise.resolve();
  }

  updateSession(id: string, patch: Partial<SessionRecord>): Promise<void> {
    const row = this.sessions.get(id);
    if (row) Object.assign(row, patch);
    return Promise.resolve();
  }

  findSession(id: string): Promise<SessionRecord | null> {
    return Promise.resolve(this.sessions.get(id) ?? null);
  }

  findSessionByLink(linkId: string): Promise<SessionRecord | null> {
    for (const session of this.sessions.values()) {
      if (session.linkId === linkId) return Promise.resolve(session);
    }
    return Promise.resolve(null);
  }

  listSessions(clientId: string): Promise<SessionRecord[]> {
    return Promise.resolve(
      [...this.sessions.values()]
        .filter((row) => row.clientId === clientId)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    );
  }

  activeSessionForClient(clientId: string, nowIso: string): Promise<SessionRecord | null> {
    for (const session of this.sessions.values()) {
      if (
        session.clientId === clientId &&
        OPEN_SESSION_STATUSES.includes(session.status) &&
        session.timeoutAt > nowIso
      ) {
        return Promise.resolve(session);
      }
    }
    return Promise.resolve(null);
  }

  insertAudit(row: AuditRecord): Promise<void> {
    this.audits.push(row);
    return Promise.resolve();
  }

  listAudit(sessionId: string): Promise<AuditRecord[]> {
    return Promise.resolve(this.audits.filter((row) => row.sessionId === sessionId));
  }

  insertFile(row: FileRecord): Promise<void> {
    this.files.push(row);
    return Promise.resolve();
  }

  listFiles(sessionId: string): Promise<FileRecord[]> {
    return Promise.resolve(this.files.filter((row) => row.sessionId === sessionId));
  }

  getDocument(documentId: string, clientId: string): Promise<StoredDocument | null> {
    const document = this.documents.get(documentId);
    if (!document || document.clientId !== clientId) return Promise.resolve(null);
    return Promise.resolve(document);
  }

  downloadDocument(filePath: string): Promise<Uint8Array> {
    for (const document of this.documents.values()) {
      if (document.filePath === filePath) return Promise.resolve(document.bytes);
    }
    return Promise.reject(new Error("missing"));
  }
}

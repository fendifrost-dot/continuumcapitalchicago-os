import type {
  AuditRecord,
  AuthorizationRecord,
  FileRecord,
  LinkRecord,
  SessionRecord,
  StoredDocument,
} from "./types.ts";

export interface HandoffStore {
  clientExists(clientId: string): Promise<boolean>;
  insertLink(row: LinkRecord): Promise<void>;
  findLinkByHash(hash: string): Promise<LinkRecord | null>;
  claimLink(id: string, at: string): Promise<boolean>;
  releaseLink(id: string): Promise<void>;
  revokeLink(id: string, at: string): Promise<void>;
  insertAuthorization(row: AuthorizationRecord): Promise<void>;
  listAuthorizations(clientId: string): Promise<AuthorizationRecord[]>;
  findAuthorization(id: string): Promise<AuthorizationRecord | null>;
  activeStandingAuthorization(clientId: string): Promise<AuthorizationRecord | null>;
  revokeAuthorization(id: string, at: string, by: string | null): Promise<void>;
  insertSession(row: SessionRecord): Promise<void>;
  updateSession(id: string, patch: Partial<SessionRecord>): Promise<void>;
  findSession(id: string): Promise<SessionRecord | null>;
  findSessionByLink(linkId: string): Promise<SessionRecord | null>;
  listSessions(clientId: string): Promise<SessionRecord[]>;
  activeSessionForClient(clientId: string, nowIso: string): Promise<SessionRecord | null>;
  insertAudit(row: AuditRecord): Promise<void>;
  listAudit(sessionId: string): Promise<AuditRecord[]>;
  insertFile(row: FileRecord): Promise<void>;
  listFiles(sessionId: string): Promise<FileRecord[]>;
  getDocument(documentId: string, clientId: string): Promise<StoredDocument | null>;
  downloadDocument(filePath: string): Promise<Uint8Array>;
}

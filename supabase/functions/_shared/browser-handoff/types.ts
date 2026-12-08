export const LINK_TTL_MS = 45 * 60 * 1000;
export const MIN_BROWSER_REMAINING_MS = 60 * 1000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACH_FILES = 5;

export const PORTALS = {
  cfpb: {
    id: "cfpb",
    label: "Consumer Financial Protection Bureau",
    shortLabel: "CFPB",
    url: "https://www.consumerfinance.gov/complaint/",
  },
  state_ag: {
    id: "state_ag",
    label: "Illinois Attorney General",
    shortLabel: "Illinois AG",
    url: "https://www.illinoisattorneygeneral.gov/consumers/",
  },
} as const;

export type PortalId = keyof typeof PORTALS;
export type LinkPurpose = "client_login" | "standing_consent" | "master";
export type SessionMode = "client" | "master";
export type AuthorizationKind = "session_consent" | "standing_consent" | "written_attestation";
export type SessionStatus =
  | "awaiting_consent"
  | "awaiting_login"
  | "handed_over"
  | "agent_active"
  | "stopped"
  | "expired"
  | "revoked";

export const OPEN_SESSION_STATUSES: readonly SessionStatus[] = [
  "awaiting_consent",
  "awaiting_login",
  "handed_over",
  "agent_active",
];

export const AGENT_SESSION_STATUSES: readonly SessionStatus[] = ["handed_over", "agent_active"];

export function isPortalId(value: string): value is PortalId {
  return value === "cfpb" || value === "state_ag";
}

/** Bot-facing portal name. `il_ag` is stored as `state_ag`. */
export function publicPortalName(portal: PortalId): "cfpb" | "il_ag" {
  return portal === "cfpb" ? "cfpb" : "il_ag";
}

export function parsePortalInput(value: string): PortalId {
  if (value === "cfpb") return "cfpb";
  if (value === "il_ag" || value === "state_ag") return "state_ag";
  throw new HandoffError(400, "bad_portal", "That portal is not available.");
}

export function portalById(id: PortalId) {
  return PORTALS[id];
}

export class HandoffError extends Error {
  readonly status: number;
  readonly code: string;
  readonly extra?: Record<string, unknown>;

  constructor(status: number, code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = "HandoffError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export type LinkRecord = {
  id: string;
  clientId: string;
  purpose: LinkPurpose;
  portal: PortalId;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdBy: string | null;
  createdAt: string;
};

export type AuthorizationRecord = {
  id: string;
  clientId: string;
  kind: AuthorizationKind;
  agreementVersion: string;
  signerName: string;
  signedAt: string;
  signerIp: string;
  userAgent: string;
  attestedBy: string | null;
  evidenceDocumentId: string | null;
  revokedAt: string | null;
  revokedBy: string | null;
  sessionId: string | null;
  linkId: string | null;
};

export type SessionRecord = {
  id: string;
  clientId: string;
  linkId: string;
  authorizationId: string | null;
  mode: SessionMode;
  portal: PortalId;
  provider: string | null;
  providerSessionId: string | null;
  status: SessionStatus;
  liveUrl: string | null;
  cdpUrl: string | null;
  agentTokenHash: string;
  timeoutAt: string;
  handedOverAt: string | null;
  stoppedAt: string | null;
  stopReason: string | null;
  createdBy: string | null;
  createdAt: string;
};

export type AuditRecord = {
  id: string;
  sessionId: string | null;
  linkId: string | null;
  clientId: string;
  actorKind: "client_link" | "staff" | "agent" | "system";
  actorId: string | null;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export type FileRecord = {
  id: string;
  sessionId: string;
  documentId: string;
  remoteName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
};

export type StoredDocument = {
  id: string;
  fileName: string;
  filePath: string;
  mimeType: string | null;
  sizeBytes: number | null;
};

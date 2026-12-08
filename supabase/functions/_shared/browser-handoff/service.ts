import {
  agreementForPurpose,
  AGREEMENT_VERSION,
  attestationAgreement,
  standingAgreement,
} from "./agreement.ts";
import type { CdpSocket } from "./cdp-navigate.ts";
import { navigateOverCdp } from "./cdp-navigate.ts";
import { notConfiguredMessage, type BrowserProvider } from "./provider.ts";
import { redactDetail } from "./redact.ts";
import {
  assertAccepted,
  assertSignerName,
  assertUploadable,
  assertUuid,
  portalUrl,
  sanitizeFileName,
  screenFor,
  timeoutMinutes,
} from "./rules.ts";
import type { HandoffStore } from "./store.ts";
import { hashToken, isPlausibleToken, timingSafeEqual } from "./tokens.ts";
import {
  AGENT_SESSION_STATUSES,
  HandoffError,
  LINK_TTL_MS,
  MAX_ATTACH_FILES,
  MIN_BROWSER_REMAINING_MS,
  OPEN_SESSION_STATUSES,
  portalById,
  publicPortalName,
  type AuthorizationRecord,
  type LinkRecord,
  type PortalId,
  type SessionRecord,
  type SessionStatus,
} from "./types.ts";

const AGENT_LOG_ACTIONS = new Set([
  "navigated",
  "filled_form",
  "uploaded",
  "submitted",
  "needs_human",
  "note",
]);

export type HandoffDeps = {
  store: HandoffStore;
  provider: BrowserProvider;
  clock: () => Date;
  newToken: () => string;
  newId: () => string;
  openSocket: (url: string) => CdpSocket;
};

export class BrowserHandoffService {
  private readonly deps: HandoffDeps;

  constructor(deps: HandoffDeps) {
    this.deps = deps;
  }

  providerStatus() {
    const configured = this.deps.provider.configured();
    return {
      ok: true as const,
      provider: this.deps.provider.id,
      configured,
      ...(configured
        ? {}
        : { error: notConfiguredMessage(this.deps.provider.id), code: "not_configured" }),
    };
  }

  async createClientLink(input: { clientId: string; portal: PortalId; staffId: string }) {
    const clientId = assertUuid(input.clientId, "Client");
    await this.assertClient(clientId);
    await this.assertNoActiveSession(clientId);
    const portal = portalById(input.portal);
    const now = this.deps.clock();
    const expiresAt = new Date(now.getTime() + LINK_TTL_MS).toISOString();
    const token = this.deps.newToken();
    const agentToken = this.deps.newToken();
    const link = await this.blankLink({
      clientId,
      purpose: "client_login",
      portal: input.portal,
      token,
      expiresAt,
      staffId: input.staffId,
      now,
    });
    const session = await this.blankSession({
      clientId,
      linkId: link.id,
      mode: "client",
      portal: input.portal,
      agentToken,
      timeoutAt: expiresAt,
      staffId: input.staffId,
      now,
      status: "awaiting_consent",
    });
    await this.deps.store.insertLink(link);
    await this.deps.store.insertSession(session);
    await this.audit({
      session,
      link,
      actorKind: "staff",
      actorId: input.staffId,
      action: "client_link_created",
      detail: { portal: portal.id },
    });
    return {
      ok: true as const,
      linkId: link.id,
      sessionId: session.id,
      path: `/handoff/${token}`,
      expiresAt,
      agentToken,
      portal: portal.id,
      portalLabel: portal.label,
    };
  }

  async createStandingLink(input: { clientId: string; staffId: string }) {
    const clientId = assertUuid(input.clientId, "Client");
    await this.assertClient(clientId);
    const now = this.deps.clock();
    const expiresAt = new Date(now.getTime() + LINK_TTL_MS).toISOString();
    const token = this.deps.newToken();
    const link = await this.blankLink({
      clientId,
      purpose: "standing_consent",
      portal: "cfpb",
      token,
      expiresAt,
      staffId: input.staffId,
      now,
    });
    await this.deps.store.insertLink(link);
    await this.audit({
      session: null,
      link,
      actorKind: "staff",
      actorId: input.staffId,
      action: "standing_link_created",
      detail: { agreementVersion: AGREEMENT_VERSION },
    });
    return {
      ok: true as const,
      linkId: link.id,
      path: `/handoff/${token}`,
      expiresAt,
      agreementVersion: AGREEMENT_VERSION,
    };
  }

  async attest(input: {
    clientId: string;
    staffId: string;
    signerName: string;
    documentId: string;
    accepted: unknown;
    ip: string;
    userAgent: string;
  }) {
    assertAccepted(input.accepted);
    const clientId = assertUuid(input.clientId, "Client");
    const documentId = assertUuid(input.documentId, "Document");
    await this.assertClient(clientId);
    const signerName = assertSignerName(input.signerName);
    const document = await this.deps.store.getDocument(documentId, clientId);
    if (!document) {
      throw new HandoffError(404, "document_missing", "Attach a document from this client's file.");
    }
    const now = this.deps.clock().toISOString();
    const authorization: AuthorizationRecord = {
      id: this.deps.newId(),
      clientId,
      kind: "written_attestation",
      agreementVersion: attestationAgreement().version,
      signerName,
      signedAt: now,
      signerIp: input.ip,
      userAgent: input.userAgent,
      attestedBy: input.staffId,
      evidenceDocumentId: documentId,
      revokedAt: null,
      revokedBy: null,
      sessionId: null,
      linkId: null,
    };
    await this.deps.store.insertAuthorization(authorization);
    await this.audit({
      session: null,
      link: null,
      clientId,
      actorKind: "staff",
      actorId: input.staffId,
      action: "written_authorization_attested",
      detail: {
        authorizationId: authorization.id,
        documentId,
        agreementVersion: AGREEMENT_VERSION,
      },
    });
    return {
      ok: true as const,
      authorizationId: authorization.id,
      agreementVersion: AGREEMENT_VERSION,
    };
  }

  async createMasterSession(input: { clientId: string; portal: PortalId; staffId: string }) {
    const clientId = assertUuid(input.clientId, "Client");
    await this.assertClient(clientId);
    const authorization = await this.deps.store.activeStandingAuthorization(clientId);
    if (!authorization) {
      throw new HandoffError(
        409,
        "authorization_required",
        "A client authorization must be on file before a master session can start.",
      );
    }
    await this.assertNoActiveSession(clientId);
    this.requireProvider();
    const now = this.deps.clock();
    const expiresAt = new Date(now.getTime() + LINK_TTL_MS).toISOString();
    const token = this.deps.newToken();
    const agentToken = this.deps.newToken();
    const link = await this.blankLink({
      clientId,
      purpose: "master",
      portal: input.portal,
      token,
      expiresAt,
      staffId: input.staffId,
      now,
    });
    link.usedAt = now.toISOString();
    const session = await this.blankSession({
      clientId,
      linkId: link.id,
      mode: "master",
      portal: input.portal,
      agentToken,
      timeoutAt: expiresAt,
      staffId: input.staffId,
      now,
      status: "awaiting_login",
    });
    session.authorizationId = authorization.id;
    const browser = await this.startBrowser(session, expiresAt);
    session.provider = this.deps.provider.id;
    session.providerSessionId = browser.providerSessionId;
    session.liveUrl = browser.liveUrl;
    session.cdpUrl = browser.cdpUrl;
    try {
      await this.deps.store.insertLink(link);
      await this.deps.store.insertSession(session);
    } catch (error) {
      await this.safeStop(browser.providerSessionId);
      throw error;
    }
    await this.openPortal(session, link);
    await this.audit({
      session,
      link,
      actorKind: "staff",
      actorId: input.staffId,
      action: "master_session_started",
      detail: { portal: input.portal, authorizationId: authorization.id },
    });
    return {
      ok: true as const,
      linkId: link.id,
      sessionId: session.id,
      path: `/handoff/${token}`,
      expiresAt,
      agentToken,
      liveUrl: browser.liveUrl,
      portal: input.portal,
      portalLabel: portalById(input.portal).label,
    };
  }

  /**
   * Bot-created link. The browser stays off until a person opens the page.
   * A master link still needs a standing authorization, and the live browser
   * starts only after a signed-in Continuum administrator opens it.
   */
  async createAgentLink(input: {
    clientId: string;
    mode: "master" | "client";
    portal: PortalId;
    complaintRef: string;
    publicOrigin: string;
  }) {
    const clientId = assertUuid(input.clientId, "Client");
    await this.assertClient(clientId);
    if (input.mode !== "master" && input.mode !== "client") {
      throw new HandoffError(400, "bad_mode", "Mode must be master or client.");
    }
    let authorizationId: string | null = null;
    if (input.mode === "master") {
      const authorization = await this.deps.store.activeStandingAuthorization(clientId);
      if (!authorization) {
        throw new HandoffError(
          409,
          "master_requires_authorization",
          "No standing authorization is on file. Send a client link, or ask Fendi to upload written authorization.",
        );
      }
      authorizationId = authorization.id;
    }
    await this.assertNoActiveSession(clientId);
    const now = this.deps.clock();
    const expiresAt = new Date(now.getTime() + LINK_TTL_MS).toISOString();
    const token = this.deps.newToken();
    const agentToken = this.deps.newToken();
    const purpose = input.mode === "master" ? "master" : "client_login";
    const link = await this.blankLink({
      clientId,
      purpose,
      portal: input.portal,
      token,
      expiresAt,
      staffId: null,
      now,
    });
    const session = await this.blankSession({
      clientId,
      linkId: link.id,
      mode: input.mode,
      portal: input.portal,
      agentToken,
      timeoutAt: expiresAt,
      staffId: null,
      now,
      status: "awaiting_consent",
    });
    session.authorizationId = authorizationId;
    await this.deps.store.insertLink(link);
    await this.deps.store.insertSession(session);
    const complaintRef = input.complaintRef.trim().slice(0, 200);
    await this.audit({
      session,
      link,
      actorKind: "agent",
      actorId: null,
      action: "agent_link_created",
      detail: {
        mode: input.mode,
        portal: input.portal,
        ...(complaintRef ? { complaint_ref: complaintRef } : {}),
      },
    });
    const origin = input.publicOrigin.replace(/\/$/, "");
    return {
      ok: true as const,
      handoff_url: `${origin}/handoff/${token}`,
      expires_at: expiresAt,
      link_id: link.id,
      session_id: session.id,
      agent_token: agentToken,
      mode: input.mode,
      portal: publicPortalName(input.portal),
    };
  }

  async inspect(token: string) {
    const link = await this.requireLink(token);
    this.assertLinkCurrent(link);
    const session = await this.deps.store.findSessionByLink(link.id);
    if (session) await this.expireIfNeeded(session);
    const fresh = session ? await this.deps.store.findSession(session.id) : null;
    const portal = portalById(link.portal);
    const agreement =
      link.purpose === "master" ? null : agreementForPurpose(link.purpose, link.portal);
    return {
      ok: true as const,
      purpose: link.purpose,
      portal: link.portal,
      portalLabel: portal.label,
      portalUrl: portal.url,
      expiresAt: fresh?.timeoutAt ?? link.expiresAt,
      status: fresh?.status ?? (link.usedAt ? "authorized" : "awaiting_consent"),
      requiresAdmin: link.purpose === "master",
      agreementVersion: agreement?.version ?? null,
      agreementTitle: agreement?.title ?? null,
      agreementText: agreement?.text ?? null,
    };
  }

  async sign(input: {
    token: string;
    accepted: unknown;
    signerName: string;
    ip: string;
    userAgent: string;
  }) {
    const link = await this.requireLink(input.token);
    this.assertLinkCurrent(link);
    if (link.purpose === "master") {
      throw new HandoffError(
        403,
        "admin_required",
        "An administrator opens this session in Continuum.",
      );
    }
    assertAccepted(input.accepted);
    const signerName = assertSignerName(input.signerName);
    if (link.purpose === "standing_consent") return this.signStanding(link, signerName, input);
    return this.signClient(link, signerName, input);
  }

  async handover(input: { token: string; staffId: string | null }) {
    const link = await this.requireLink(input.token);
    this.assertLinkCurrent(link);
    if (link.purpose === "master" && !input.staffId) {
      throw new HandoffError(
        403,
        "admin_required",
        "An administrator has to hand this browser over.",
      );
    }
    const session = await this.requireSessionForLink(link);
    await this.expireIfNeeded(session);
    const fresh = await this.requireSession(session.id);
    if (fresh.status === "handed_over" || fresh.status === "agent_active") {
      return { ok: true as const, status: fresh.status, sessionId: fresh.id };
    }
    if (fresh.status !== "awaiting_login") {
      throw new HandoffError(409, "not_ready", "Sign in before handing the browser over.", {
        sessionStatus: fresh.status,
      });
    }
    const at = this.deps.clock().toISOString();
    await this.deps.store.updateSession(fresh.id, { status: "handed_over", handedOverAt: at });
    await this.audit({
      session: fresh,
      link,
      actorKind: input.staffId ? "staff" : "client_link",
      actorId: input.staffId,
      action: "handed_over",
      detail: { portal: fresh.portal },
    });
    return { ok: true as const, status: "handed_over" as const, sessionId: fresh.id };
  }

  async resume(input: { token: string; staffId: string | null }) {
    const link = await this.requireLink(input.token);
    this.assertLinkCurrent(link);
    if (link.purpose === "master" && !input.staffId) {
      throw new HandoffError(
        403,
        "admin_required",
        "Sign in to Continuum as an administrator to open this.",
      );
    }
    if (link.purpose === "standing_consent") {
      return {
        ok: true as const,
        purpose: link.purpose,
        status: link.usedAt ? "authorized" : "awaiting_consent",
        liveUrl: null,
      };
    }
    const session = await this.requireSessionForLink(link);
    await this.expireIfNeeded(session);
    const fresh = await this.requireSession(session.id);
    if (
      link.purpose === "master" &&
      input.staffId &&
      fresh.status === "awaiting_consent" &&
      !fresh.liveUrl
    ) {
      return this.openDeferredMaster(link, fresh, input.staffId);
    }
    if (
      !fresh.liveUrl ||
      !OPEN_SESSION_STATUSES.includes(fresh.status) ||
      fresh.status === "awaiting_consent"
    ) {
      return {
        ok: true as const,
        purpose: link.purpose,
        status: fresh.status,
        sessionId: fresh.id,
        liveUrl: null,
        expiresAt: fresh.timeoutAt,
      };
    }
    return {
      ok: true as const,
      purpose: link.purpose,
      status: fresh.status,
      sessionId: fresh.id,
      liveUrl: fresh.liveUrl,
      expiresAt: fresh.timeoutAt,
      portalLabel: portalById(fresh.portal).label,
    };
  }

  private async openDeferredMaster(link: LinkRecord, session: SessionRecord, staffId: string) {
    const authorization = await this.deps.store.activeStandingAuthorization(session.clientId);
    if (!authorization) {
      throw new HandoffError(
        409,
        "master_requires_authorization",
        "No standing authorization is on file. Send a client link, or ask Fendi to upload written authorization.",
      );
    }
    const remaining = new Date(link.expiresAt).getTime() - this.deps.clock().getTime();
    if (remaining < MIN_BROWSER_REMAINING_MS) {
      throw new HandoffError(410, "expired", "This link is about to expire. Ask for a new one.");
    }
    this.requireProvider();
    const now = this.deps.clock().toISOString();
    const claimed = await this.deps.store.claimLink(link.id, now);
    if (!claimed) {
      const again = await this.deps.store.findSession(session.id);
      if (again?.liveUrl) {
        return {
          ok: true as const,
          purpose: link.purpose,
          status: again.status,
          sessionId: again.id,
          liveUrl: again.liveUrl,
          expiresAt: again.timeoutAt,
          portalLabel: portalById(again.portal).label,
        };
      }
      throw new HandoffError(
        409,
        "link_busy",
        "This link is already being opened. Refresh in a moment.",
      );
    }
    let providerSessionId = "";
    let liveUrl = "";
    try {
      const browser = await this.startBrowser(session, link.expiresAt);
      providerSessionId = browser.providerSessionId;
      liveUrl = browser.liveUrl;
      await this.deps.store.updateSession(session.id, {
        status: "awaiting_login",
        provider: this.deps.provider.id,
        providerSessionId,
        liveUrl,
        cdpUrl: browser.cdpUrl,
        authorizationId: authorization.id,
        timeoutAt: link.expiresAt,
      });
      session.providerSessionId = providerSessionId;
      session.cdpUrl = browser.cdpUrl;
    } catch (error) {
      await this.deps.store.releaseLink(link.id);
      if (providerSessionId) await this.safeStop(providerSessionId);
      throw error;
    }
    await this.openPortal(session, link);
    await this.audit({
      session,
      link,
      actorKind: "staff",
      actorId: staffId,
      action: "master_browser_opened",
      detail: { portal: session.portal, authorizationId: authorization.id },
    });
    return {
      ok: true as const,
      purpose: link.purpose,
      status: "awaiting_login" as const,
      sessionId: session.id,
      liveUrl,
      expiresAt: link.expiresAt,
      portalLabel: portalById(session.portal).label,
    };
  }

  async clientRevoke(token: string) {
    const link = await this.requireLink(token);
    const now = this.deps.clock().toISOString();
    if (link.purpose === "standing_consent") {
      const authorizations = await this.deps.store.listAuthorizations(link.clientId);
      const match = authorizations.find((row) => row.linkId === link.id && !row.revokedAt);
      if (match) await this.deps.store.revokeAuthorization(match.id, now, null);
      await this.deps.store.revokeLink(link.id, now);
      await this.audit({
        session: null,
        link,
        actorKind: "client_link",
        actorId: null,
        action: "standing_authorization_revoked",
        detail: { authorizationId: match?.id ?? null },
      });
      return { ok: true as const, status: "revoked" as const };
    }
    const session = await this.deps.store.findSessionByLink(link.id);
    if (session) {
      await this.stopSession(session, "client_revoke", null);
      if (session.authorizationId) {
        await this.deps.store.revokeAuthorization(session.authorizationId, now, null);
      }
    }
    await this.deps.store.revokeLink(link.id, now);
    return { ok: true as const, status: "revoked" as const };
  }

  async connect(input: { sessionId: string; agentToken: string }) {
    const session = await this.requireAgent(input.sessionId, input.agentToken);
    if (!AGENT_SESSION_STATUSES.includes(session.status) || !session.cdpUrl) {
      throw new HandoffError(409, "not_ready", "The client has not handed over the browser.", {
        sessionStatus: session.status,
      });
    }
    if (session.status === "handed_over") {
      await this.deps.store.updateSession(session.id, { status: "agent_active" });
    }
    const files = await this.deps.store.listFiles(session.id);
    await this.audit({
      session,
      link: null,
      actorKind: "agent",
      actorId: null,
      action: "agent_connected",
      detail: { portal: session.portal },
    });
    return {
      ok: true as const,
      sessionId: session.id,
      status: "agent_active" as const,
      cdpUrl: session.cdpUrl,
      portal: session.portal,
      portalUrl: portalUrl(session.portal),
      timeoutAt: session.timeoutAt,
      files: files.map((file) => ({
        documentId: file.documentId,
        remoteName: file.remoteName,
        contentType: file.contentType,
      })),
      fileInput: {
        provider: session.provider,
        referenceBy: "remoteName",
        note: "Each file was uploaded into the cloud browser session. Select remoteName in the page file input.",
      },
    };
  }

  async agentStatus(input: { sessionId: string; agentToken: string }) {
    const session = await this.requireAgent(input.sessionId, input.agentToken);
    return {
      ok: true as const,
      sessionId: session.id,
      status: session.status,
      timeoutAt: session.timeoutAt,
      ready: AGENT_SESSION_STATUSES.includes(session.status),
    };
  }

  async attach(input: { sessionId: string; agentToken: string; documentIds: string[] }) {
    const session = await this.requireAgent(input.sessionId, input.agentToken);
    if (!AGENT_SESSION_STATUSES.includes(session.status) || !session.providerSessionId) {
      throw new HandoffError(
        409,
        "not_ready",
        "Hand the browser over before attaching documents.",
        {
          sessionStatus: session.status,
        },
      );
    }
    const ids = [...new Set(input.documentIds.map((id) => assertUuid(id, "Document")))];
    if (!ids.length || ids.length > MAX_ATTACH_FILES) {
      throw new HandoffError(400, "invalid_files", "Attach between 1 and 5 documents.");
    }
    const attached = [];
    for (const documentId of ids) {
      const document = await this.deps.store.getDocument(documentId, session.clientId);
      if (!document)
        throw new HandoffError(
          404,
          "document_missing",
          "That document is not on this client's file.",
        );
      const bytes = await this.deps.store.downloadDocument(document.filePath);
      const mime = assertUploadable(document.mimeType ?? "application/pdf", bytes.byteLength);
      const remoteName = sanitizeFileName(document.fileName);
      const uploaded = await this.deps.provider.uploadFile({
        providerSessionId: session.providerSessionId,
        fileName: remoteName,
        contentType: mime,
        bytes,
      });
      const row = {
        id: this.deps.newId(),
        sessionId: session.id,
        documentId,
        remoteName: uploaded.remoteName,
        contentType: mime,
        sizeBytes: bytes.byteLength,
        uploadedAt: this.deps.clock().toISOString(),
      };
      await this.deps.store.insertFile(row);
      await this.audit({
        session,
        link: null,
        actorKind: "agent",
        actorId: null,
        action: "document_attached",
        detail: { documentId, sizeBytes: bytes.byteLength },
      });
      attached.push({ documentId, remoteName: uploaded.remoteName, contentType: mime });
    }
    return { ok: true as const, files: attached };
  }

  async agentLog(input: {
    sessionId: string;
    agentToken: string;
    action: string;
    detail: unknown;
  }) {
    const session = await this.requireAgent(input.sessionId, input.agentToken);
    if (!AGENT_LOG_ACTIONS.has(input.action)) {
      throw new HandoffError(400, "bad_action", "That log action is not allowed.");
    }
    await this.audit({
      session,
      link: null,
      actorKind: "agent",
      actorId: null,
      action: input.action,
      detail: redactDetail(input.detail),
    });
    return { ok: true as const };
  }

  async stop(input: { sessionId: string; staffId: string | null; agentToken?: string }) {
    const sessionId = assertUuid(input.sessionId, "Session");
    const session = await this.deps.store.findSession(sessionId);
    if (!session) throw new HandoffError(404, "not_found", "This session is not valid.");
    if (input.agentToken) await this.requireAgent(sessionId, input.agentToken);
    await this.stopSession(session, input.staffId ? "staff_stop" : "agent_stop", input.staffId);
    return { ok: true as const, status: "stopped" as const };
  }

  async revokeAuthorization(input: { authorizationId: string; staffId: string }) {
    const authorizationId = assertUuid(input.authorizationId, "Authorization");
    const row = await this.deps.store.findAuthorization(authorizationId);
    if (!row) throw new HandoffError(404, "not_found", "That authorization is not on file.");
    const now = this.deps.clock().toISOString();
    await this.deps.store.revokeAuthorization(authorizationId, now, input.staffId);
    await this.audit({
      session: null,
      link: null,
      clientId: row.clientId,
      actorKind: "staff",
      actorId: input.staffId,
      action: "authorization_revoked",
      detail: { authorizationId },
    });
    return { ok: true as const };
  }

  async list(clientId: string) {
    const id = assertUuid(clientId, "Client");
    await this.assertClient(id);
    const [sessions, authorizations] = await Promise.all([
      this.deps.store.listSessions(id),
      this.deps.store.listAuthorizations(id),
    ]);
    for (const session of sessions) await this.expireIfNeeded(session);
    const freshSessions = await this.deps.store.listSessions(id);
    return {
      ok: true as const,
      authorizations: authorizations.map((row) => ({
        id: row.id,
        kind: row.kind,
        agreementVersion: row.agreementVersion,
        signerName: row.signerName,
        signedAt: row.signedAt,
        revokedAt: row.revokedAt,
        hasEvidence: Boolean(row.evidenceDocumentId),
      })),
      sessions: freshSessions.map((session) => ({
        id: session.id,
        mode: session.mode,
        portal: session.portal,
        status: session.status,
        createdAt: session.createdAt,
        timeoutAt: session.timeoutAt,
        handedOverAt: session.handedOverAt,
        stoppedAt: session.stoppedAt,
      })),
    };
  }

  async auditLog(sessionId: string) {
    const id = assertUuid(sessionId, "Session");
    const session = await this.deps.store.findSession(id);
    if (!session) throw new HandoffError(404, "not_found", "This session is not valid.");
    const rows = await this.deps.store.listAudit(id);
    return {
      ok: true as const,
      events: rows.map((row) => ({
        id: row.id,
        action: row.action,
        actorKind: row.actorKind,
        createdAt: row.createdAt,
        detail: redactDetail(row.detail),
      })),
    };
  }

  private async signStanding(
    link: LinkRecord,
    signerName: string,
    input: { ip: string; userAgent: string },
  ) {
    if (link.usedAt) {
      return { ok: true as const, status: "authorized" as const, already: true };
    }
    const now = this.deps.clock().toISOString();
    const claimed = await this.deps.store.claimLink(link.id, now);
    if (!claimed) return { ok: true as const, status: "authorized" as const, already: true };
    const agreement = standingAgreement();
    const authorization: AuthorizationRecord = {
      id: this.deps.newId(),
      clientId: link.clientId,
      kind: "standing_consent",
      agreementVersion: agreement.version,
      signerName,
      signedAt: now,
      signerIp: input.ip,
      userAgent: input.userAgent,
      attestedBy: null,
      evidenceDocumentId: null,
      revokedAt: null,
      revokedBy: null,
      sessionId: null,
      linkId: link.id,
    };
    try {
      await this.deps.store.insertAuthorization(authorization);
    } catch (error) {
      await this.deps.store.releaseLink(link.id);
      throw error;
    }
    await this.audit({
      session: null,
      link,
      actorKind: "client_link",
      actorId: null,
      action: "standing_consent_signed",
      detail: { authorizationId: authorization.id, agreementVersion: agreement.version },
    });
    return {
      ok: true as const,
      status: "authorized" as const,
      agreementVersion: agreement.version,
    };
  }

  private async signClient(
    link: LinkRecord,
    signerName: string,
    input: { ip: string; userAgent: string },
  ) {
    const existing = await this.requireSessionForLink(link);
    await this.expireIfNeeded(existing);
    const session = await this.requireSession(existing.id);
    if (
      session.liveUrl &&
      (session.status === "awaiting_login" || AGENT_SESSION_STATUSES.includes(session.status))
    ) {
      return {
        ok: true as const,
        status: session.status,
        liveUrl: session.liveUrl,
        expiresAt: session.timeoutAt,
        resumed: true,
      };
    }
    if (session.status !== "awaiting_consent") {
      throw new HandoffError(409, "link_used", "This link was already used.");
    }
    const remaining = new Date(link.expiresAt).getTime() - this.deps.clock().getTime();
    if (remaining < MIN_BROWSER_REMAINING_MS) {
      throw new HandoffError(
        410,
        "expired",
        "This link is about to expire. Ask Continuum for a new one.",
      );
    }
    this.requireProvider();
    const now = this.deps.clock().toISOString();
    const claimed = await this.deps.store.claimLink(link.id, now);
    if (!claimed) {
      const again = await this.deps.store.findSession(session.id);
      if (again?.liveUrl) {
        return {
          ok: true as const,
          status: again.status,
          liveUrl: again.liveUrl,
          expiresAt: again.timeoutAt,
          resumed: true,
        };
      }
      throw new HandoffError(
        409,
        "link_busy",
        "This link is already being opened. Refresh in a moment.",
      );
    }
    let providerSessionId = "";
    let browserLiveUrl = "";
    let authorizationId = "";
    let agreementVersion = "";
    try {
      const browser = await this.startBrowser(session, link.expiresAt);
      providerSessionId = browser.providerSessionId;
      browserLiveUrl = browser.liveUrl;
      const agreement = agreementForPurpose("client_login", link.portal);
      agreementVersion = agreement.version;
      const authorization: AuthorizationRecord = {
        id: this.deps.newId(),
        clientId: link.clientId,
        kind: "session_consent",
        agreementVersion: agreement.version,
        signerName,
        signedAt: now,
        signerIp: input.ip,
        userAgent: input.userAgent,
        attestedBy: null,
        evidenceDocumentId: null,
        revokedAt: null,
        revokedBy: null,
        sessionId: session.id,
        linkId: link.id,
      };
      authorizationId = authorization.id;
      await this.deps.store.insertAuthorization(authorization);
      await this.deps.store.updateSession(session.id, {
        status: "awaiting_login",
        provider: this.deps.provider.id,
        providerSessionId: browser.providerSessionId,
        liveUrl: browser.liveUrl,
        cdpUrl: browser.cdpUrl,
        authorizationId: authorization.id,
        timeoutAt: link.expiresAt,
      });
      session.providerSessionId = browser.providerSessionId;
      session.cdpUrl = browser.cdpUrl;
      session.portal = link.portal;
    } catch (error) {
      await this.deps.store.releaseLink(link.id);
      if (providerSessionId) await this.safeStop(providerSessionId);
      throw error;
    }
    await this.openPortal(session, link);
    await this.audit({
      session,
      link,
      actorKind: "client_link",
      actorId: null,
      action: "session_consent_signed",
      detail: { authorizationId, agreementVersion },
    });
    return {
      ok: true as const,
      status: "awaiting_login" as const,
      liveUrl: browserLiveUrl,
      expiresAt: link.expiresAt,
      portalLabel: portalById(link.portal).label,
    };
  }

  private async requireAgent(sessionId: string, agentToken: string) {
    if (!isPlausibleToken(agentToken)) throw new HandoffError(401, "unauthorized", "Unauthorized.");
    const session = await this.deps.store.findSession(assertUuid(sessionId, "Session"));
    if (!session) throw new HandoffError(401, "unauthorized", "Unauthorized.");
    const digest = await hashToken(agentToken);
    if (!timingSafeEqual(digest, session.agentTokenHash)) {
      throw new HandoffError(401, "unauthorized", "Unauthorized.");
    }
    await this.expireIfNeeded(session);
    const fresh = await this.requireSession(session.id);
    if (fresh.status === "expired" || fresh.status === "stopped" || fresh.status === "revoked") {
      throw new HandoffError(410, "expired", "This browser session has ended.");
    }
    return fresh;
  }

  private async stopSession(session: SessionRecord, reason: string, staffId: string | null) {
    if (session.providerSessionId && OPEN_SESSION_STATUSES.includes(session.status)) {
      await this.safeStop(session.providerSessionId);
    }
    const at = this.deps.clock().toISOString();
    if (
      session.status !== "stopped" &&
      session.status !== "expired" &&
      session.status !== "revoked"
    ) {
      await this.deps.store.updateSession(session.id, {
        status: reason === "client_revoke" ? "revoked" : "stopped",
        stoppedAt: at,
        stopReason: reason,
      });
    }
    await this.audit({
      session,
      link: null,
      actorKind: staffId ? "staff" : reason === "client_revoke" ? "client_link" : "agent",
      actorId: staffId,
      action: "browser_stopped",
      detail: { reason },
    });
  }

  private async startBrowser(session: SessionRecord, timeoutAt: string) {
    const remaining = new Date(timeoutAt).getTime() - this.deps.clock().getTime();
    return this.deps.provider.createSession({
      timeoutMinutes: timeoutMinutes(remaining),
      screen: screenFor(session.mode),
      metadata: {
        app: "continuum-handoff",
        portal: session.portal,
        sessionId: session.id,
      },
    });
  }

  private async openPortal(session: SessionRecord, link: LinkRecord) {
    if (!session.cdpUrl) return;
    try {
      await navigateOverCdp(session.cdpUrl, portalUrl(session.portal), this.deps.openSocket);
      await this.audit({
        session,
        link,
        actorKind: "system",
        actorId: null,
        action: "portal_opened",
        detail: { portal: session.portal },
      });
    } catch {
      await this.audit({
        session,
        link,
        actorKind: "system",
        actorId: null,
        action: "portal_open_failed",
        detail: { portal: session.portal },
      });
    }
  }

  private async safeStop(providerSessionId: string) {
    try {
      await this.deps.provider.stopSession(providerSessionId);
    } catch {
      // The provider timeout still ends a browser we could not stop.
    }
  }

  private requireProvider() {
    if (!this.deps.provider.configured()) {
      throw new HandoffError(503, "not_configured", notConfiguredMessage(this.deps.provider.id));
    }
  }

  private async assertClient(clientId: string) {
    if (!(await this.deps.store.clientExists(clientId))) {
      throw new HandoffError(404, "not_found", "Client not found.");
    }
  }

  private async assertNoActiveSession(clientId: string) {
    const active = await this.deps.store.activeSessionForClient(
      clientId,
      this.deps.clock().toISOString(),
    );
    if (active) {
      throw new HandoffError(
        409,
        "session_open",
        "Stop the open browser session before starting another.",
      );
    }
  }

  private async requireLink(token: string) {
    if (!isPlausibleToken(token))
      throw new HandoffError(404, "not_found", "This link is not valid.");
    const link = await this.deps.store.findLinkByHash(await hashToken(token));
    if (!link) throw new HandoffError(404, "not_found", "This link is not valid.");
    return link;
  }

  private assertLinkCurrent(link: LinkRecord) {
    if (link.revokedAt) throw new HandoffError(410, "revoked", "This link was revoked.");
    if (link.expiresAt <= this.deps.clock().toISOString()) {
      throw new HandoffError(410, "expired", "This link has expired.");
    }
  }

  private async requireSessionForLink(link: LinkRecord) {
    const session = await this.deps.store.findSessionByLink(link.id);
    if (!session) throw new HandoffError(404, "not_found", "This link is not valid.");
    return session;
  }

  private async requireSession(id: string) {
    const session = await this.deps.store.findSession(id);
    if (!session) throw new HandoffError(404, "not_found", "This session is not valid.");
    return session;
  }

  private async expireIfNeeded(session: SessionRecord) {
    if (!OPEN_SESSION_STATUSES.includes(session.status)) return;
    if (session.timeoutAt > this.deps.clock().toISOString()) return;
    if (session.providerSessionId) await this.safeStop(session.providerSessionId);
    const at = this.deps.clock().toISOString();
    await this.deps.store.updateSession(session.id, {
      status: "expired",
      stoppedAt: at,
      stopReason: "timeout",
    });
    await this.audit({
      session,
      link: null,
      actorKind: "system",
      actorId: null,
      action: "session_expired",
      detail: { reason: "timeout" },
    });
  }

  private async blankLink(input: {
    clientId: string;
    purpose: LinkRecord["purpose"];
    portal: PortalId;
    token: string;
    expiresAt: string;
    staffId: string | null;
    now: Date;
  }): Promise<LinkRecord> {
    return {
      id: this.deps.newId(),
      clientId: input.clientId,
      purpose: input.purpose,
      portal: input.portal,
      tokenHash: await hashToken(input.token),
      expiresAt: input.expiresAt,
      usedAt: null,
      revokedAt: null,
      createdBy: input.staffId,
      createdAt: input.now.toISOString(),
    };
  }

  private async blankSession(input: {
    clientId: string;
    linkId: string;
    mode: SessionRecord["mode"];
    portal: PortalId;
    agentToken: string;
    timeoutAt: string;
    staffId: string | null;
    now: Date;
    status: SessionStatus;
  }): Promise<SessionRecord> {
    return {
      id: this.deps.newId(),
      clientId: input.clientId,
      linkId: input.linkId,
      authorizationId: null,
      mode: input.mode,
      portal: input.portal,
      provider: null,
      providerSessionId: null,
      status: input.status,
      liveUrl: null,
      cdpUrl: null,
      agentTokenHash: await hashToken(input.agentToken),
      timeoutAt: input.timeoutAt,
      handedOverAt: null,
      stoppedAt: null,
      stopReason: null,
      createdBy: input.staffId,
      createdAt: input.now.toISOString(),
    };
  }

  private async audit(input: {
    session: SessionRecord | null;
    link: LinkRecord | null;
    clientId?: string;
    actorKind: "client_link" | "staff" | "agent" | "system";
    actorId: string | null;
    action: string;
    detail: Record<string, unknown>;
  }) {
    const clientId = input.clientId ?? input.session?.clientId ?? input.link?.clientId;
    if (!clientId) return;
    await this.deps.store.insertAudit({
      id: this.deps.newId(),
      sessionId: input.session?.id ?? null,
      linkId: input.link?.id ?? input.session?.linkId ?? null,
      clientId,
      actorKind: input.actorKind,
      actorId: input.actorId,
      action: input.action,
      detail: redactDetail(input.detail),
      createdAt: this.deps.clock().toISOString(),
    });
  }
}

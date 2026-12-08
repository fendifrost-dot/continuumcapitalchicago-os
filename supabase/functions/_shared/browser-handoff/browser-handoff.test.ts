import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { AGREEMENT_VERSION, sessionAgreement, standingAgreement } from "./agreement.ts";
import { BrowserbaseProvider } from "./browserbase.ts";
import { BrowserUseProvider } from "./browser-use.ts";
import { navigateOverCdp, type CdpSocket } from "./cdp-navigate.ts";
import { handleBrowserHandoffRequest } from "./http.ts";
import { MemoryHandoffStore } from "./memory-store.ts";
import { createBrowserProvider, type BrowserProvider, type FetchLike } from "./provider.ts";
import { redactDetail, redactString } from "./redact.ts";
import { assertPortalUrl, assertSignerName, sanitizeFileName, timeoutMinutes } from "./rules.ts";
import { BrowserHandoffService, type HandoffDeps } from "./service.ts";
import { generateToken, hashToken } from "./tokens.ts";
import { HandoffError } from "./types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const CLIENT = "11111111-1111-4111-8111-111111111111";
const DOC = "33333333-3333-4333-8333-333333333333";
const STAFF_JWT = "header.payload.signature";

class FakeProvider implements BrowserProvider {
  readonly id = "browser_use" as const;
  configuredFlag = true;
  creates = 0;
  stopped: string[] = [];
  uploads: { fileName: string; size: number }[] = [];

  configured(): boolean {
    return this.configuredFlag;
  }

  createSession(): Promise<{
    providerSessionId: string;
    liveUrl: string;
    cdpUrl: string;
    timeoutAt: string;
  }> {
    if (!this.configuredFlag) {
      throw new HandoffError(
        503,
        "not_configured",
        "Browser Use is not configured. Set BROWSER_USE_API_KEY.",
      );
    }
    this.creates += 1;
    return Promise.resolve({
      providerSessionId: `prov-${this.creates}`,
      liveUrl: `https://live.example/${this.creates}`,
      cdpUrl: `wss://cdp.example/${this.creates}`,
      timeoutAt: "2026-12-07T15:45:00.000Z",
    });
  }

  stopSession(providerSessionId: string): Promise<void> {
    this.stopped.push(providerSessionId);
    return Promise.resolve();
  }

  uploadFile(input: {
    providerSessionId: string;
    fileName: string;
    contentType: string;
    bytes: Uint8Array;
  }): Promise<{ remoteName: string }> {
    this.uploads.push({ fileName: input.fileName, size: input.bytes.byteLength });
    return Promise.resolve({ remoteName: input.fileName });
  }
}

function scriptedSocket(): CdpSocket {
  const socket: CdpSocket = {
    ready: Promise.resolve(),
    onmessage: null,
    onerror: null,
    onclose: null,
    send(data: string) {
      const message = JSON.parse(data) as { id: number; method: string };
      const result =
        message.method === "Target.getTargets"
          ? { targetInfos: [{ targetId: "page-1", type: "page" }] }
          : message.method === "Target.attachToTarget"
            ? { sessionId: "session-1" }
            : {};
      socket.onmessage?.(JSON.stringify({ id: message.id, result }));
    },
    close() {
      return undefined;
    },
  };
  return socket;
}

function harness() {
  const store = new MemoryHandoffStore();
  store.clients.add(CLIENT);
  store.documents.set(DOC, {
    id: DOC,
    clientId: CLIENT,
    fileName: "bureau report.pdf",
    filePath: `${CLIENT}/Compliance/bureau.pdf`,
    mimeType: "application/pdf",
    sizeBytes: 4,
    bytes: new Uint8Array([1, 2, 3, 4]),
  });
  let now = new Date("2026-12-07T15:00:00.000Z");
  let n = 0;
  const tokens: string[] = [];
  const opened: string[] = [];
  const provider = new FakeProvider();
  const deps: HandoffDeps = {
    store,
    provider,
    clock: () => now,
    newToken: () => {
      const token = `tok${String(++n).padStart(2, "0")}${"a".repeat(40)}`;
      tokens.push(token);
      return token;
    },
    newId: () => `44444444-4444-4444-8444-${String(++n).padStart(12, "0")}`,
    openSocket: (url) => {
      opened.push(url);
      return scriptedSocket();
    },
  };
  return {
    store,
    provider,
    tokens,
    opened,
    service: new BrowserHandoffService(deps),
    setNow(value: Date) {
      now = value;
    },
  };
}

function staffRequest(body: Record<string, unknown>) {
  return new Request("https://continuum.example/browser-handoff", {
    method: "POST",
    headers: { Authorization: `Bearer ${STAFF_JWT}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function anonRequest(body: Record<string, unknown>) {
  return new Request("https://continuum.example/browser-handoff", {
    method: "POST",
    headers: {
      Authorization: "Bearer anon.header.sig",
      "Content-Type": "application/json",
      "x-forwarded-for": "203.0.113.8, 10.0.0.1",
      "user-agent": "Mozilla/5.0 (iPhone)",
    },
    body: JSON.stringify(body),
  });
}

function agentRequest(token: string, body: Record<string, unknown>) {
  return new Request("https://continuum.example/browser-handoff", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const AGENT_KEY = "handoff-bot-test-key";
const PUBLIC_ORIGIN = "https://continuumcapitalchicago.com";

function httpDeps(service: BrowserHandoffService, agentKey?: string) {
  return {
    service,
    agentKey,
    publicOrigin: () => PUBLIC_ORIGIN,
    authenticateAdmin: async (req: Request) => {
      const header = req.headers.get("Authorization") ?? "";
      if (header === `Bearer ${STAFF_JWT}`)
        return { userId: "22222222-2222-4222-8222-222222222222" };
      return { error: "Unauthorized", status: 401 };
    },
  };
}

test("tokens are unguessable and only their hashes are comparable", async () => {
  const first = generateToken();
  const second = generateToken();
  assert.equal(first.length >= 43, true);
  assert.notEqual(first, second);
  assert.match(first, /^[A-Za-z0-9_-]+$/);
  assert.equal(await hashToken(first), await hashToken(first));
  assert.notEqual(await hashToken(first), first);
});

test("a signed name rejects numbers and a Social Security number shape", () => {
  assert.equal(assertSignerName("  Jane   Client "), "Jane Client");
  assert.throws(
    () => assertSignerName("123-45-6789"),
    (error: unknown) => {
      assert.equal((error as HandoffError).code, "invalid_name");
      return true;
    },
  );
  assert.throws(
    () => assertSignerName("Jane 1234"),
    (error: unknown) => {
      return (error as HandoffError).code === "invalid_name";
    },
  );
});

test("logs drop passwords, emails, long numbers, and CDP addresses", () => {
  const detail = redactDetail({
    note: "ssn 123-45-6789 email jane@example.com",
    password: "hunter2",
    cdpUrl: "wss://cdp.example/secret",
    portal: "cfpb",
  });
  assert.equal(detail.password, "[redacted]");
  assert.equal(detail.cdpUrl, "[redacted]");
  assert.equal(detail.portal, "cfpb");
  assert.equal(String(detail.note).includes("123-45-6789"), false);
  assert.equal(String(detail.note).includes("jane@example.com"), false);
  assert.equal(redactString("wss://cdp.example/abc").includes("wss://"), false);
});

test("portal navigation stays on the allowlist", () => {
  assert.doesNotThrow(() => assertPortalUrl("https://www.consumerfinance.gov/complaint/"));
  assert.throws(() => assertPortalUrl("http://www.consumerfinance.gov/complaint/"));
  assert.throws(() => assertPortalUrl("https://evil.example/consumerfinance.gov"));
  assert.equal(timeoutMinutes(90_000), 2);
  assert.equal(sanitizeFileName("../../SSN 123.pdf"), "SSN_123.pdf");
});

test("the agreements name Continuum, Fendi, password handling, logging, and revoke", () => {
  const session = sessionAgreement("cfpb");
  const standing = standingAgreement();
  for (const text of [session.text, standing.text]) {
    assert.match(text, /Continuum Capital/);
    assert.match(text, /Fendi Frost/);
    assert.match(text, /will not store your password/);
    assert.match(text, /revoke/i);
    assert.match(text, /logged/);
    assert.equal(text.includes("Social Security number"), true);
  }
  assert.equal(session.version, AGREEMENT_VERSION);
});

test("a client link is single-use, consent-gated, and does not reveal the CDP URL", async () => {
  const { service, provider, tokens, store, opened } = harness();
  const created = await service.createClientLink({
    clientId: CLIENT,
    portal: "cfpb",
    staffId: "staff",
  });
  assert.equal(created.path, `/handoff/${tokens[0]}`);
  assert.equal(created.agentToken, tokens[1]);
  assert.equal(provider.creates, 0);
  await assert.rejects(
    () =>
      service.sign({
        token: tokens[0],
        accepted: false,
        signerName: "Jane Client",
        ip: "203.0.113.8",
        userAgent: "phone",
      }),
    (error: unknown) => (error as HandoffError).code === "consent_required",
  );
  const signed = await service.sign({
    token: tokens[0],
    accepted: true,
    signerName: "Jane Client",
    ip: "203.0.113.8",
    userAgent: "phone",
  });
  assert.equal(signed.liveUrl, "https://live.example/1");
  assert.equal("cdpUrl" in signed, false);
  assert.equal("agentToken" in signed, false);
  assert.equal(provider.creates, 1);
  assert.equal(opened[0], "wss://cdp.example/1");
  const again = await service.sign({
    token: tokens[0],
    accepted: true,
    signerName: "Jane Client",
    ip: "203.0.113.8",
    userAgent: "phone",
  });
  assert.equal(again.resumed, true);
  assert.equal(provider.creates, 1);

  await assert.rejects(
    () => service.connect({ sessionId: created.sessionId, agentToken: tokens[1] }),
    (error: unknown) => (error as HandoffError).code === "not_ready",
  );
  await service.handover({ token: tokens[0], staffId: null });
  const connected = await service.connect({ sessionId: created.sessionId, agentToken: tokens[1] });
  assert.equal(connected.cdpUrl, "wss://cdp.example/1");
  await assert.rejects(
    () => service.connect({ sessionId: created.sessionId, agentToken: tokens[0] }),
    (error: unknown) => (error as HandoffError).status === 401,
  );

  const attached = await service.attach({
    sessionId: created.sessionId,
    agentToken: tokens[1],
    documentIds: [DOC],
  });
  assert.deepEqual(attached.files, [
    { documentId: DOC, remoteName: "bureau_report.pdf", contentType: "application/pdf" },
  ]);
  assert.equal(provider.uploads[0]?.fileName, "bureau_report.pdf");

  const audit = JSON.stringify(store.audits);
  assert.equal(audit.includes("Jane Client"), false);
  assert.equal(audit.includes(tokens[0]), false);
  assert.equal(audit.includes(tokens[1]), false);
  assert.equal(audit.includes("wss://"), false);
  assert.equal(store.authorizations.values().next().value?.signerName, "Jane Client");
  assert.equal(store.authorizations.values().next().value?.signerIp, "203.0.113.8");
});

test("a stopped link cannot start a second browser", async () => {
  const { service, provider, tokens } = harness();
  const created = await service.createClientLink({
    clientId: CLIENT,
    portal: "cfpb",
    staffId: "staff",
  });
  await service.sign({
    token: tokens[0],
    accepted: true,
    signerName: "Jane Client",
    ip: "203.0.113.8",
    userAgent: "phone",
  });
  await service.stop({ sessionId: created.sessionId, staffId: "staff" });
  assert.deepEqual(provider.stopped, ["prov-1"]);
  await assert.rejects(
    () =>
      service.sign({
        token: tokens[0],
        accepted: true,
        signerName: "Jane Client",
        ip: "203.0.113.8",
        userAgent: "phone",
      }),
    (error: unknown) => (error as HandoffError).code === "link_used",
  );
  assert.equal(provider.creates, 1);
});

test("an expired link stops the browser and reports that it expired", async () => {
  const { service, provider, tokens, setNow } = harness();
  const created = await service.createClientLink({
    clientId: CLIENT,
    portal: "cfpb",
    staffId: "staff",
  });
  await service.sign({
    token: tokens[0],
    accepted: true,
    signerName: "Jane Client",
    ip: "unknown",
    userAgent: "phone",
  });
  setNow(new Date("2026-12-07T15:46:00.000Z"));
  await assert.rejects(
    () => service.inspect(tokens[0]),
    (error: unknown) => (error as HandoffError).code === "expired",
  );
  await assert.rejects(
    () => service.connect({ sessionId: created.sessionId, agentToken: tokens[1] }),
    (error: unknown) => (error as HandoffError).code === "expired",
  );
  assert.deepEqual(provider.stopped, ["prov-1"]);
});

test("a missing Browser Use key is reported as not configured and does not open a browser", async () => {
  const { service, provider, tokens } = harness();
  const created = await service.createClientLink({
    clientId: CLIENT,
    portal: "cfpb",
    staffId: "staff",
  });
  provider.configuredFlag = false;
  await assert.rejects(
    () =>
      service.sign({
        token: tokens[0],
        accepted: true,
        signerName: "Jane Client",
        ip: "unknown",
        userAgent: "phone",
      }),
    (error: unknown) => {
      const handoff = error as HandoffError;
      assert.equal(handoff.code, "not_configured");
      assert.match(handoff.message, /not configured/);
      assert.match(handoff.message, /BROWSER_USE_API_KEY/);
      return true;
    },
  );
  assert.equal(provider.creates, 0);
  provider.configuredFlag = true;
  const signed = await service.sign({
    token: tokens[0],
    accepted: true,
    signerName: "Jane Client",
    ip: "unknown",
    userAgent: "phone",
  });
  assert.equal(signed.status, "awaiting_login");
  assert.equal(created.sessionId.length > 0, true);
});

test("a master session requires a standing authorization and an administrator to hand over", async () => {
  const { service, tokens, provider } = harness();
  await assert.rejects(
    () => service.createMasterSession({ clientId: CLIENT, portal: "state_ag", staffId: "staff" }),
    (error: unknown) => (error as HandoffError).code === "authorization_required",
  );
  const client = await service.createClientLink({
    clientId: CLIENT,
    portal: "cfpb",
    staffId: "staff",
  });
  await service.sign({
    token: tokens[0],
    accepted: true,
    signerName: "Jane Client",
    ip: "unknown",
    userAgent: "phone",
  });
  await service.stop({ sessionId: client.sessionId, staffId: "staff" });
  await assert.rejects(
    () => service.createMasterSession({ clientId: CLIENT, portal: "cfpb", staffId: "staff" }),
    (error: unknown) => (error as HandoffError).code === "authorization_required",
  );

  const standing = await service.createStandingLink({ clientId: CLIENT, staffId: "staff" });
  const standingToken = standing.path.split("/").pop() ?? "";
  await service.sign({
    token: standingToken,
    accepted: true,
    signerName: "Jane Client",
    ip: "198.51.100.10",
    userAgent: "phone",
  });
  const master = await service.createMasterSession({
    clientId: CLIENT,
    portal: "state_ag",
    staffId: "staff",
  });
  assert.equal(master.liveUrl, `https://live.example/${provider.creates}`);
  assert.match(master.portalLabel, /Illinois Attorney General/);
  const masterToken = master.path.split("/").pop() ?? "";
  await assert.rejects(
    () => service.resume({ token: masterToken, staffId: null }),
    (error: unknown) => (error as HandoffError).code === "admin_required",
  );
  await assert.rejects(
    () => service.handover({ token: masterToken, staffId: null }),
    (error: unknown) => (error as HandoffError).code === "admin_required",
  );
  const view = await service.resume({ token: masterToken, staffId: "staff" });
  assert.equal(view.liveUrl, master.liveUrl);
  await service.handover({ token: masterToken, staffId: "staff" });
  const connected = await service.connect({
    sessionId: master.sessionId,
    agentToken: master.agentToken,
  });
  assert.match(connected.cdpUrl, /^wss:\/\//);
  assert.equal(tokens.includes(master.agentToken), true);
});

test("a written attestation with an uploaded document authorizes a master session", async () => {
  const { service } = harness();
  await assert.rejects(
    () =>
      service.attest({
        clientId: CLIENT,
        staffId: "staff",
        signerName: "Fendi Frost",
        documentId: "99999999-9999-4999-8999-999999999999",
        accepted: true,
        ip: "unknown",
        userAgent: "desk",
      }),
    (error: unknown) => (error as HandoffError).code === "document_missing",
  );
  await service.attest({
    clientId: CLIENT,
    staffId: "staff",
    signerName: "Fendi Frost",
    documentId: DOC,
    accepted: true,
    ip: "203.0.113.4",
    userAgent: "desk",
  });
  const master = await service.createMasterSession({
    clientId: CLIENT,
    portal: "cfpb",
    staffId: "staff",
  });
  assert.equal(master.portal, "cfpb");
});

test("the HTTP API hides the CDP URL from the client and gives it to the scoped token", async () => {
  const { service, tokens, store } = harness();
  const deps = httpDeps(service);
  const createdResponse = await handleBrowserHandoffRequest(
    staffRequest({ action: "create_client_link", clientId: CLIENT, portal: "cfpb" }),
    deps,
  );
  const created = (await createdResponse.json()) as {
    sessionId: string;
    path: string;
    agentToken: string;
  };
  assert.equal(createdResponse.status, 200);
  const token = created.path.split("/").pop() ?? "";
  const denied = await handleBrowserHandoffRequest(
    anonRequest({ action: "create_client_link", clientId: CLIENT, portal: "cfpb" }),
    deps,
  );
  assert.equal(denied.status, 401);

  const signedResponse = await handleBrowserHandoffRequest(
    anonRequest({ action: "sign", token, accepted: true, signerName: "Jane Client" }),
    deps,
  );
  const signed = (await signedResponse.json()) as Record<string, unknown>;
  assert.equal(signed.liveUrl, "https://live.example/1");
  assert.equal(signed.cdpUrl, undefined);
  assert.equal(signed.agentToken, undefined);
  assert.equal(store.authorizations.values().next().value?.signerIp, "203.0.113.8");

  const early = await handleBrowserHandoffRequest(
    agentRequest(created.agentToken, { action: "connect", sessionId: created.sessionId }),
    deps,
  );
  const earlyBody = (await early.json()) as { code?: string; cdpUrl?: string };
  assert.equal(early.status, 409);
  assert.equal(earlyBody.cdpUrl, undefined);

  await handleBrowserHandoffRequest(anonRequest({ action: "handover", token }), deps);
  const connected = await handleBrowserHandoffRequest(
    agentRequest(created.agentToken, { action: "connect", sessionId: created.sessionId }),
    deps,
  );
  const connectedBody = (await connected.json()) as { cdpUrl?: string };
  assert.equal(connected.status, 200);
  assert.match(connectedBody.cdpUrl ?? "", /^wss:\/\//);

  const wrongSession = await handleBrowserHandoffRequest(
    agentRequest(created.agentToken, { action: "connect", sessionId: DOC }),
    deps,
  );
  assert.equal(wrongSession.status, 401);

  const logged = await handleBrowserHandoffRequest(
    agentRequest(tokens[1], {
      action: "agent_log",
      sessionId: created.sessionId,
      event: "note",
      detail: { password: "nope", comment: "ssn 123-45-6789" },
    }),
    deps,
  );
  assert.equal(logged.status, 200);
  const note = store.audits.find((row) => row.action === "note");
  assert.equal(note?.detail.password, "[redacted]");
  assert.equal(String(note?.detail.comment).includes("123-45-6789"), false);
});

test("browser use requests use the v4 session API and never record the login", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/api/v4/browsers") && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          id: "55555555-5555-4555-8555-555555555555",
          liveUrl: "https://live.browser-use.com/view",
          cdpUrl: "wss://connect.browser-use.com/browser",
          timeoutAt: "2026-12-07T16:00:00.000Z",
        }),
        { status: 201 },
      );
    }
    if (String(url).includes("/presigned-url")) {
      return new Response(
        JSON.stringify({
          url: "https://uploads.example/presign",
          method: "POST",
          fields: { key: "uploads/file.pdf" },
          fileName: "file.pdf",
          expiresIn: 120,
        }),
        { status: 200 },
      );
    }
    if (String(url) === "https://uploads.example/presign")
      return new Response(null, { status: 204 });
    if (init?.method === "PATCH") return new Response("{}", { status: 200 });
    return new Response("no", { status: 500 });
  };
  const provider = createBrowserProvider({ BROWSER_USE_API_KEY: "bu_test" }, fetchImpl);
  assert.equal(provider.id, "browser_use");
  const created = await provider.createSession({
    timeoutMinutes: 45,
    screen: { width: 412, height: 820 },
    metadata: { app: "continuum-handoff", portal: "cfpb", sessionId: CLIENT },
  });
  const headers = calls[0]?.init?.headers as Record<string, string>;
  assert.equal(headers["X-Browser-Use-API-Key"], "bu_test");
  assert.equal("Authorization" in headers, false);
  const body = JSON.parse(String(calls[0]?.init?.body)) as {
    enableRecording: boolean;
    timeout: number;
  };
  assert.equal(body.enableRecording, false);
  assert.equal(body.timeout, 45);
  const uploaded = await provider.uploadFile({
    providerSessionId: created.providerSessionId,
    fileName: "file.pdf",
    contentType: "application/pdf",
    bytes: new Uint8Array([1, 2, 3]),
  });
  assert.equal(uploaded.remoteName, "file.pdf");
  assert.match(
    calls[1]?.url ?? "",
    /\/api\/v2\/files\/browsers\/55555555-5555-4555-8555-555555555555\/presigned-url/,
  );
  await provider.stopSession(created.providerSessionId);
  assert.equal(calls.at(-1)?.init?.method, "PATCH");
  assert.equal(JSON.parse(String(calls.at(-1)?.init?.body)).action, "stop");

  const missing = new BrowserUseProvider("  ", fetchImpl);
  await assert.rejects(
    () =>
      missing.createSession({ timeoutMinutes: 45, screen: { width: 1, height: 1 }, metadata: {} }),
    (error: unknown) => {
      assert.match((error as HandoffError).message, /not configured/);
      return true;
    },
  );
});

test("browserbase is selected only when asked and uses its session API", async () => {
  const calls: string[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (String(url).endsWith("/v1/sessions") && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          id: "bb-1",
          connectUrl: "wss://connect.browserbase.com/bb-1",
          expiresAt: "2026-12-07T16:00:00.000Z",
        }),
        { status: 201 },
      );
    }
    if (String(url).endsWith("/debug")) {
      return new Response(
        JSON.stringify({ debuggerFullscreenUrl: "https://www.browserbase.com/devtools/bb-1" }),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 200 });
  };
  const fallback = createBrowserProvider({}, fetchImpl);
  assert.equal(fallback.configured(), false);
  const provider = createBrowserProvider(
    {
      BROWSER_PROVIDER: "browserbase",
      BROWSERBASE_API_KEY: "bb_test",
      BROWSERBASE_PROJECT_ID: "proj",
    },
    fetchImpl,
  );
  assert.equal(provider instanceof BrowserbaseProvider, true);
  const created = await provider.createSession({
    timeoutMinutes: 45,
    screen: { width: 1280, height: 900 },
    metadata: { app: "continuum-handoff" },
  });
  assert.equal(created.cdpUrl, "wss://connect.browserbase.com/bb-1");
  assert.match(created.liveUrl, /browserbase.com/);
  await provider.uploadFile({
    providerSessionId: created.providerSessionId,
    fileName: "file.pdf",
    contentType: "application/pdf",
    bytes: new Uint8Array([1]),
  });
  await provider.stopSession(created.providerSessionId);
  assert.equal(
    calls.some((call) => call.includes("/uploads")),
    true,
  );
  assert.equal(
    calls.some((call) => call.includes("REQUEST_RELEASE") || call.startsWith("POST")),
    true,
  );
});

test("CDP navigation opens the portal and does not follow an off-list address", async () => {
  const sent: string[] = [];
  await navigateOverCdp(
    "wss://cdp.example/browser",
    "https://www.consumerfinance.gov/complaint/",
    () => ({
      ready: Promise.resolve(),
      onmessage: null,
      onerror: null,
      onclose: null,
      send(data: string) {
        sent.push(data);
        const message = JSON.parse(data) as { id: number; method: string };
        const socket = this as CdpSocket;
        const result =
          message.method === "Target.getTargets"
            ? { targetInfos: [{ targetId: "page-1", type: "page" }] }
            : { sessionId: "session-1" };
        socket.onmessage?.(JSON.stringify({ id: message.id, result }));
      },
      close() {
        return undefined;
      },
    }),
  );
  assert.equal(
    sent.some((line) => line.includes("https://www.consumerfinance.gov/complaint/")),
    true,
  );
  await assert.rejects(() =>
    navigateOverCdp("wss://cdp.example/browser", "https://evil.example", scriptedSocket),
  );
});

test("the edge function, SQL, and config keep secrets out of clients", () => {
  const root = join(here, "../../../..");
  const index = readFileSync(join(here, "../../browser-handoff/index.ts"), "utf8");
  const config = readFileSync(join(root, "supabase/config.toml"), "utf8");
  const sql = readFileSync(join(root, "supabase/sql/browser_handoff.sql"), "utf8");
  const migration = readFileSync(
    join(root, "supabase/migrations/20261207180000_browser_handoff.sql"),
    "utf8",
  );
  assert.equal(sql, migration);
  assert.match(config, /\[functions\.browser-handoff\][\s\S]*verify_jwt = false/);
  assert.match(index, /BROWSER_USE_API_KEY/);
  assert.match(index, /BROWSER_HANDOFF_AGENT_KEY/);
  assert.equal(index.includes("console.log"), false);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(
    sql,
    /REVOKE ALL ON public\.browser_handoff_sessions FROM PUBLIC, anon, authenticated/,
  );
  assert.equal(/\bpassword\b\s+(text|bytea|varchar)/i.test(sql), false);
  for (const column of [
    "token_hash",
    "cdp_url",
    "live_url",
    "agent_token_hash",
    "signer_name",
    "signer_ip",
  ]) {
    assert.match(sql, new RegExp(column));
  }
});

test("create_link refuses a missing or wrong bot key and does not log it", async () => {
  const { service, provider } = harness();
  const body = { action: "create_link", client_id: CLIENT, mode: "client", portal: "cfpb" };
  const missing = await handleBrowserHandoffRequest(
    new Request("https://continuum.example/browser-handoff", {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    httpDeps(service),
  );
  const missingBody = (await missing.json()) as { code?: string; error?: string };
  assert.equal(missing.status, 503);
  assert.equal(missingBody.code, "agent_key_not_configured");
  assert.match(missingBody.error ?? "", /BROWSER_HANDOFF_AGENT_KEY/);
  assert.equal((missingBody.error ?? "").includes(AGENT_KEY), false);

  const wrong = await handleBrowserHandoffRequest(
    new Request("https://continuum.example/browser-handoff", {
      method: "POST",
      headers: { Authorization: "Bearer not-the-key", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    httpDeps(service, AGENT_KEY),
  );
  assert.equal(wrong.status, 401);
  assert.equal(provider.creates, 0);
});

test("a bot master link needs standing authorization and stays closed until an admin opens it", async () => {
  const { service, provider, store, tokens } = harness();
  const deps = httpDeps(service, AGENT_KEY);
  const denied = await handleBrowserHandoffRequest(
    new Request("https://continuum.example/browser-handoff", {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_link",
        client_id: CLIENT,
        mode: "master",
        portal: "il_ag",
        complaint_ref: "ssn 123-45-6789 jane@example.com",
      }),
    }),
    deps,
  );
  const deniedBody = (await denied.json()) as { code?: string };
  assert.equal(denied.status, 409);
  assert.equal(deniedBody.code, "master_requires_authorization");
  assert.equal(provider.creates, 0);

  const standing = await service.createStandingLink({ clientId: CLIENT, staffId: "staff" });
  const standingToken = standing.path.split("/").pop() ?? "";
  await service.sign({
    token: standingToken,
    accepted: true,
    signerName: "Jane Client",
    ip: "203.0.113.8",
    userAgent: "phone",
  });

  const createdResponse = await handleBrowserHandoffRequest(
    new Request("https://continuum.example/browser-handoff", {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_link",
        client_id: CLIENT,
        mode: "master",
        portal: "il_ag",
        complaint_ref: "ssn 123-45-6789 jane@example.com",
      }),
    }),
    deps,
  );
  const created = (await createdResponse.json()) as {
    handoff_url: string;
    expires_at: string;
    link_id: string;
    session_id: string;
    agent_token: string;
    portal: string;
    mode: string;
  };
  assert.equal(createdResponse.status, 200);
  assert.equal(created.mode, "master");
  assert.equal(created.portal, "il_ag");
  assert.match(created.handoff_url, new RegExp(`^${PUBLIC_ORIGIN}/handoff/`));
  assert.equal(created.handoff_url.includes(CLIENT), false);
  assert.equal(provider.creates, 0);
  const linkToken = created.handoff_url.split("/").pop() ?? "";
  assert.equal(tokens.includes(linkToken), true);

  const leaked = await handleBrowserHandoffRequest(
    anonRequest({ action: "resume", token: linkToken }),
    deps,
  );
  assert.equal(leaked.status, 403);
  assert.equal(provider.creates, 0);

  const opened = await handleBrowserHandoffRequest(
    staffRequest({ action: "resume", token: linkToken }),
    deps,
  );
  const openedBody = (await opened.json()) as { liveUrl?: string };
  assert.equal(opened.status, 200);
  assert.equal(openedBody.liveUrl, "https://live.example/1");
  assert.equal(provider.creates, 1);

  const again = await handleBrowserHandoffRequest(
    staffRequest({ action: "resume", token: linkToken }),
    deps,
  );
  const againBody = (await again.json()) as { liveUrl?: string };
  assert.equal(againBody.liveUrl, "https://live.example/1");
  assert.equal(provider.creates, 1);

  const audit = JSON.stringify(store.audits.filter((row) => row.action === "agent_link_created"));
  assert.match(audit, /"actorKind":"agent"/);
  assert.equal(audit.includes("123-45-6789"), false);
  assert.equal(audit.includes("jane@example.com"), false);
  assert.equal(audit.includes(created.agent_token), false);
});

test("a bot client link is single-use and expires without opening a second browser", async () => {
  const { service, provider, setNow } = harness();
  const deps = httpDeps(service, AGENT_KEY);
  const createdResponse = await handleBrowserHandoffRequest(
    new Request("https://continuum.example/browser-handoff", {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_link",
        client_id: CLIENT,
        mode: "client",
        portal: "cfpb",
      }),
    }),
    deps,
  );
  const created = (await createdResponse.json()) as {
    handoff_url: string;
    expires_at: string;
    link_id: string;
    session_id: string;
    agent_token: string;
  };
  assert.equal(createdResponse.status, 200);
  assert.equal(created.handoff_url.includes(CLIENT), false);
  assert.equal(provider.creates, 0);
  const linkToken = created.handoff_url.split("/").pop() ?? "";

  const signed = await handleBrowserHandoffRequest(
    anonRequest({ action: "sign", token: linkToken, accepted: true, signerName: "Jane Client" }),
    deps,
  );
  const signedBody = (await signed.json()) as { liveUrl?: string; cdpUrl?: string };
  assert.equal(signedBody.liveUrl, "https://live.example/1");
  assert.equal(signedBody.cdpUrl, undefined);
  assert.equal(provider.creates, 1);

  const signedAgain = await handleBrowserHandoffRequest(
    anonRequest({ action: "sign", token: linkToken, accepted: true, signerName: "Jane Client" }),
    deps,
  );
  const signedAgainBody = (await signedAgain.json()) as { resumed?: boolean };
  assert.equal(signedAgainBody.resumed, true);
  assert.equal(provider.creates, 1);

  setNow(new Date("2026-12-07T15:46:00.000Z"));
  const expired = await handleBrowserHandoffRequest(
    anonRequest({ action: "inspect", token: linkToken }),
    deps,
  );
  const expiredBody = (await expired.json()) as { code?: string };
  assert.equal(expired.status, 410);
  assert.equal(expiredBody.code, "expired");
  assert.equal(created.expires_at < "2026-12-07T15:46:00.000Z", true);
  assert.equal(created.link_id.length > 0, true);
  assert.equal(created.session_id.length > 0, true);
  assert.equal(created.agent_token.length > 20, true);
});

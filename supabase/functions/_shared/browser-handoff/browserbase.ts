import type {
  BrowserProvider,
  CreateBrowserInput,
  CreatedBrowser,
  FetchLike,
  UploadedBrowserFile,
} from "./provider.ts";
import { notConfiguredMessage } from "./provider.ts";
import { HandoffError } from "./types.ts";

const API = "https://api.browserbase.com/v1";

/**
 * Optional swap-in for Browserbase. Selected with BROWSER_PROVIDER=browserbase.
 * Same three operations as Browser Use: create (CDP + live view), stop, upload.
 */
export class BrowserbaseProvider implements BrowserProvider {
  readonly id = "browserbase" as const;
  private readonly apiKey: string;
  private readonly projectId: string;
  private readonly fetchImpl: FetchLike;

  constructor(apiKey: string, projectId: string, fetchImpl: FetchLike) {
    this.apiKey = apiKey;
    this.projectId = projectId;
    this.fetchImpl = fetchImpl;
  }

  configured(): boolean {
    return this.apiKey.trim().length > 0 && this.projectId.trim().length > 0;
  }

  private requireConfig(): { key: string; projectId: string } {
    const key = this.apiKey.trim();
    const projectId = this.projectId.trim();
    if (!key || !projectId) {
      throw new HandoffError(503, "not_configured", notConfiguredMessage(this.id));
    }
    return { key, projectId };
  }

  async createSession(input: CreateBrowserInput): Promise<CreatedBrowser> {
    const { key, projectId } = this.requireConfig();
    const response = await this.fetchImpl(`${API}/sessions`, {
      method: "POST",
      headers: { "X-BB-API-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId,
        timeout: input.timeoutMinutes * 60,
        keepAlive: true,
        browserSettings: {
          viewport: { width: input.screen.width, height: input.screen.height },
        },
        userMetadata: input.metadata,
      }),
    });
    const created = await readJson(response);
    if (!response.ok) {
      throw new HandoffError(502, "browser_failed", "The cloud browser could not be started.");
    }
    const id = stringField(created, "id");
    const cdpUrl = stringField(created, "connectUrl");
    if (!id || !cdpUrl) {
      throw new HandoffError(
        502,
        "browser_incomplete",
        "The cloud browser did not return a live view.",
      );
    }
    const debug = await this.fetchImpl(`${API}/sessions/${encodeURIComponent(id)}/debug`, {
      headers: { "X-BB-API-Key": key },
    });
    const debugBody = await readJson(debug);
    const liveUrl =
      stringField(debugBody, "debuggerFullscreenUrl") || stringField(debugBody, "debuggerUrl");
    if (!debug.ok || !liveUrl) {
      throw new HandoffError(
        502,
        "browser_incomplete",
        "The cloud browser did not return a live view.",
      );
    }
    const expiresAt = stringField(created, "expiresAt");
    const timeoutAt =
      expiresAt || new Date(Date.now() + input.timeoutMinutes * 60_000).toISOString();
    return { providerSessionId: id, liveUrl, cdpUrl, timeoutAt };
  }

  async stopSession(providerSessionId: string): Promise<void> {
    const { key } = this.requireConfig();
    const response = await this.fetchImpl(
      `${API}/sessions/${encodeURIComponent(providerSessionId)}`,
      {
        method: "POST",
        headers: { "X-BB-API-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REQUEST_RELEASE" }),
      },
    );
    if (response.status === 404 || response.ok) return;
    throw new HandoffError(502, "browser_stop_failed", "The cloud browser could not be stopped.");
  }

  async uploadFile(input: {
    providerSessionId: string;
    fileName: string;
    contentType: string;
    bytes: Uint8Array;
  }): Promise<UploadedBrowserFile> {
    const { key } = this.requireConfig();
    const form = new FormData();
    form.append("file", new Blob([input.bytes], { type: input.contentType }), input.fileName);
    const response = await this.fetchImpl(
      `${API}/sessions/${encodeURIComponent(input.providerSessionId)}/uploads`,
      { method: "POST", headers: { "X-BB-API-Key": key }, body: form },
    );
    if (!response.ok) {
      throw new HandoffError(502, "upload_failed", "The file could not be staged in the browser.");
    }
    return { remoteName: input.fileName };
  }
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

function stringField(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === "string" ? value : "";
}

import type {
  BrowserProvider,
  CreateBrowserInput,
  CreatedBrowser,
  FetchLike,
  UploadedBrowserFile,
} from "./provider.ts";
import { notConfiguredMessage } from "./provider.ts";
import { HandoffError } from "./types.ts";

const V4 = "https://api.browser-use.com/api/v4";
const V2 = "https://api.browser-use.com/api/v2";

/**
 * Browser Use Cloud API v4 standalone browsers.
 * File staging uses the browser-session presigned upload. The returned
 * remoteName is the name the session's file input should select.
 * Recording stays off so a password typed in the live view is not saved as video.
 */
export class BrowserUseProvider implements BrowserProvider {
  readonly id = "browser_use" as const;
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;

  constructor(apiKey: string, fetchImpl: FetchLike) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  configured(): boolean {
    return this.apiKey.trim().length > 0;
  }

  private requireKey(): string {
    const key = this.apiKey.trim();
    if (!key) throw new HandoffError(503, "not_configured", notConfiguredMessage(this.id));
    return key;
  }

  async createSession(input: CreateBrowserInput): Promise<CreatedBrowser> {
    const key = this.requireKey();
    const response = await this.fetchImpl(`${V4}/browsers`, {
      method: "POST",
      headers: {
        "X-Browser-Use-API-Key": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeout: input.timeoutMinutes,
        proxyCountryCode: "us",
        browserScreenWidth: input.screen.width,
        browserScreenHeight: input.screen.height,
        allowResizing: true,
        enableRecording: false,
        solveCaptchas: true,
        metadata: input.metadata,
      }),
    });
    const body = await readJson(response);
    if (response.status === 402) {
      throw new HandoffError(
        402,
        "no_credits",
        "Browser Use has no credits. Add credits in the Browser Use dashboard.",
      );
    }
    if (response.status === 429) {
      throw new HandoffError(
        429,
        "too_many_browsers",
        "Too many browsers are already open. Stop one, then try again.",
      );
    }
    if (!response.ok) {
      throw new HandoffError(502, "browser_failed", "The cloud browser could not be started.");
    }
    const id = stringField(body, "id");
    const liveUrl = stringField(body, "liveUrl");
    const cdpUrl = stringField(body, "cdpUrl");
    const timeoutAt = stringField(body, "timeoutAt");
    if (!id || !liveUrl || !cdpUrl || !timeoutAt) {
      throw new HandoffError(
        502,
        "browser_incomplete",
        "The cloud browser did not return a live view.",
      );
    }
    return { providerSessionId: id, liveUrl, cdpUrl, timeoutAt };
  }

  async stopSession(providerSessionId: string): Promise<void> {
    const key = this.requireKey();
    const response = await this.fetchImpl(
      `${V4}/browsers/${encodeURIComponent(providerSessionId)}`,
      {
        method: "PATCH",
        headers: {
          "X-Browser-Use-API-Key": key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "stop" }),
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
    const key = this.requireKey();
    const presign = await this.fetchImpl(
      `${V2}/files/browsers/${encodeURIComponent(input.providerSessionId)}/presigned-url`,
      {
        method: "POST",
        headers: {
          "X-Browser-Use-API-Key": key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fileName: input.fileName,
          contentType: input.contentType,
          sizeBytes: input.bytes.byteLength,
        }),
      },
    );
    const presignBody = await readJson(presign);
    if (!presign.ok) {
      throw new HandoffError(502, "upload_failed", "The file could not be staged in the browser.");
    }
    const url = stringField(presignBody, "url");
    const method = stringField(presignBody, "method") || "POST";
    const fields = objectField(presignBody, "fields");
    const remoteName = stringField(presignBody, "fileName") || input.fileName;
    if (!url) {
      throw new HandoffError(502, "upload_failed", "The file could not be staged in the browser.");
    }
    const form = new FormData();
    for (const [field, value] of Object.entries(fields)) form.append(field, value);
    form.append("file", new Blob([input.bytes], { type: input.contentType }), remoteName);
    const uploaded = await this.fetchImpl(url, { method, body: form });
    if (!uploaded.ok) {
      throw new HandoffError(502, "upload_failed", "The file could not be staged in the browser.");
    }
    return { remoteName };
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

function objectField(body: Record<string, unknown>, key: string): Record<string, string> {
  const value = body[key];
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [field, inner] of Object.entries(value)) {
    if (typeof inner === "string") out[field] = inner;
  }
  return out;
}

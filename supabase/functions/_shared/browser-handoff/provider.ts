import { BrowserbaseProvider } from "./browserbase.ts";
import { BrowserUseProvider } from "./browser-use.ts";
import { HandoffError } from "./types.ts";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type CreateBrowserInput = {
  timeoutMinutes: number;
  screen: { width: number; height: number };
  metadata: Record<string, string>;
};

export type CreatedBrowser = {
  providerSessionId: string;
  liveUrl: string;
  cdpUrl: string;
  timeoutAt: string;
};

export type UploadedBrowserFile = {
  remoteName: string;
};

/**
 * Deno's DOM lib only accepts an ArrayBuffer as a Blob part. A Uint8Array
 * may view a SharedArrayBuffer, so copy into a fresh ArrayBuffer first.
 */
export function bytesToBlob(bytes: Uint8Array, contentType: string): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: contentType });
}

/**
 * Cloud browser backends. Browser Use is the default. Browserbase implements
 * the same three operations so a later swap is a provider id, not a rewrite.
 */
export interface BrowserProvider {
  readonly id: "browser_use" | "browserbase";
  configured(): boolean;
  createSession(input: CreateBrowserInput): Promise<CreatedBrowser>;
  stopSession(providerSessionId: string): Promise<void>;
  uploadFile(input: {
    providerSessionId: string;
    fileName: string;
    contentType: string;
    bytes: Uint8Array;
  }): Promise<UploadedBrowserFile>;
}

export type BrowserProviderEnv = {
  BROWSER_USE_API_KEY?: string;
  BROWSER_PROVIDER?: string;
  BROWSERBASE_API_KEY?: string;
  BROWSERBASE_PROJECT_ID?: string;
};

export function notConfiguredMessage(id: BrowserProvider["id"]): string {
  if (id === "browserbase") {
    return "Browserbase is not configured. Set BROWSERBASE_API_KEY and BROWSERBASE_PROJECT_ID.";
  }
  return "Browser Use is not configured. Set BROWSER_USE_API_KEY.";
}

export function createBrowserProvider(
  env: BrowserProviderEnv,
  fetchImpl: FetchLike = fetch,
): BrowserProvider {
  const choice = (env.BROWSER_PROVIDER ?? "browser_use").trim().toLowerCase();
  if (choice === "" || choice === "browser_use" || choice === "browser-use") {
    return new BrowserUseProvider(env.BROWSER_USE_API_KEY ?? "", fetchImpl);
  }
  if (choice === "browserbase") {
    return new BrowserbaseProvider(
      env.BROWSERBASE_API_KEY ?? "",
      env.BROWSERBASE_PROJECT_ID ?? "",
      fetchImpl,
    );
  }
  throw new HandoffError(500, "bad_provider", "Unknown browser provider.");
}

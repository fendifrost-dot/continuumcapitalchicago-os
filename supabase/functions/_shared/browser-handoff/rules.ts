import {
  HandoffError,
  MAX_UPLOAD_BYTES,
  PORTALS,
  type PortalId,
  type SessionMode,
} from "./types.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NAME_RE = /^[\p{L}][\p{L} .'\u2019-]{0,78}[\p{L}.]$/u;

export const UPLOAD_MIME_TYPES = [
  "image/jpg",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
  "text/markdown",
] as const;

const ALLOWED_HOSTS = ["consumerfinance.gov", "illinoisattorneygeneral.gov"] as const;

export function assertUuid(value: string, label: string): string {
  const trimmed = value.trim();
  if (!UUID_RE.test(trimmed)) {
    throw new HandoffError(400, "invalid_id", `${label} is not valid.`);
  }
  return trimmed;
}

export function assertSignerName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (/\d/.test(trimmed) || /\b\d{3}-\d{2}-\d{4}\b/.test(trimmed)) {
    throw new HandoffError(400, "invalid_name", "Type your name. Do not include numbers.");
  }
  if (trimmed.length < 2 || trimmed.length > 80 || !NAME_RE.test(trimmed)) {
    throw new HandoffError(400, "invalid_name", "Type your name to sign.");
  }
  return trimmed;
}

export function assertAccepted(accepted: unknown): void {
  if (accepted !== true) {
    throw new HandoffError(400, "consent_required", "Check the box to authorize this.");
  }
}

export function timeoutMinutes(remainingMs: number): number {
  return Math.min(240, Math.max(1, Math.ceil(remainingMs / 60_000)));
}

export function screenFor(mode: SessionMode): { width: number; height: number } {
  if (mode === "client") return { width: 412, height: 820 };
  return { width: 1280, height: 900 };
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "document";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  const trimmed = cleaned.slice(0, 80);
  if (!trimmed || trimmed === "." || trimmed === "..") return "document.pdf";
  return trimmed;
}

export function assertUploadable(contentType: string, sizeBytes: number): string {
  const mime = contentType.trim().toLowerCase();
  if (!UPLOAD_MIME_TYPES.includes(mime as (typeof UPLOAD_MIME_TYPES)[number])) {
    throw new HandoffError(
      400,
      "unsupported_file",
      "That file type cannot be attached. Use a PDF or an image.",
    );
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_UPLOAD_BYTES) {
    throw new HandoffError(400, "file_too_large", "Each attached file must be 10 MB or smaller.");
  }
  return mime;
}

export function assertPortalUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new HandoffError(400, "bad_portal", "The portal address is not valid.");
  }
  if (parsed.protocol !== "https:") {
    throw new HandoffError(400, "bad_portal", "The portal address is not valid.");
  }
  const host = parsed.hostname.toLowerCase();
  const allowed = ALLOWED_HOSTS.some((entry) => host === entry || host.endsWith(`.${entry}`));
  if (!allowed) throw new HandoffError(400, "bad_portal", "That portal is not available.");
}

export function portalUrl(portal: PortalId): string {
  const url = PORTALS[portal].url;
  assertPortalUrl(url);
  return url;
}

export function clientNetwork(headers: Headers): { ip: string; userAgent: string } {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const candidate =
    forwarded || headers.get("cf-connecting-ip")?.trim() || headers.get("x-real-ip")?.trim() || "";
  const ip = /^[0-9a-f:.]+$/i.test(candidate) ? candidate.slice(0, 64) : "unknown";
  const userAgent = (headers.get("user-agent") ?? "unknown").slice(0, 300);
  return { ip, userAgent };
}

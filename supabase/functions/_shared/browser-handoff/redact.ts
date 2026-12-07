const SECRET_KEY =
  /password|passwd|secret|ssn|social|tax.?id|ein|credential|cdp|token|cookie|authorization|live.?url|api[_-]?key|set-cookie/i;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LONG_DIGITS = /\b\d{9,}\b/g;
const WS_URL = /wss?:\/\/\S+/gi;

export function redactString(value: string): string {
  return value
    .replace(SSN, "[redacted]")
    .replace(EMAIL, "[redacted]")
    .replace(LONG_DIGITS, "[redacted]")
    .replace(WS_URL, "[redacted]");
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[redacted]";
  if (typeof value === "string") return redactString(value).slice(0, 200);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean" || value == null) return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value).slice(0, 20)) {
      if (SECRET_KEY.test(key)) {
        out[key] = "[redacted]";
        continue;
      }
      out[key] = redact(inner, depth + 1);
    }
    return out;
  }
  return null;
}

export function redactDetail(value: unknown): Record<string, unknown> {
  const redacted = redact(value);
  if (!redacted || typeof redacted !== "object" || Array.isArray(redacted)) return {};
  return redacted as Record<string, unknown>;
}

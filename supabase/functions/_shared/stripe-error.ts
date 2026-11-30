const SECRET = /\b(?:sk|rk|pk)_(?:test|live)_[A-Za-z0-9]+|\bwhsec_[A-Za-z0-9]+/g;

export interface StripeErrorLog {
  type: string;
  code: string;
  message: string;
  requestId: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function redact(value: string): string {
  return value.replace(SECRET, "[redacted]").slice(0, 300);
}

/** Type, code, message, and request id only. Undefined fields stay empty, not the word "undefined". */
export function describeStripeError(error: unknown): StripeErrorLog {
  const record = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
  const headers =
    record.headers && typeof record.headers === "object"
      ? (record.headers as Record<string, unknown>)
      : {};
  return {
    type: redact(text(record.type)),
    code: redact(text(record.code)),
    message: redact(text(record.message)),
    requestId: redact(text(record.requestId) || text(headers["request-id"])),
  };
}

export function logStripeError(label: string, error: unknown): StripeErrorLog {
  const details = describeStripeError(error);
  console.error(label, {
    type: details.type || "unknown",
    code: details.code || "unknown",
    message: details.message || "unknown",
    requestId: details.requestId || "unknown",
  });
  return details;
}

/** A short code safe to return to the caller. Never the message or the request id. */
export function publicStripeCode(details: StripeErrorLog): string {
  return details.code || details.type || "stripe_error";
}

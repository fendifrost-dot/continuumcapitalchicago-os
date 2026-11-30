import { QuoteError, assertStagingPath, assertUsAddress } from "./credit-mail-policy.ts";

export const STAFF_MAIL_DUPLICATE_MS = 7 * 24 * 60 * 60 * 1000;

export type LobSendMode = "test" | "live" | "absent";

export interface StaffMailRecipient {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  zip: string;
}

export interface StaffMailPlan {
  clientId: string;
  recipient: StaffMailRecipient;
  source: { kind: "path"; path: string } | { kind: "document"; documentId: string };
  preview: boolean;
  confirmLive: boolean;
  forceDuplicate: boolean;
  postageCents?: number;
  certifiedCents?: number;
  electronicReceiptCents?: number;
}

const CLIENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** test_ and live_ only. Any other value, including a blank key, does not send. */
export function lobSendMode(key: string): LobSendMode {
  const value = key.trim();
  if (value.startsWith("test_")) return "test";
  if (value.startsWith("live_")) return "live";
  return "absent";
}

export function staffMailDuplicateSince(nowMs: number): string {
  return new Date(nowMs - STAFF_MAIL_DUPLICATE_MS).toISOString();
}

export function planStaffMail(body: unknown): StaffMailPlan {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new QuoteError("Invalid request");
  }
  const record = body as Record<string, unknown>;
  const clientId = typeof record.client_id === "string" ? record.client_id.trim() : "";
  if (!CLIENT_ID.test(clientId)) throw new QuoteError("client_id is required");

  const path =
    typeof record.packet_storage_path === "string" ? record.packet_storage_path.trim() : "";
  const documentId = typeof record.document_id === "string" ? record.document_id.trim() : "";
  if (path && documentId) {
    throw new QuoteError("Send the packet once, as a staged file or as a stored document.");
  }
  if (!path && !documentId) throw new QuoteError("Send packet_storage_path or document_id.");
  if (documentId && !CLIENT_ID.test(documentId)) throw new QuoteError("document_id is not valid.");

  const state = String(record.recipient_state ?? "")
    .trim()
    .toUpperCase();
  const address = {
    name: String(record.recipient_name ?? ""),
    line1: String(record.recipient_line1 ?? ""),
    city: String(record.recipient_city ?? ""),
    state,
    zip: String(record.recipient_zip ?? ""),
  };
  assertUsAddress(address);
  const line2 =
    typeof record.recipient_line2 === "string" && record.recipient_line2.trim()
      ? record.recipient_line2.trim()
      : undefined;

  return {
    clientId,
    recipient: {
      name: address.name.trim(),
      line1: address.line1.trim(),
      line2,
      city: address.city.trim(),
      state,
      zip: address.zip.trim(),
    },
    source: path
      ? { kind: "path", path: assertStagingPath(clientId, path) }
      : { kind: "document", documentId },
    preview: record.preview === true,
    confirmLive: record.confirm_live === true,
    forceDuplicate: record.force_duplicate === true,
    postageCents: optionalCents(record.postage_cents),
    certifiedCents: optionalCents(record.certified_cents),
    electronicReceiptCents: optionalCents(record.electronic_receipt_cents),
  };
}

/**
 * Test keys send a test letter without confirm_live. A live key sends only
 * when confirm_live is true, and a repeat live letter in the last 7 days
 * needs force_duplicate. Neither decision calls Lob by itself.
 */
export function decideStaffMail(input: {
  mode: LobSendMode;
  confirmLive: boolean;
  forceDuplicate: boolean;
  duplicate: boolean;
}): { ok: true; isTest: boolean } | { ok: false; error: string; status: number } {
  if (input.mode === "absent") {
    return {
      ok: false,
      error: "The mail provider key is not configured. Nothing was sent.",
      status: 503,
    };
  }
  if (input.mode === "test") return { ok: true, isTest: true };
  if (!input.confirmLive) {
    return {
      ok: false,
      error: "Live mail needs confirm_live: true. Nothing was sent.",
      status: 409,
    };
  }
  if (input.duplicate && !input.forceDuplicate) {
    return {
      ok: false,
      error:
        "A live letter with this packet was sent to this recipient in the last 7 days. Nothing was sent.",
      status: 409,
    };
  }
  return { ok: true, isTest: false };
}

function optionalCents(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(value);
  if (!Number.isInteger(number)) throw new QuoteError("Postage amounts must be whole cents.");
  return number;
}

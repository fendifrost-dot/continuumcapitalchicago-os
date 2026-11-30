import {
  PACKET_MAX_BYTES,
  QuoteError,
  assertStagingPath,
  assertUsAddress,
} from "./credit-mail-policy.ts";

const CLIENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AttachPacketPublish {
  recipient_name: string;
  recipient_line1: string;
  recipient_line2?: string;
  recipient_city: string;
  recipient_state: string;
  recipient_zip: string;
  postage_cents?: number;
  certified_cents?: number;
  electronic_receipt_cents?: number;
}

export interface AttachPacketPlan {
  clientId: string;
  filename: string;
  filenameProvided: boolean;
  source: { kind: "base64"; data: string } | { kind: "document"; documentId: string };
  publish: AttachPacketPublish | null;
}

/**
 * Staff attach request. A PDF is staged in the private packet bucket.
 * Recipient fields, when present, also publish the existing awaiting-payment
 * quote. This plan never selects a test send, a card charge, or Lob.
 */
export function planAttachPacket(body: unknown): AttachPacketPlan {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new QuoteError("Invalid request");
  }
  const record = body as Record<string, unknown>;
  const clientId = typeof record.client_id === "string" ? record.client_id.trim() : "";
  if (!CLIENT_ID.test(clientId)) throw new QuoteError("client_id is required");

  const base64 = typeof record.pdf_base64 === "string" ? record.pdf_base64.trim() : "";
  const documentId = typeof record.document_id === "string" ? record.document_id.trim() : "";
  if (base64 && documentId) {
    throw new QuoteError("Send the packet PDF once, as a file or as a stored document.");
  }
  if (!base64 && !documentId) throw new QuoteError("Send pdf_base64 or document_id.");
  if (documentId && !CLIENT_ID.test(documentId)) throw new QuoteError("document_id is not valid.");

  const filenameProvided = typeof record.filename === "string" && record.filename.trim().length > 0;
  const filename = filenameProvided ? String(record.filename).trim() : "packet.pdf";

  return {
    clientId,
    filename,
    filenameProvided,
    source: base64
      ? { kind: "base64", data: String(record.pdf_base64) }
      : { kind: "document", documentId },
    publish: publishFields(record),
  };
}

export function packetObjectName(filename: string): string {
  const cleaned = filename
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-80);
  const stem = cleaned.replace(/\.(pdf|png|jpe?g)$/i, "").replace(/^\.+/, "");
  return `${stem || "packet"}.pdf`;
}

export function packetStagingPath(clientId: string, filename: string, id: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new QuoteError("The uploaded file path is invalid.");
  return assertStagingPath(clientId, `${clientId}/staging/${id}-${packetObjectName(filename)}`);
}

export function assertDocumentObjectPath(path: string): string {
  const trimmed = path.trim();
  if (
    !trimmed ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/") ||
    trimmed.includes("//")
  ) {
    throw new QuoteError("The stored document path is invalid.");
  }
  return trimmed;
}

export function decodePacketBase64(value: string): Uint8Array {
  const cleaned = value.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  if (cleaned.length < 8 || cleaned.length > Math.ceil(PACKET_MAX_BYTES * 1.4)) {
    throw new QuoteError("The packet PDF is empty or larger than 20 MB.");
  }
  let binary: string;
  try {
    binary = atob(cleaned);
  } catch {
    throw new QuoteError("The packet PDF is not valid.");
  }
  if (binary.length > PACKET_MAX_BYTES) {
    throw new QuoteError("The packet PDF is larger than 20 MB.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  assertPdfBytes(bytes);
  return bytes;
}

export function assertPdfBytes(bytes: Uint8Array): void {
  if (bytes.byteLength < 8 || bytes.byteLength > PACKET_MAX_BYTES) {
    throw new QuoteError("The packet PDF is empty or larger than 20 MB.");
  }
  if (bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46) {
    throw new QuoteError("The packet must be a PDF.");
  }
}

function publishFields(record: Record<string, unknown>): AttachPacketPublish | null {
  const keys = [
    "recipient_name",
    "recipient_line1",
    "recipient_city",
    "recipient_state",
    "recipient_zip",
  ];
  const requested = keys.some((key) => {
    const value = record[key];
    return value !== undefined && value !== null && String(value).trim() !== "";
  });
  if (!requested) return null;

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
    recipient_name: address.name.trim(),
    recipient_line1: address.line1.trim(),
    recipient_line2: line2,
    recipient_city: address.city.trim(),
    recipient_state: state,
    recipient_zip: address.zip.trim(),
    postage_cents: optionalCents(record.postage_cents),
    certified_cents: optionalCents(record.certified_cents),
    electronic_receipt_cents: optionalCents(record.electronic_receipt_cents),
  };
}

function optionalCents(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(value);
  if (!Number.isInteger(number)) throw new QuoteError("Postage amounts must be whole cents.");
  return number;
}

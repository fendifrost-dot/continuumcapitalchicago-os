import {
  assertDocumentObjectPath,
  assertPdfBytes,
  decodePacketBase64,
  packetStagingPath,
  planAttachPacket,
} from "../_shared/attach-packet.ts";
import { createServiceClient, requireInternal } from "../_shared/client.ts";
import { jsonResponse, handleCors } from "../_shared/cors.ts";
import { auditActor, authorizeMailBearer } from "../_shared/mail-agent-auth.ts";
import { readLetterPacket } from "../_shared/credit-mail-packet.ts";
import {
  PACKET_BUCKET,
  PACKET_MAX_BYTES,
  QuoteError,
  finalPacketPath,
} from "../_shared/credit-mail-policy.ts";
import { publishPreparedMailing } from "../_shared/publish-mailing.ts";

/**
 * Staff JWT, or a hashed agent bearer (CREDIT_MAIL_AGENT_SHA256).
 * Staff may publish the unpaid quote. An agent may only stage the PDF;
 * sandbox send stays on credit-test-mailing. Neither path charges a card
 * or calls Lob.
 */
Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const caller = await authorizeMailBearer(
    req.headers.get("Authorization"),
    Deno.env.get("CREDIT_MAIL_AGENT_SHA256"),
    async () => {
      const auth = await requireInternal(req);
      if ("error" in auth) return auth;
      return { userId: auth.user.id };
    },
  );
  if ("error" in caller) return jsonResponse({ error: caller.error }, caller.status);

  const body = await req.json().catch(() => null);
  const admin = createServiceClient();

  try {
    const plan = planAttachPacket(body);
    if (caller.kind === "agent" && plan.publish) {
      return jsonResponse(
        {
          error:
            "An agent can stage a packet, then call credit-test-mailing. It cannot publish a live quote.",
        },
        403,
      );
    }
    const loaded =
      plan.source.kind === "base64"
        ? { bytes: decodePacketBase64(plan.source.data), filename: plan.filename }
        : await loadStoredPdf(admin, plan.clientId, plan.source.documentId);
    const filename = plan.filenameProvided ? plan.filename : loaded.filename;
    assertPdfBytes(loaded.bytes);
    const { pageCount } = await readLetterPacket(loaded.bytes);
    const stagingPath = packetStagingPath(plan.clientId, filename, crypto.randomUUID());
    const { error: uploadError } = await admin.storage
      .from(PACKET_BUCKET)
      .upload(stagingPath, loaded.bytes, { contentType: "application/pdf", upsert: false });
    if (uploadError) return jsonResponse({ error: "The packet could not be stored." }, 500);

    if (!plan.publish) {
      if (caller.kind === "agent") {
        const audit = auditActor(caller);
        await admin.from("credit_mail_audit").insert({
          client_id: plan.clientId,
          actor_id: audit.actor_id,
          action: "agent_packet_staged",
          is_test: true,
          detail: `${audit.who} staged a packet PDF (${pageCount} pages). Nothing is charged and nothing is printed.`,
        });
      }
      return jsonResponse({
        ok: true,
        packet_storage_path: stagingPath,
        page_count: pageCount,
        bytes: loaded.bytes.byteLength,
      });
    }

    let result: Awaited<ReturnType<typeof publishPreparedMailing>>;
    try {
      result = await publishPreparedMailing({
        admin,
        actorId: caller.kind === "staff" ? caller.userId : null,
        body: {
          client_id: plan.clientId,
          recipient_name: plan.publish.recipient_name,
          recipient_line1: plan.publish.recipient_line1,
          recipient_line2: plan.publish.recipient_line2,
          recipient_city: plan.publish.recipient_city,
          recipient_state: plan.publish.recipient_state,
          recipient_zip: plan.publish.recipient_zip,
          postage_cents: plan.publish.postage_cents,
          certified_cents: plan.publish.certified_cents,
          electronic_receipt_cents: plan.publish.electronic_receipt_cents,
          packet_storage_path: stagingPath,
        },
        isTest: false,
      });
    } catch (error) {
      await admin.storage.from(PACKET_BUCKET).remove([stagingPath]);
      throw error;
    }
    if (!result.ok) return jsonResponse({ error: result.error }, result.status);
    return jsonResponse({
      ok: true,
      packet_storage_path: finalPacketPath(plan.clientId, result.mailing.id),
      page_count: result.mailing.page_count,
      bytes: loaded.bytes.byteLength,
      mailing_id: result.mailing.id,
      postage_cents: result.mailing.postage_cents,
      certified_cents: result.mailing.certified_cents,
      electronic_receipt_cents: result.mailing.electronic_receipt_cents,
      handling_fee_cents: result.mailing.handling_fee_cents,
      total_cents: result.mailing.total_cents,
    });
  } catch (error) {
    if (error instanceof QuoteError) return jsonResponse({ error: error.message }, 400);
    return jsonResponse({ error: "Could not attach the packet" }, 500);
  }
});

async function loadStoredPdf(
  admin: ReturnType<typeof createServiceClient>,
  clientId: string,
  documentId: string,
): Promise<{ bytes: Uint8Array; filename: string }> {
  const { data, error } = await admin
    .from("documents")
    .select("id, client_id, file_name, file_path, mime_type")
    .eq("id", documentId)
    .maybeSingle();
  if (error || !data || data.client_id !== clientId) {
    throw new QuoteError("That document is not on this client.");
  }
  const filename = data.file_name?.trim() || "packet.pdf";
  const mime = (data.mime_type ?? "").toLowerCase();
  if (mime !== "application/pdf" && !filename.toLowerCase().endsWith(".pdf")) {
    throw new QuoteError("The stored document must be a PDF.");
  }
  const path = assertDocumentObjectPath(data.file_path);
  const downloaded = await admin.storage.from("documents").download(path);
  if (downloaded.error || !downloaded.data)
    throw new QuoteError("The stored PDF could not be read.");
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
  if (bytes.byteLength > PACKET_MAX_BYTES) {
    throw new QuoteError("The packet PDF is empty or larger than 20 MB.");
  }
  assertPdfBytes(bytes);
  return { bytes, filename };
}

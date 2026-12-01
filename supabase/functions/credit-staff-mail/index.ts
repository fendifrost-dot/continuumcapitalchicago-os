import { assertAddressWindowClear } from "../_shared/address-window.ts";
import { assertDocumentObjectPath, assertPdfBytes } from "../_shared/attach-packet.ts";
import { createServiceClient, requireInternal } from "../_shared/client.ts";
import { jsonResponse, handleCors } from "../_shared/cors.ts";
import { readLetterPacket } from "../_shared/credit-mail-packet.ts";
import {
  PACKET_BUCKET,
  PACKET_MAX_BYTES,
  PACKET_SIGNED_URL_SECONDS,
  QuoteError,
  addDays,
  finalPacketPath,
  letterSentence,
  quoteMailing,
  requireClientReturnAddress,
} from "../_shared/credit-mail-policy.ts";
import { submitCertifiedLetter } from "../_shared/lob.ts";
import { auditActor, authorizeMailBearer } from "../_shared/mail-agent-auth.ts";
import {
  decideStaffMail,
  lobSendMode,
  planStaffMail,
  staffMailDuplicateSince,
  type StaffMailPlan,
} from "../_shared/staff-mail.ts";

const memLog = (step: string) => console.log("credit-staff-mail mem", step, Math.round(Deno.memoryUsage().heapUsed / 1048576), "MB");

/**
 * Staff or agent. Mails a certified letter on Continuum's Lob account.
 * No Stripe charge and no client confirmation. A live_ key sends only when
 * confirm_live is true. A test_ key is always a test letter.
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
  const audit = auditActor(caller);

  const body = await req.json().catch(() => null);
  const admin = createServiceClient();

  try {
    const plan = planStaffMail(body);
    memLog("plan");
    const mode = lobSendMode(Deno.env.get("LOB_API_KEY") ?? "");
    const bytes = await loadPacket(admin, plan);
    memLog("loaded");
    assertPdfBytes(bytes);
    memLog("pdfbytes");
    const { pageCount } = await readLetterPacket(bytes);
    memLog("pagecount");
    assertAddressWindowClear(bytes);
    memLog("addrwindow");
    const packetSha256 = await sha256Bytes(bytes);
    memLog("sha");
    const duplicate = mode === "live" ? await liveDuplicate(admin, plan, packetSha256) : false;
    memLog("dup");

    if (plan.preview) {
      return jsonResponse({
        ok: true,
        preview: true,
        mode,
        is_test: mode === "test",
        page_count: pageCount,
        duplicate,
        payer: "lob_account",
        recipient_name: plan.recipient.name,
        recipient_line1: plan.recipient.line1,
        recipient_city: plan.recipient.city,
        recipient_state: plan.recipient.state,
        recipient_zip: plan.recipient.zip,
      });
    }

    const decision = decideStaffMail({
      mode,
      confirmLive: plan.confirmLive,
      forceDuplicate: plan.forceDuplicate,
      duplicate,
    });
    if (!decision.ok) return jsonResponse({ error: decision.error }, decision.status);

    const { data: client, error: clientError } = await admin
      .from("clients")
      .select("id, name, mailing_line1, mailing_line2, mailing_city, mailing_state, mailing_zip")
      .eq("id", plan.clientId)
      .maybeSingle();
    if (clientError || !client) return jsonResponse({ error: "Client not found" }, 404);
    const returnAddress = requireClientReturnAddress(client);
    const quote = quoteMailing({
      pages: pageCount,
      postageCents: plan.postageCents,
      certifiedCents: plan.certifiedCents,
      electronicReceiptCents: plan.electronicReceiptCents,
    });

    const { data: mailing, error: insertError } = await admin
      .from("credit_mailings")
      .insert({
        client_id: plan.clientId,
        recipient_name: plan.recipient.name,
        recipient_line1: plan.recipient.line1,
        recipient_line2: plan.recipient.line2 ?? null,
        recipient_city: plan.recipient.city,
        recipient_state: plan.recipient.state,
        recipient_zip: plan.recipient.zip,
        return_name: returnAddress.name,
        return_line1: returnAddress.line1,
        return_line2: returnAddress.line2,
        return_city: returnAddress.city,
        return_state: returnAddress.state,
        return_zip: returnAddress.zip,
        page_count: quote.pageCount,
        postage_cents: quote.postageCents,
        certified_cents: quote.certifiedCents,
        electronic_receipt_cents: quote.electronicReceiptCents,
        handling_fee_cents: quote.handlingFeeCents,
        total_cents: quote.totalCents,
        status: "awaiting_payment",
        customer_sentence: "",
        is_test: decision.isTest,
        payer: "lob_account",
        packet_sha256: packetSha256,
        packet_storage_path: null,
      })
      .select("id")
      .single();
    if (insertError || !mailing)
      return jsonResponse({ error: "Could not record the mailing" }, 500);

    const storedPath = finalPacketPath(plan.clientId, mailing.id);
    const uploaded = await admin.storage.from(PACKET_BUCKET).upload(storedPath, bytes, {
      contentType: "application/pdf",
      upsert: false,
    });
    if (uploaded.error) {
      await admin.from("credit_mailings").delete().eq("id", mailing.id);
      return jsonResponse({ error: "The packet could not be stored." }, 500);
    }
    await admin
      .from("credit_mailings")
      .update({ packet_storage_path: storedPath })
      .eq("id", mailing.id);
    const fulfillment = await admin.from("credit_mailing_fulfillment").insert({
      mailing_id: mailing.id,
      letter_html: null,
      released_by: audit.actor_id,
    });
    if (fulfillment.error) {
      await admin.storage.from(PACKET_BUCKET).remove([storedPath]);
      await admin.from("credit_mailings").delete().eq("id", mailing.id);
      return jsonResponse({ error: "Could not record the mailing" }, 500);
    }

    const signed = await admin.storage
      .from(PACKET_BUCKET)
      .createSignedUrl(storedPath, PACKET_SIGNED_URL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
      await markUnsent(
        admin,
        mailing.id,
        plan.clientId,
        audit.actor_id,
        decision.isTest,
        audit.who,
      );
      return jsonResponse({ error: "The packet could not be signed for the mail provider." }, 500);
    }

    try {
      const letter = await submitCertifiedLetter({
        mailingId: mailing.id,
        file: signed.data.signedUrl,
        to: {
          name: plan.recipient.name,
          line1: plan.recipient.line1,
          line2: plan.recipient.line2,
          city: plan.recipient.city,
          state: plan.recipient.state,
          zip: plan.recipient.zip,
        },
        from: returnAddress,
      });
      const mailedOn = new Date().toISOString().slice(0, 10);
      const status = letter.trackingNumber ? "in_transit" : "printing";
      const responseDue = letter.expectedDeliveryDate
        ? addDays(letter.expectedDeliveryDate, 30)
        : addDays(mailedOn, 35);
      await admin
        .from("credit_mailings")
        .update({
          status,
          mailed_on: mailedOn,
          tracking_number: letter.trackingNumber,
          response_due_on: status === "in_transit" ? null : responseDue,
          customer_sentence: letterSentence({
            status,
            mailedOn,
            trackingNumber: letter.trackingNumber,
          }),
        })
        .eq("id", mailing.id);
      await admin
        .from("credit_mailing_fulfillment")
        .update({
          lob_letter_id: letter.id,
          lob_proof_url: letter.url,
          lob_submitted_at: new Date().toISOString(),
        })
        .eq("mailing_id", mailing.id);
      await admin.from("credit_mail_audit").insert({
        mailing_id: mailing.id,
        client_id: plan.clientId,
        actor_id: audit.actor_id,
        action: "lob_account_mailed",
        is_test: decision.isTest,
        detail: decision.isTest
          ? `${audit.who} sent a test letter on the Lob test account. The client was not charged.`
          : `${audit.who} mailed a certified letter on the Lob account. The client was not charged.${
              letter.trackingNumber ? ` Tracking ${letter.trackingNumber}.` : ""
            }`,
      });
      return jsonResponse({
        ok: true,
        mailing_id: mailing.id,
        is_test: decision.isTest,
        mode,
        page_count: pageCount,
        payer: "lob_account",
        tracking_number: letter.trackingNumber,
      });
    } catch (error) {
      await markUnsent(
        admin,
        mailing.id,
        plan.clientId,
        audit.actor_id,
        decision.isTest,
        audit.who,
        safeLobMessage(error),
      );
      return jsonResponse({ error: "The mail provider did not accept the letter." }, 502);
    }
  } catch (error) {
    if (error instanceof QuoteError) return jsonResponse({ error: error.message }, 400);
    console.error("credit-staff-mail failed", error instanceof Error ? `${error.name}: ${error.message}\n${error.stack}` : String(error));
    return jsonResponse({ error: "Could not mail the letter" }, 500);
  }
});

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeLobMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (!message || /live_|test_|LOB_API_KEY|Authorization/i.test(message)) {
    return "The mail provider did not accept the letter.";
  }
  return message.slice(0, 200);
}

async function markUnsent(
  admin: ReturnType<typeof createServiceClient>,
  mailingId: string,
  clientId: string,
  actorId: string | null,
  isTest: boolean,
  who: string,
  detail?: string,
) {
  await admin.from("credit_mailings").update({ status: "cancelled" }).eq("id", mailingId);
  await admin.from("credit_mail_audit").insert({
    mailing_id: mailingId,
    client_id: clientId,
    actor_id: actorId,
    action: "lob_account_not_mailed",
    is_test: isTest,
    detail: `${who}. ${detail ?? "The letter was not submitted."} Nothing was charged.`,
  });
}

async function liveDuplicate(
  admin: ReturnType<typeof createServiceClient>,
  plan: StaffMailPlan,
  packetSha256: string,
): Promise<boolean> {
  const { data } = await admin
    .from("credit_mailings")
    .select("id")
    .eq("client_id", plan.clientId)
    .eq("payer", "lob_account")
    .eq("is_test", false)
    .eq("packet_sha256", packetSha256)
    .eq("recipient_name", plan.recipient.name)
    .eq("recipient_line1", plan.recipient.line1)
    .eq("recipient_city", plan.recipient.city)
    .eq("recipient_state", plan.recipient.state)
    .eq("recipient_zip", plan.recipient.zip)
    .in("status", ["printing", "in_transit", "delivered"])
    .gte("created_at", staffMailDuplicateSince(Date.now()))
    .limit(1);
  return Boolean(data?.length);
}

async function loadPacket(
  admin: ReturnType<typeof createServiceClient>,
  plan: StaffMailPlan,
): Promise<Uint8Array> {
  if (plan.source.kind === "path") {
    const downloaded = await admin.storage.from(PACKET_BUCKET).download(plan.source.path);
    if (downloaded.error || !downloaded.data) {
      throw new QuoteError("The staged packet could not be read. Upload it again.");
    }
    const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
    if (bytes.byteLength > PACKET_MAX_BYTES) {
      throw new QuoteError("The packet PDF is empty or larger than 20 MB.");
    }
    return bytes;
  }
  const { data, error } = await admin
    .from("documents")
    .select("id, client_id, file_name, file_path, mime_type")
    .eq("id", plan.source.documentId)
    .maybeSingle();
  if (error || !data || data.client_id !== plan.clientId) {
    throw new QuoteError("That document is not on this client.");
  }
  const filename = data.file_name?.trim() || "";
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
  return bytes;
}

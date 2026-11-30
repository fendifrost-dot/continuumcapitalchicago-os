# Attaching a packet PDF

Staff attach the letter on a client's Credit file tab, under **Ready to mail**. The quote uses the PDF's page count (US Letter, 1 to 6 pages). Nothing is charged and Lob is not called until the client pays, or until a staff sandbox send that still refuses a live Stripe or Lob key.

## In the browser

The **Packet PDF** field is a normal file input (`#credit-packet-pdf`). Choosing a file, or dropping a PDF on that field, reads the page count and updates the quote.

**PDF already on this client** lists PDF rows in `documents` for that client. Picking one copies it into the packet field without the operating-system file dialog. Upload the PDF on the client's Documents tab first when an agent cannot open a file dialog.

## Without the file picker

`credit-attach-packet` and `credit-test-mailing` accept either a staff access token or an agent bearer. Both functions check that credential themselves (`verify_jwt` is off only for those two, because the Supabase gateway would reject a non-JWT bearer). Every other mail function still requires a staff JWT at the gateway. There is no anonymous upload.

```
POST https://mdmetmylcfkehugcpbjg.supabase.co/functions/v1/credit-attach-packet
Authorization: Bearer <staff access token or agent token>
apikey: <project anon key>
Content-Type: application/json
```

Send exactly one of `pdf_base64` or `document_id`.

Stage only (no mailing row). The returned path is valid for one `credit-prepare-mailing` or `credit-test-mailing` call, which consumes it:

```json
{
  "client_id": "674420cc-1c2f-4ae6-822a-aa34f12192d8",
  "filename": "equifax-packet.pdf",
  "pdf_base64": "<base64 or data:application/pdf;base64,...>"
}
```

```json
{
  "ok": true,
  "packet_storage_path": "<client_id>/staging/<id>-equifax-packet.pdf",
  "page_count": 3,
  "bytes": 12000
}
```

Or choose a PDF already stored for that client (`documents.id`, `documents.client_id` must match, file is a PDF in the private `documents` bucket):

```json
{
  "client_id": "674420cc-1c2f-4ae6-822a-aa34f12192d8",
  "document_id": "11111111-1111-4111-8111-111111111111"
}
```

A staff token may include the recipient and publish the same unpaid quote the **Ready to mail** button creates. That does not take a payment and does not call Lob. `is_test` stays false. An agent token cannot publish that quote. Stage the PDF, then call `credit-test-mailing` with the same `packet_storage_path` and the recipient. That call is sandbox-only: it refuses a live Stripe or Lob key, pays with Stripe's test card, and does not call Lob itself.

```json
{
  "client_id": "674420cc-1c2f-4ae6-822a-aa34f12192d8",
  "document_id": "11111111-1111-4111-8111-111111111111",
  "recipient_name": "Equifax Information Services LLC",
  "recipient_line1": "P.O. Box 740256",
  "recipient_city": "Atlanta",
  "recipient_state": "GA",
  "recipient_zip": "30374"
}
```

Optional cents: `postage_cents`, `certified_cents`, `electronic_receipt_cents`. Omitted cents use the published per-page postage, certified $6.95, and electronic return receipt. The handling fee stays $5.

A published response adds `mailing_id` and the quote, and `packet_storage_path` is the stored letter (`<client_id>/<mailing_id>.pdf`).

The PDF must be US Letter, 1 to 6 pages, and 20 MB or smaller. The top 2.75 inches of page 1 stay blank for the window. Errors are `{ "error": "..." }` with status 400, 401, 403, or 500. The message does not include keys or the file.

## Agent credential

Set this in Lovable Cloud → Secrets for project `3636b8e4-5824-4ba6-8e02-4deb03fca014`. Do not put the raw token in git or chat. Until the secret exists, a non-JWT bearer is refused. A staff JWT keeps working.

| Name                       | What it is                                                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CREDIT_MAIL_AGENT_SHA256` | Comma-separated `name:sha256` entries. `name` is lowercase letters, digits, `_`, or `-`. `sha256` is the hex SHA-256 of that agent's bearer token. |

Generate a token on your machine and store only the hash:

```
node -e "const c=require('crypto'); const s=c.randomBytes(32).toString('base64url'); console.log('Token for the agent (keep this out of git):'); console.log(s); console.log('CREDIT_MAIL_AGENT_SHA256 value:'); console.log('mailer:'+c.createHash('sha256').update(s).digest('hex'));"
```

The token must not be a JWT (three dot-separated segments). Send it as `Authorization: Bearer <token>`. The function hashes it and compares that to the stored hashes. The raw token is not logged. Mail audit rows for these calls use `actor_id` null and name the agent in `detail`, for example `Agent mailer staged a packet PDF`.

An agent call that includes recipient fields on `credit-attach-packet` is refused. `credit-prepare-mailing`, `credit-charge-mailing`, and `credit-save-card` do not read this secret. `credit-staff-mail` uses the same bearer.

Redeploy `credit-attach-packet`, `credit-test-mailing`, and `credit-staff-mail` after the secret is set. Publish does not redeploy edge functions.

## Mail now, billed to the Lob account

`credit-staff-mail` sends the certified letter on Continuum's Lob account. There is no Stripe charge and the client does not confirm. Auth is the same staff JWT or hashed agent bearer.

Apply `supabase/migrations/20261130183000_staff_lob_account_mail.sql` in the Lovable SQL editor first. It adds `credit_mailings.payer` (`client` or `lob_account`) and `packet_sha256`.

```
POST https://mdmetmylcfkehugcpbjg.supabase.co/functions/v1/credit-staff-mail
Authorization: Bearer <staff access token or agent token>
apikey: <project anon key>
Content-Type: application/json
```

Preview does not send mail:

```json
{
  "client_id": "674420cc-1c2f-4ae6-822a-aa34f12192d8",
  "packet_storage_path": "<client_id>/staging/<id>-packet.pdf",
  "recipient_name": "Equifax Information Services LLC",
  "recipient_line1": "P.O. Box 740256",
  "recipient_city": "Atlanta",
  "recipient_state": "GA",
  "recipient_zip": "30374",
  "preview": true
}
```

`document_id` may be sent instead of `packet_storage_path`. The preview response includes `mode` (`test`, `live`, or `absent`), `page_count`, and `duplicate`.

A `test_` Lob key sends a test letter (`is_test: true`) without `confirm_live`. A `live_` key sends only when `confirm_live` is `true`. Any other key is refused and Lob is not called. A live letter with the same client, recipient, and packet SHA-256 in the last 7 days is refused unless `force_duplicate` is `true`.

Lob's letter API does not check whether page 1 leaves the address window blank. This function refuses text baselines in the top 2.75 inches. Images and outlined type are not detected. Leave that band blank. `address_placement` stays `top_first_page`, color is off, and the extra service is certified return receipt. The envelope return address is the client's mailing address.

The mailing row is `payer: "lob_account"`. The audit names the staff user or `Agent <name>`.

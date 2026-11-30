# Attaching a packet PDF

Staff attach the letter on a client's Credit file tab, under **Ready to mail**. The quote uses the PDF's page count (US Letter, 1 to 6 pages). Nothing is charged and Lob is not called until the client pays, or until a staff sandbox send that still refuses a live Stripe or Lob key.

## In the browser

The **Packet PDF** field is a normal file input (`#credit-packet-pdf`). Choosing a file, or dropping a PDF on that field, reads the page count and updates the quote.

**PDF already on this client** lists PDF rows in `documents` for that client. Picking one copies it into the packet field without the operating-system file dialog. Upload the PDF on the client's Documents tab first when an agent cannot open a file dialog.

## Without the file picker

`credit-attach-packet` is a staff edge function. It uses the same session as `credit-prepare-mailing`: a signed-in internal user (`super_admin`, `consultant`, `assistant`, or `bookkeeper`). The gateway still verifies the JWT. There is no anonymous upload.

```
POST https://mdmetmylcfkehugcpbjg.supabase.co/functions/v1/credit-attach-packet
Authorization: Bearer <staff access token>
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

Include the recipient to publish the same unpaid quote the **Ready to mail** button creates. This does not take a payment and does not call Lob. `is_test` stays false. A sandbox send is still `credit-test-mailing`, which refuses a live Stripe or Lob key.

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

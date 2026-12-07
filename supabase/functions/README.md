# Supabase Edge Functions

Write functions in `supabase/functions/<name>/index.ts` and commit — Lovable syncs and deploys them.

Shared utilities live in `_shared/`.

## Functions

| Function                 | Trigger                | Purpose                                                                                                                                                                             |
| ------------------------ | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ensure-user-role`       | App invoke on sign-in  | Assigns firm staff vs client portal roles; promotes `@continuumcapitalchicago.com` to super_admin                                                                                   |
| `payment-reminders`      | Daily cron             | In-app reminders at 30/14/7/1 days for loans, calendar, invoices                                                                                                                    |
| `mark-overdue-invoices`  | Daily cron             | Marks past-due sent invoices as overdue                                                                                                                                             |
| `generate-invoice-pdf`   | App invoke             | Builds PDF, uploads to storage                                                                                                                                                      |
| `auth-audit`             | App invoke / auth hook | Logs sign-in to activity trail                                                                                                                                                      |
| `send-invitation`        | App invoke (admin)     | Creates invitation record and returns shareable link                                                                                                                                |
| `credit-prepare-mailing` | App invoke (staff)     | Quotes a certified letter. HTML stays inline; a packet PDF is stored privately                                                                                                      |
| `credit-attach-packet`   | App invoke (staff)     | Stages a packet PDF from base64 or a stored client document. Optional recipient fields publish the same unpaid quote. Does not charge or call Lob. See `docs/CREDIT_MAIL_PACKET.md` |
| `credit-save-card`       | App invoke (client)    | Opens Checkout. Internal staff are refused                                                                                                                                          |
| `credit-charge-mailing`  | App invoke (client)    | Charges the client’s saved card. Internal staff are refused                                                                                                                         |
| `credit-test-mailing`    | App invoke (staff)     | Sandbox only: test Stripe card, then the webhook sends to Lob test mode                                                                                                             |
| `credit-staff-mail`      | App invoke (staff)     | Mails on the Lob account with no Stripe charge. Test key is a test letter. Live key requires `confirm_live`. See `docs/CREDIT_MAIL_PACKET.md`                                       |
| `stripe-credit-webhook`  | Stripe webhook         | On a paid letter, signs the packet PDF or sends inline HTML to Lob                                                                                                                  |
| `lob-tracking-webhook`   | Lob webhook            | Records tracking. Sandbox rows stay flagged                                                                                                                                         |
| `browser-handoff`        | App invoke             | Client consent, master browser, and agent takeover for a Browser Use cloud browser. `verify_jwt` is off; the function checks the link, admin JWT, or scoped agent token. See `docs/BROWSER_HANDOFF.md`. |

Email delivery (Resend) is intentionally not wired — invitations and reminders are in-app only for now.

## Cron schedules

| Function                | Example schedule |
| ----------------------- | ---------------- |
| `payment-reminders`     | `0 8 * * *`      |
| `mark-overdue-invoices` | `0 1 * * *`      |

## Required SQL (SQL Editor)

Run `supabase/sql/role_assignment.sql` so signup triggers and your firm account roles are correct.

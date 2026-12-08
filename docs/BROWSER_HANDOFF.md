# Browser handoff

Continuum can open a real cloud browser so a person signs in to a consumer portal (CFPB, Illinois Attorney General) and then an agent continues in that same browser, including attaching documents from the client file.

The client or Fendi types the password. Continuum does not store it. The cloud browser recording flag stays off, so the sign-in is not saved as video. The audit log stores ids, the agreement version, and redacted action notes.

Two ways in:

1. **Client link.** On the client’s Complaints tab, create a link and text or email it. The page is mobile-first. The client reads the disclaimer, checks the box, types their name, and only then sees the live browser on the portal. They sign in, including any two-factor code, and tap **I’m signed in, hand over**.
2. **Master browser.** Only a Continuum administrator (`super_admin`) can start one, and only after a standing authorization is on file. That authorization is either a consent link the client signed, or Fendi attesting that a written authorization is uploaded on the client’s documents. Fendi signs in on the live view, then hands the browser to the agent.

Links last 45 minutes, start one browser, and use a random token stored only as a SHA-256 hash. The agent token is shown once in the staff panel. It does nothing until handover.

## What Fendi does to go live

1. Apply `supabase/sql/browser_handoff.sql` in the Lovable SQL editor. The pull request does not change production data.
2. Create a Browser Use account at [browser-use.com](https://browser-use.com), add credits, and create an API key. Keys look like `bu_…`.
3. In Lovable Cloud secrets, set `BROWSER_USE_API_KEY`. Do not put the key in git or in chat.
4. Redeploy the `browser-handoff` edge function. Publishing the site does not redeploy edge functions.
5. Publish the frontend.
6. Open a client as an administrator, Complaints tab. If the key is missing, the panel says Browser Use is not configured. Create a client link only after the key is set, or the sign step will stop before a browser starts.

Optional swap to Browserbase: set `BROWSER_PROVIDER=browserbase`, `BROWSERBASE_API_KEY`, and `BROWSERBASE_PROJECT_ID`, then redeploy the function. The default provider is Browser Use.

A browser bills until it is stopped or its timeout hits. Stop it from the panel, from the client page, or from the agent API. The provider timeout is 45 minutes.

## Bot workflow

Credit Guardian and Credit Compass do not file portal complaints. Each client’s Grok bot calls this function directly.

Default: create a **master** link and send that URL to Fendi. He signs into Continuum on his phone (Google is fine), signs into the client’s portal, then taps **I’m signed in, hand over**. Use a **client** link only when Fendi asks to send it to the client.

Secrets in Lovable Project Settings > Secrets. Do not invent values and do not commit them.

| Secret | Required for |
| --- | --- |
| `BROWSER_HANDOFF_AGENT_KEY` | The bot. A long random string. `create_link` compares it in constant time and never logs it. |
| `APP_URL` | The absolute handoff address, for example `https://<published-site>`. Already used by mailing if it is set. Must be `https://continuumcapitalchicago.com`, `https://www.continuumcapitalchicago.com`, or a `https://….lovable.app` host. |
| `BROWSER_USE_API_KEY` | The cloud browser. Already set if sessions open from the Complaints tab. |

1. `create_link` with `mode: "master"` and `portal: "cfpb"` or `"il_ag"`.
2. If the response code is `master_requires_authorization`, no standing consent is on file. Tell Fendi, or create `mode: "client"` if he wants the client to sign in.
3. Send `handoff_url` to Fendi. It contains only the random token, not a client id, name, email, or SSN.
4. Poll `agent_status` with `session_id` and `Authorization: Bearer <agent_token>` until `ready` is true. That token is the per-session token from `create_link`, not `BROWSER_HANDOFF_AGENT_KEY`.
5. `connect` for the CDP URL. Drive the portal. `attach` with document ids from the client file when the form needs uploads.
6. `agent_log` with event `submitted` or `needs_human`.
7. `agent_stop` so the browser stops billing.

A master link does not start a browser until a signed-in Continuum administrator opens it. A leaked URL alone does nothing. It expires in 45 minutes and starts one browser.

```json
POST /functions/v1/browser-handoff
apikey: <project anon key>
Authorization: Bearer <BROWSER_HANDOFF_AGENT_KEY>

{
  "action": "create_link",
  "client_id": "<client uuid>",
  "mode": "master",
  "portal": "cfpb",
  "complaint_ref": "cfpb-2026-12"
}
```

```json
{
  "ok": true,
  "handoff_url": "https://<APP_URL>/handoff/<token>",
  "expires_at": "2026-12-08T16:00:00.000Z",
  "link_id": "<uuid>",
  "session_id": "<uuid>",
  "agent_token": "<session token>",
  "mode": "master",
  "portal": "cfpb"
}
```

`portal` `il_ag` is the Illinois Attorney General. It is stored as `state_ag`.

No standing authorization:

```json
{
  "ok": false,
  "code": "master_requires_authorization",
  "error": "No standing authorization is on file. Send a client link, or ask Fendi to upload written authorization."
}
```

Wrong or missing bot key is `401` `unauthorized`. If `BROWSER_HANDOFF_AGENT_KEY` is unset, the code is `agent_key_not_configured`. If `APP_URL` is unset, the code is `app_url_not_configured`.

Client mode uses the same request with `"mode": "client"`. The client still sees the disclaimer and must sign before the browser opens.

A copy-paste instruction block for the bot is in [BOT_PLAYBOOK_CFPB_HANDOFF.md](BOT_PLAYBOOK_CFPB_HANDOFF.md).

## Agent API

`POST /functions/v1/browser-handoff`

Send the project anon key in `apikey`. Send the scoped agent token in `Authorization: Bearer …`. The token is not a user JWT.

The session id comes back when the link is created. `connect` returns the CDP URL only after handover.

```json
{ "action": "agent_status", "sessionId": "<session uuid>" }
```

```json
{ "action": "connect", "sessionId": "<session uuid>" }
```

`connect` returns `cdpUrl`, `portalUrl`, `timeoutAt`, and any files already staged. Attach client documents by id (not by uploading bytes from the agent):

```json
{ "action": "attach", "sessionId": "<session uuid>", "documentIds": ["<document uuid>"] }
```

Each file is copied from the private `documents` bucket into the cloud browser. The response `remoteName` is the name to select in the page’s file input. Browser Use stages it with the browser-session upload API. PDF and common image types are accepted, up to 10 MB, five files at a time.

```json
{ "action": "agent_log", "sessionId": "<session uuid>", "event": "submitted", "detail": { "portal": "cfpb" } }
```

Allowed events: `navigated`, `filled_form`, `uploaded`, `submitted`, `needs_human`, `note`. Password-like fields, emails, and Social Security number shapes are redacted before they are stored.

```json
{ "action": "agent_stop", "sessionId": "<session uuid>" }
```

A token for session A cannot open session B. Before handover, `connect` returns `not_ready` and does not include a CDP URL.

Staff calls use the administrator’s Supabase session instead of the agent token (`create_client_link`, `create_standing_link`, `attest`, `create_master_session`, `list`, `stop`, `revoke_authorization`, `provider_status`).

## Portals

| Id | Opens |
| --- | --- |
| `cfpb` | `https://www.consumerfinance.gov/complaint/` |
| `il_ag` (stored as `state_ag`) | `https://www.illinoisattorneygeneral.gov/consumers/` |

The browser is navigated to that address before the person sees it. Other sites are refused.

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
| `state_ag` | `https://www.illinoisattorneygeneral.gov/consumers/` |

The browser is navigated to that address before the person sees it. Other sites are refused.

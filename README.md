# Continuum Capital Chicago OS

Operations app for Continuum Capital. The site and database are Lovable Cloud. Schema changes are SQL files in this repo; apply them in the Lovable SQL editor.

## Browser handoff

Agents can file a CFPB (or Illinois Attorney General) complaint in a Browser Use cloud browser after a person signs in. Passwords are not stored.

Setup:

1. Apply `supabase/sql/browser_handoff.sql` in the Lovable SQL editor.
2. Create a Browser Use account, add credits, and create an API key.
3. Set the Lovable Cloud secret `BROWSER_USE_API_KEY`. Do not commit it.
4. Redeploy the `browser-handoff` edge function, then publish the frontend.

Until the key is set, the Complaints tab reports that Browser Use is not configured and no browser is started.

The full flow, both link types, and the agent API are in [docs/BROWSER_HANDOFF.md](docs/BROWSER_HANDOFF.md).

## Checks

```bash
npm test
npm run lint
```

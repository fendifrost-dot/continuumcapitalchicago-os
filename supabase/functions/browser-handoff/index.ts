import { createServiceClient, requireAdmin } from "../_shared/client.ts";
import { appOrigin } from "../_shared/credit-origin.ts";
import { corsHeaders, handleCors } from "../_shared/cors.ts";
import { openCdpSocket } from "../_shared/browser-handoff/cdp-navigate.ts";
import { handleBrowserHandoffRequest } from "../_shared/browser-handoff/http.ts";
import { createBrowserProvider } from "../_shared/browser-handoff/provider.ts";
import { redactString } from "../_shared/browser-handoff/redact.ts";
import { BrowserHandoffService } from "../_shared/browser-handoff/service.ts";
import {
  createSupabaseHandoffStore,
  type HandoffDb,
} from "../_shared/browser-handoff/supabase-store.ts";
import { generateToken } from "../_shared/browser-handoff/tokens.ts";

/**
 * Public client links, administrator master sessions, and the agent takeover
 * API. The gateway JWT check is off because a client link and an agent token
 * are not Supabase user tokens. This function checks each one itself.
 */
Deno.serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const provider = createBrowserProvider({
      BROWSER_USE_API_KEY: Deno.env.get("BROWSER_USE_API_KEY"),
      BROWSER_PROVIDER: Deno.env.get("BROWSER_PROVIDER"),
      BROWSERBASE_API_KEY: Deno.env.get("BROWSERBASE_API_KEY"),
      BROWSERBASE_PROJECT_ID: Deno.env.get("BROWSERBASE_PROJECT_ID"),
    });
    const service = new BrowserHandoffService({
      store: createSupabaseHandoffStore(createServiceClient() as unknown as HandoffDb),
      provider,
      clock: () => new Date(),
      newToken: generateToken,
      newId: () => crypto.randomUUID(),
      openSocket: openCdpSocket,
    });
    const response = await handleBrowserHandoffRequest(req, {
      service,
      agentKey: Deno.env.get("BROWSER_HANDOFF_AGENT_KEY"),
      publicOrigin: (request) => appOrigin(request),
      authenticateAdmin: async (request) => {
        const auth = await requireAdmin(request);
        // Success also has error?: undefined, so `"error" in auth` does not narrow.
        if (typeof auth.error === "string") {
          return { error: auth.error, status: auth.status ?? 401 };
        }
        const userId = auth.user?.id;
        if (!userId) return { error: "Unauthorized", status: 401 };
        return { userId };
      },
    });
    return withCors(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : "browser-handoff";
    console.error(redactString(message).slice(0, 200));
    return withCors(
      new Response(
        JSON.stringify({ ok: false, error: "The handoff service failed.", code: "internal" }),
        { status: 500, headers: { "Content-Type": "application/json" } },
      ),
    );
  }
});

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

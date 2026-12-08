import { sha256Hex } from "../mail-agent-auth.ts";
import { timingSafeEqual } from "./tokens.ts";

export type AgentKeyResult =
  { ok: true } | { ok: false; status: number; code: string; error: string };

/**
 * Compare the bearer to BROWSER_HANDOFF_AGENT_KEY. Both sides are hashed
 * first so the compare is constant-time and the secret is never logged.
 * A missing secret fails closed.
 */
export async function authorizeHandoffAgentKey(
  authorization: string | null,
  secret: string | undefined,
): Promise<AgentKeyResult> {
  const configured = secret?.trim() ?? "";
  if (!configured) {
    return {
      ok: false,
      status: 503,
      code: "agent_key_not_configured",
      error: "Browser handoff bot access is not configured. Set BROWSER_HANDOFF_AGENT_KEY.",
    };
  }
  const presented = bearerValue(authorization);
  if (!presented || presented.length > 500) {
    return { ok: false, status: 401, code: "unauthorized", error: "Unauthorized." };
  }
  const [left, right] = await Promise.all([sha256Hex(presented), sha256Hex(configured)]);
  if (!timingSafeEqual(left, right)) {
    return { ok: false, status: 401, code: "unauthorized", error: "Unauthorized." };
  }
  return { ok: true };
}

function bearerValue(authorization: string | null): string {
  if (!authorization) return "";
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return match?.[1] ?? "";
}

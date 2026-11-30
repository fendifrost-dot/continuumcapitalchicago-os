export type MailCaller = { kind: "staff"; userId: string } | { kind: "agent"; name: string };

export type MailAuthFailure = { error: string; status: number };

const NAME = /^[a-z0-9][a-z0-9_-]{0,40}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** A Supabase user access token is a JWT. An agent token must not be one. */
export function looksLikeJwt(token: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);
}

export function parseAgentSecrets(raw: string | undefined): { name: string; sha256: string }[] {
  if (!raw?.trim()) return [];
  const entries: { name: string; sha256: string }[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const splitAt = trimmed.indexOf(":");
    if (splitAt <= 0) continue;
    const name = trimmed.slice(0, splitAt).trim().toLowerCase();
    const sha256 = trimmed
      .slice(splitAt + 1)
      .trim()
      .toLowerCase();
    if (!NAME.test(name) || !SHA256_HEX.test(sha256)) continue;
    entries.push({ name, sha256 });
  }
  return entries;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

/**
 * Empty or invalid configuration never matches. The raw token is hashed and
 * compared with the stored hashes. The token is not returned.
 */
export async function matchAgentToken(
  token: string,
  secretConfig: string | undefined,
): Promise<string | null> {
  const entries = parseAgentSecrets(secretConfig);
  if (!entries.length || !token || token.length > 256) return null;
  const digest = await sha256Hex(token);
  let name: string | null = null;
  for (const entry of entries) {
    if (!name && timingSafeEqual(digest, entry.sha256)) name = entry.name;
  }
  return name;
}

export function bearerToken(authorization: string | null): string {
  if (!authorization) return "";
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return match?.[1] ?? "";
}

/**
 * Staff JWTs are checked by the caller. A non-JWT bearer is an agent token.
 * With no CREDIT_MAIL_AGENT_SHA256 entries, every agent token is refused.
 */
export async function authorizeMailBearer(
  authorization: string | null,
  secretConfig: string | undefined,
  staff: () => Promise<{ userId: string } | MailAuthFailure>,
): Promise<MailCaller | MailAuthFailure> {
  const token = bearerToken(authorization);
  if (!token) return { error: "Unauthorized", status: 401 };
  if (looksLikeJwt(token)) {
    const result = await staff();
    if ("error" in result) return result;
    return { kind: "staff", userId: result.userId };
  }
  const name = await matchAgentToken(token, secretConfig);
  if (!name) return { error: "Unauthorized", status: 401 };
  return { kind: "agent", name };
}

export function auditActor(caller: MailCaller): { actor_id: string | null; who: string } {
  if (caller.kind === "staff") return { actor_id: caller.userId, who: "Staff" };
  return { actor_id: null, who: `Agent ${caller.name}` };
}

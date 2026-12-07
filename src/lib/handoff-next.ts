/** Only a browser-handoff link may be used as a post-login return path. */
export function handoffNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!/^\/handoff\/[A-Za-z0-9_-]{20,200}$/.test(value)) return null;
  return value;
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { DISABLE_LOVABLE_EVENTS_SCRIPT } from "./disable-lovable-events.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("an idle client page does not rebuild itself when the tab becomes visible", () => {
  const rootRoute = readFileSync(join(root, "src/routes/__root.tsx"), "utf8");
  const router = readFileSync(join(root, "src/router.tsx"), "utf8");
  const mobile = readFileSync(join(root, "src/hooks/use-mobile.tsx"), "utf8");

  assert.equal(rootRoute.includes('event !== "SIGNED_IN"'), false);
  assert.match(rootRoute, /event === "SIGNED_OUT"/);
  assert.match(rootRoute, /queryKey: \["current-user"\]/);
  assert.equal(rootRoute.includes("invalidateQueries()"), false);
  assert.match(router, /refetchOnWindowFocus:\s*false/);
  assert.match(router, /staleTime:\s*30_000/);
  assert.match(mobile, /current === next \? current : next/);
});

test("Lovable's click tracker is disabled before it can install listeners", () => {
  const shell = readFileSync(join(root, "src/routes/__root.tsx"), "utf8");
  assert.equal(shell.includes("DISABLE_LOVABLE_EVENTS_SCRIPT"), true);
  assert.match(DISABLE_LOVABLE_EVENTS_SCRIPT, /__userAppEventsSdkVersion="disabled"/);
  assert.match(DISABLE_LOVABLE_EVENTS_SCRIPT, /\/__l5e\//);
  assert.equal(DISABLE_LOVABLE_EVENTS_SCRIPT.includes("lovable-badge"), false);
});

import assert from "node:assert/strict";
import test from "node:test";

import { handoffNextPath } from "./handoff-next.ts";

test("only a handoff link is accepted as a return path", () => {
  const token = "a".repeat(43);
  assert.equal(handoffNextPath(`/handoff/${token}`), `/handoff/${token}`);
  assert.equal(handoffNextPath("/dashboard"), null);
  assert.equal(handoffNextPath("//evil.example/handoff/aaaaaaaaaaaaaaaaaaaa"), null);
  assert.equal(handoffNextPath("/handoff/short"), null);
  assert.equal(handoffNextPath("/handoff/aaaa?token=1"), null);
});

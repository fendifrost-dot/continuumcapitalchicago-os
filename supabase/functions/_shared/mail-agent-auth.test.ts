import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  auditActor,
  authorizeMailBearer,
  looksLikeJwt,
  matchAgentToken,
  parseAgentSecrets,
  sha256Hex,
} from "./mail-agent-auth.ts";

const here = dirname(fileURLToPath(import.meta.url));
const TOKEN = "test-agent-secret";
const TOKEN_HASH = "f652a20c3ae0304a62b34ae2c7691578b31df7d2af11ad6d3bc5fb35c8cc6e69";

test("an agent token is matched by its hash and a missing config fails closed", async () => {
  assert.equal(await sha256Hex(TOKEN), TOKEN_HASH);
  assert.deepEqual(parseAgentSecrets(undefined), []);
  assert.deepEqual(parseAgentSecrets("   "), []);
  assert.deepEqual(parseAgentSecrets("not-a-hash"), []);
  assert.deepEqual(parseAgentSecrets("Mailer:GG"), []);
  assert.equal(await matchAgentToken(TOKEN, undefined), null);
  assert.equal(await matchAgentToken(TOKEN, ""), null);
  assert.equal(await matchAgentToken(TOKEN, `mailer:${TOKEN_HASH}`), "mailer");
  assert.equal(await matchAgentToken("other-secret", `mailer:${TOKEN_HASH}`), null);
  assert.equal(
    await matchAgentToken(TOKEN, `reviewer:${"ab".repeat(32)}, mailer:${TOKEN_HASH.toUpperCase()}`),
    "mailer",
  );
  assert.equal(looksLikeJwt("header.payload.signature"), true);
  assert.equal(looksLikeJwt(TOKEN), false);
});

test("a non-JWT bearer never falls through to the staff checker", async () => {
  let staffCalls = 0;
  const staff = async () => {
    staffCalls += 1;
    return { userId: "11111111-1111-4111-8111-111111111111" };
  };

  const missing = await authorizeMailBearer(null, `mailer:${TOKEN_HASH}`, staff);
  assert.deepEqual(missing, { error: "Unauthorized", status: 401 });
  assert.equal(staffCalls, 0);

  const unconfigured = await authorizeMailBearer(`Bearer ${TOKEN}`, undefined, staff);
  assert.deepEqual(unconfigured, { error: "Unauthorized", status: 401 });
  assert.equal(staffCalls, 0);

  const agent = await authorizeMailBearer(`Bearer ${TOKEN}`, `mailer:${TOKEN_HASH}`, staff);
  assert.deepEqual(agent, { kind: "agent", name: "mailer" });
  assert.equal(staffCalls, 0);
  assert.deepEqual(auditActor(agent as { kind: "agent"; name: "string" }), {
    actor_id: null,
    who: "Agent mailer",
  });

  const staffCaller = await authorizeMailBearer(
    "Bearer header.payload.signature",
    undefined,
    staff,
  );
  assert.deepEqual(staffCaller, { kind: "staff", userId: "11111111-1111-4111-8111-111111111111" });
  assert.equal(staffCalls, 1);
});

test("only the sandbox mail functions accept the agent secret", () => {
  const config = readFileSync(join(here, "../../config.toml"), "utf8");
  assert.match(config, /\[functions\.credit-attach-packet\][\s\S]*verify_jwt = false/);
  assert.match(config, /\[functions\.credit-test-mailing\][\s\S]*verify_jwt = false/);
  assert.match(config, /\[functions\.credit-staff-mail\][\s\S]*verify_jwt = false/);
  assert.equal(config.includes("[functions.credit-prepare-mailing]"), false);
  assert.equal(config.includes("[functions.credit-charge-mailing]"), false);
  assert.equal(config.includes("[functions.credit-save-card]"), false);

  for (const file of [
    "../credit-prepare-mailing/index.ts",
    "../credit-charge-mailing/index.ts",
    "../credit-save-card/index.ts",
    "../stripe-credit-webhook/index.ts",
  ]) {
    const source = readFileSync(join(here, file), "utf8");
    assert.equal(source.includes("CREDIT_MAIL_AGENT_SHA256"), false, file);
    assert.equal(source.includes("matchAgentToken"), false, file);
  }

  const attach = readFileSync(join(here, "../credit-attach-packet/index.ts"), "utf8");
  const sandbox = readFileSync(join(here, "../credit-test-mailing/index.ts"), "utf8");
  const staffMail = readFileSync(join(here, "../credit-staff-mail/index.ts"), "utf8");
  for (const source of [attach, sandbox, staffMail]) {
    assert.equal(source.includes("authorizeMailBearer"), true);
    assert.equal(source.includes("CREDIT_MAIL_AGENT_SHA256"), true);
    assert.equal(source.includes("console.log"), false);
  }
  assert.equal(attach.includes("cannot publish a live quote"), true);
  assert.ok(attach.indexOf('caller.kind === "agent"') < attach.indexOf("isTest: false"));
  assert.ok(sandbox.indexOf("sandboxRefusal(") < sandbox.indexOf("paymentIntents.create"));
  assert.equal(sandbox.includes("isTest: true"), true);
  assert.equal(sandbox.includes("${audit.who}"), true);
});

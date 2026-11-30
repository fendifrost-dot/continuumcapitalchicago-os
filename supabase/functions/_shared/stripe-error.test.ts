import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { describeStripeError, logStripeError, publicStripeCode } from "./stripe-error.ts";

const here = dirname(fileURLToPath(import.meta.url));
const functionsRoot = join(here, "..");

function functionSources(): { file: string; source: string }[] {
  const files: { file: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name === "_shared") continue;
        walk(path);
        continue;
      }
      if (name.endsWith(".ts")) files.push({ file: path, source: readFileSync(path, "utf8") });
    }
  };
  walk(functionsRoot);
  return files;
}

test("a Stripe error log keeps type, code, message, and request id", () => {
  const lines: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    lines.push(args);
  };
  try {
    const details = logStripeError("sandbox payment failed", {
      type: "invalid_request_error",
      code: undefined,
      message: "payment_method_types is no longer supported sk_test_do_not_log",
      requestId: "req_test_123",
    });
    assert.equal(details.type, "invalid_request_error");
    assert.equal(details.code, "");
    assert.equal(details.message.includes("sk_test_"), false);
    assert.equal(details.message.includes("[redacted]"), true);
    assert.equal(details.requestId, "req_test_123");
    assert.equal(publicStripeCode(details), "invalid_request_error");
    assert.equal(JSON.stringify(lines).includes("undefined"), false);
    assert.equal(JSON.stringify(lines).includes("sk_test_"), false);
    assert.equal(JSON.stringify(lines).includes("req_test_123"), true);
  } finally {
    console.error = original;
  }
});

test("a present Stripe code is the public code", () => {
  const details = describeStripeError({
    type: "invalid_request_error",
    code: "payment_method_types_no_longer_supported",
    message: "removed",
    requestId: "req_abc",
  });
  assert.equal(publicStripeCode(details), "payment_method_types_no_longer_supported");
});

test("no mail function writes the removed payment_method_types parameter", () => {
  const sandbox = readFileSync(join(functionsRoot, "credit-test-mailing/index.ts"), "utf8");
  assert.equal(sandbox.includes("allowed_payment_method_types:"), true);
  assert.match(sandbox, /allowed_payment_method_types:\s*\["card"\]/);
  assert.ok(sandbox.indexOf("sandboxRefusal(") < sandbox.indexOf("paymentIntents.create"));
  assert.equal(sandbox.includes("pm_card_visa"), true);
  assert.equal(sandbox.includes("logStripeError"), true);
  assert.equal(sandbox.includes("publicStripeCode"), true);

  const charge = readFileSync(join(functionsRoot, "credit-charge-mailing/index.ts"), "utf8");
  assert.equal(charge.includes("logStripeError"), true);
  assert.equal(charge.includes("publicStripeCode"), true);
  assert.equal(charge.includes("off_session: true"), true);
  assert.equal(charge.includes("confirm: true"), true);

  for (const { file, source } of functionSources()) {
    assert.equal(
      source.replaceAll("allowed_payment_method_types:", "").includes("payment_method_types:"),
      false,
      file,
    );
  }
});

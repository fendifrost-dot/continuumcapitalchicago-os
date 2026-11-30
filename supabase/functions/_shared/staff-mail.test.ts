import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  decideStaffMail,
  lobSendMode,
  planStaffMail,
  staffMailDuplicateSince,
} from "./staff-mail.ts";

const here = dirname(fileURLToPath(import.meta.url));
const clientId = "674420cc-1c2f-4ae6-822a-aa34f12192d8";

const recipient = {
  client_id: clientId,
  packet_storage_path: `${clientId}/staging/11111111-1111-4111-8111-111111111111-packet.pdf`,
  recipient_name: "Equifax",
  recipient_line1: "P.O. Box 740256",
  recipient_city: "Atlanta",
  recipient_state: "ga",
  recipient_zip: "30374",
};

test("a test Lob key sends without confirm_live and a live key does not", () => {
  assert.equal(lobSendMode(""), "absent");
  assert.equal(lobSendMode("not_a_key"), "absent");
  assert.equal(lobSendMode("test_abc"), "test");
  assert.equal(lobSendMode("live_abc"), "live");

  assert.deepEqual(
    decideStaffMail({ mode: "test", confirmLive: false, forceDuplicate: false, duplicate: true }),
    { ok: true, isTest: true },
  );
  assert.equal(
    decideStaffMail({ mode: "absent", confirmLive: true, forceDuplicate: true, duplicate: false })
      .ok,
    false,
  );
  const needsConfirm = decideStaffMail({
    mode: "live",
    confirmLive: false,
    forceDuplicate: false,
    duplicate: false,
  });
  assert.equal(needsConfirm.ok, false);
  if (!needsConfirm.ok) assert.equal(needsConfirm.status, 409);

  const duplicate = decideStaffMail({
    mode: "live",
    confirmLive: true,
    forceDuplicate: false,
    duplicate: true,
  });
  assert.equal(duplicate.ok, false);
  assert.deepEqual(
    decideStaffMail({ mode: "live", confirmLive: true, forceDuplicate: true, duplicate: true }),
    { ok: true, isTest: false },
  );
  assert.equal(
    staffMailDuplicateSince(Date.parse("2026-11-30T00:00:00.000Z")),
    "2026-11-23T00:00:00.000Z",
  );
});

test("staff mail accepts one packet source and does not trust is_test from the body", () => {
  const plan = planStaffMail(recipient);
  assert.equal(plan.recipient.state, "GA");
  assert.equal(plan.preview, false);
  assert.equal(plan.confirmLive, false);
  assert.equal(plan.source.kind, "path");
  assert.equal(
    planStaffMail({ ...recipient, preview: true, confirm_live: true }).confirmLive,
    true,
  );
  assert.throws(() => planStaffMail({ ...recipient, document_id: clientId }), /once/);
  assert.throws(
    () => planStaffMail({ client_id: clientId, ...blankRecipient() }),
    /packet_storage_path/,
  );

  const source = readFileSync(join(here, "../credit-staff-mail/index.ts"), "utf8");
  const staff = readFileSync(join(here, "../../../src/components/credit-file-staff.tsx"), "utf8");
  assert.equal(source.includes('payer: "lob_account"'), true);
  assert.equal(staff.includes("Mail now (billed to Lob account)"), true);
  assert.equal(staff.includes("credit-staff-mail"), true);
  assert.equal(staff.includes('confirm_live: staffPreview.mode === "live"'), true);
});

function blankRecipient() {
  return {
    recipient_name: "Equifax",
    recipient_line1: "P.O. Box 740256",
    recipient_city: "Atlanta",
    recipient_state: "GA",
    recipient_zip: "30374",
  };
}

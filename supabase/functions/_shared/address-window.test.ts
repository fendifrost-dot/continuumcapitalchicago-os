import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, StandardFonts } from "pdf-lib";

import {
  assertAddressWindowClear,
  baselinesInsideAddressWindow,
  pdfTextAndStreams,
} from "./address-window.ts";
import { renderLetterPacket } from "./credit-mail-packet.ts";

test("a rendered letter leaves the address window clear and top-of-page text does not", async () => {
  const clear = await renderLetterPacket({
    html: "<p>Dispute this account. The consumer wrote this letter.</p>",
    enclosures: [],
  });
  assert.deepEqual(baselinesInsideAddressWindow(pdfTextAndStreams(clear)), []);
  assert.doesNotThrow(() => assertAddressWindowClear(clear));

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("IN THE WINDOW", { x: 72, y: 700, size: 12, font });
  const bytes = await pdf.save();
  const highs = baselinesInsideAddressWindow(pdfTextAndStreams(bytes));
  assert.ok(highs.some((y) => y > 594));
  assert.throws(() => assertAddressWindowClear(bytes), /2\.75 inches/);
});

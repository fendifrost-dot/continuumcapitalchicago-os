import { inflateSync } from "node:zlib";
import { Buffer } from "node:buffer";

import { contentTop } from "./credit-mail-packet.ts";
import { QuoteError } from "./credit-mail-policy.ts";

/**
 * Lob's letter API does not inspect a PDF for marks in the top window.
 * `address_placement=top_first_page` prints the addresses over that band.
 * This reads text baselines (`Tm`) and refuses any whose baseline sits in
 * the top 2.75 inches of page 1. Images and outlined type are not detected.
 */
export function baselinesInsideAddressWindow(content: string): number[] {
  const limit = contentTop(0);
  const found: number[] = [];
  for (const match of content.matchAll(/1 0 0 1 [^\s]+ ([^\s]+) Tm/g)) {
    const y = Number(match[1]);
    if (Number.isFinite(y) && y > limit) found.push(y);
  }
  return found;
}

export function pdfTextAndStreams(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes);
  const parts = [raw.toString("latin1")];
  const marker = Buffer.from("stream");
  let offset = 0;
  while (offset < raw.length) {
    const start = raw.indexOf(marker, offset);
    if (start < 0) break;
    let dataStart = start + marker.length;
    if (raw[dataStart] === 0x0d && raw[dataStart + 1] === 0x0a) dataStart += 2;
    else if (raw[dataStart] === 0x0a) dataStart += 1;
    const end = raw.indexOf(Buffer.from("endstream"), dataStart);
    if (end < 0) break;
    const dictStart = raw.lastIndexOf("obj", start);
    const dict = dictStart >= 0 ? raw.subarray(dictStart, start).toString("latin1") : "";
    if (/\/Subtype\s*\/Image/.test(dict)) {
      offset = end + 9;
      continue;
    }
    try {
      parts.push(inflateSync(raw.subarray(dataStart, end)).toString("latin1"));
    } catch {
      // Not a compressed stream.
    }
    offset = end + 9;
  }
  return parts.join("\n");
}

export function assertAddressWindowClear(bytes: Uint8Array): void {
  const highs = baselinesInsideAddressWindow(pdfTextAndStreams(bytes));
  if (highs.length) {
    throw new QuoteError(
      "The first page has text in the top 2.75 inches. Leave that band blank so the window can show the addresses. Nothing was sent.",
    );
  }
}

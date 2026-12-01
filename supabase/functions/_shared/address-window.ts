import { inflateSync } from "node:zlib";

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

const LATIN1 = new TextDecoder("latin1");
const STREAM = new TextEncoder().encode("stream");
const ENDSTREAM = new TextEncoder().encode("endstream");
const RAW_STREAM_MAX = 2 * 1024 * 1024;

function indexOfBytes(hay: Uint8Array, needle: Uint8Array, from: number): number {
  const last = hay.length - needle.length;
  for (let i = hay.indexOf(needle[0], from); i !== -1 && i <= last; i = hay.indexOf(needle[0], i + 1)) {
    let k = 1;
    while (k < needle.length && hay[i + k] === needle[k]) k++;
    if (k === needle.length) return i;
  }
  return -1;
}

/**
 * Text of every non-image stream, for the baseline scan. Works on the bytes
 * directly: image streams are skipped without being inflated or decoded, and
 * the whole file is never turned into one string, so a packet made of large
 * ID photos stays small in memory.
 */
export function pdfTextAndStreams(bytes: Uint8Array): string {
  const parts: string[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const start = indexOfBytes(bytes, STREAM, offset);
    if (start < 0) break;
    let dataStart = start + STREAM.length;
    if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) dataStart += 2;
    else if (bytes[dataStart] === 0x0a) dataStart += 1;
    const end = indexOfBytes(bytes, ENDSTREAM, dataStart);
    if (end < 0) break;
    offset = end + ENDSTREAM.length;
    const head = LATIN1.decode(bytes.subarray(Math.max(0, start - 2048), start));
    const dict = head.slice(head.lastIndexOf("obj") + 1);
    if (/\/Subtype\s*\/Image/.test(dict)) continue;
    const data = bytes.subarray(dataStart, end);
    try {
      parts.push(LATIN1.decode(inflateSync(data)));
    } catch {
      // Not a compressed stream: keep small ones as plain text.
      if (data.length <= RAW_STREAM_MAX) parts.push(LATIN1.decode(data));
    }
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

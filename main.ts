// One Egg, One Legendary Breakfast
//
// Copies the single-egg breakfast picture (nasi goreng crowned with one
// sunny-side-up egg, sambal, kerupuk, and cucumber) to /output/entry.png,
// validating it on the way so the entry can only ever ship the exact image
// that was photographed.
//
// Node 22 or later, no dependencies, no network.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = join(here, "breakfast.jpg");
const outputPath = "/output/entry.png";

function fail(message: string): never {
  throw new Error(message);
}

function parseJpegDimensions(bytes: Buffer): { width: number; height: number } {
  // A JPEG starts with the SOI marker 0xFF 0xD8.
  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    fail("breakfast.jpg is not a JPEG (missing SOI marker 0xFF 0xD8)");
  }

  // Walk the marker segments until we reach a Start Of Frame marker
  // (SOF0 0xFFC0 for baseline, SOF2 0xFFC2 for progressive). Most segments
  // carry a 2-byte big-endian length right after the marker, which lets us
  // skip them; standalone markers (RSTn, TEM, and the SOI we already
  // passed) have no length field.
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      fail(`unexpected byte 0x${bytes[offset].toString(16)} at offset ${offset} while scanning JPEG markers`);
    }

    const marker = bytes[offset + 1];

    // Skip padding 0xFF bytes and the byte-stuffed 0x00 that is not a marker.
    if (marker === 0xff || marker === 0x00) {
      offset += 1;
      continue;
    }

    // Start of scan: the entropy-coded data runs until the next marker, so
    // there is no SOF after this point in a valid file.
    if (marker === 0xda) {
      fail("reached start-of-scan (SOS) before finding a Start Of Frame segment");
    }

    if (marker === 0xc0 || marker === 0xc2) {
      const sof = offset + 2;
      const length = bytes.readUInt16BE(sof);
      if (length < 7 || sof + length > bytes.length) {
        fail("truncated Start Of Frame segment");
      }
      // Layout inside the SOF segment, right after its 2-byte length:
      // 1 byte sample precision, then 2 bytes height, then 2 bytes width
      // (all big-endian). Height comes first in the JPEG spec.
      const height = bytes.readUInt16BE(sof + 3);
      const width = bytes.readUInt16BE(sof + 5);
      return { width, height };
    }

    // Standalone markers carry no length: RST0-RST7 (0xD0-0xD7), SOI (0xD8),
    // EOI (0xD9), TEM (0x01).
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2;
      continue;
    }

    // Every other marker is followed by a 2-byte length (including the
    // length bytes themselves), so skip marker + length bytes.
    if (offset + 4 > bytes.length) {
      fail("truncated JPEG marker segment");
    }
    const segmentLength = bytes.readUInt16BE(offset + 2);
    if (segmentLength < 2 || offset + 2 + segmentLength > bytes.length) {
      fail("invalid JPEG marker segment length");
    }
    offset += 2 + segmentLength;
  }

  fail("no Start Of Frame (SOF0/SOF2) segment found in breakfast.jpg");
}

function main(): void {
  if (!existsSync(sourcePath)) {
    fail(`missing input file: ${sourcePath}`);
  }

  const bytes = readFileSync(sourcePath);

  if (bytes.length === 0) {
    fail("breakfast.jpg is empty");
  }
  if (bytes.length > MAX_BYTES) {
    fail(`breakfast.jpg is ${bytes.length} bytes, over the ${MAX_BYTES} byte limit`);
  }

  const { width, height } = parseJpegDimensions(bytes);
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    fail(`breakfast.jpg is ${width}x${height}, over the ${MAX_DIMENSION}px dimension limit`);
  }

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, bytes);

  const written = readFileSync(outputPath);
  if (!written.equals(bytes)) {
    fail("/output/entry.png is not byte-identical to breakfast.jpg");
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  console.log(`wrote ${outputPath}`);
  console.log(`sha256: ${sha256}`);
  console.log(`bytes: ${bytes.length}`);
  console.log(`dimensions: ${width}x${height}`);
}

main();

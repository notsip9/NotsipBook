/**
 * Minimal OpenTimestamps calendar client helpers (no Prisma, no database).
 *
 * Public calendars accept a raw 32-byte digest at `POST /digest` and return a
 * serialized Timestamp sequence. To make a standard detached `.ots` proof that
 * verifies against a file, we submit `sha256(file)` and wrap the reply as:
 *
 *   header magic (31 bytes) | version (0x01) | sha256 op (0x08) | digest | timestamp
 *
 * For the NB anchor, the "file" is the 32-byte Merkle root itself, so the
 * submitted digest is `sha256(root)` and anyone can re-verify the receipt
 * against those exact 32 bytes without trusting this server.
 */

import { createHash } from "node:crypto";

export const OTS_MEDIA_TYPE = "application/vnd.opentimestamps.v1";

/** Magic header every serialized detached OpenTimestamps proof starts with. */
export const OTS_HEADER_MAGIC = Buffer.from(
  "004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294",
  "hex",
);

export const OTS_FORMAT_VERSION = 0x01;
export const OTS_OP_SHA256 = 0x08;
export const OTS_RECEIPT_MEDIA_TYPE = "application/vnd.opentimestamps.v1";

const DEFAULT_OTS_CALENDARS = [
  "https://a.pool.opentimestamps.org",
  "https://b.pool.opentimestamps.org",
  "https://a.pool.eternitywall.com",
];

const OTS_SUBMIT_TIMEOUT_MS = 12_000;
const OTS_MAX_CALENDAR_RESPONSE_BYTES = 100_000;

/** First byte of a serialized OTS Timestamp: attestation or an operation tag. */
const TIMESTAMP_START_TAGS = new Set([0x00, 0x02, 0x03, 0x08, 0x67, 0xf0, 0xf1, 0xf2, 0xf3, 0xff]);

export function openTimestampsCalendars(): string[] {
  const configured = process.env.NB_OTS_CALENDARS?.split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter((item) => /^https?:\/\//i.test(item));
  return configured && configured.length > 0 ? configured : DEFAULT_OTS_CALENDARS;
}

/** Digest submitted to the calendar: `sha256(root_bytes)`. */
export function detachedFileDigest(content: Buffer): Buffer {
  return createHash("sha256").update(content).digest();
}

/** Wrap a calendar's Timestamp reply into a standard detached `.ots` proof. */
export function wrapDetachedTimestamp(fileDigest: Buffer, calendarTimestamp: Buffer): Buffer {
  if (fileDigest.length !== 32) {
    throw new Error("OpenTimestamps detached proofs require a 32-byte sha256 digest.");
  }
  if (!isPlausibleCalendarTimestamp(calendarTimestamp)) {
    throw new Error("OpenTimestamps calendar returned an invalid timestamp sequence.");
  }
  return Buffer.concat([
    OTS_HEADER_MAGIC,
    Buffer.from([OTS_FORMAT_VERSION, OTS_OP_SHA256]),
    fileDigest,
    calendarTimestamp,
  ]);
}

/** Sanity check a calendar's reply: binary Timestamp sequence, bounded length. */
export function isPlausibleCalendarTimestamp(timestamp: Buffer): boolean {
  if (timestamp.length < 4 || timestamp.length > OTS_MAX_CALENDAR_RESPONSE_BYTES) {
    return false;
  }
  return TIMESTAMP_START_TAGS.has(timestamp[0]!);
}

/**
 * Structural check on a stored detached receipt: valid header, version, sha256
 * op, and the exact file digest at the expected offset.
 */
export function isOpenTimestampsReceiptForDigest(receipt: Buffer, fileDigest: Buffer): boolean {
  if (fileDigest.length !== 32) {
    return false;
  }
  const prefixLength = OTS_HEADER_MAGIC.length + 2;
  if (receipt.length <= prefixLength + 32) {
    return false;
  }
  if (!receipt.subarray(0, OTS_HEADER_MAGIC.length).equals(OTS_HEADER_MAGIC)) {
    return false;
  }
  if (receipt[OTS_HEADER_MAGIC.length] !== OTS_FORMAT_VERSION) {
    return false;
  }
  if (receipt[OTS_HEADER_MAGIC.length + 1] !== OTS_OP_SHA256) {
    return false;
  }
  const digest = receipt.subarray(prefixLength, prefixLength + 32);
  if (!digest.equals(fileDigest)) {
    return false;
  }
  return isPlausibleCalendarTimestamp(receipt.subarray(prefixLength + 32));
}

export async function submitDigestToCalendar(
  calendar: string,
  digest: Buffer,
): Promise<Buffer | null> {
  try {
    const response = await fetch(`${calendar.replace(/\/+$/, "")}/digest`, {
      method: "POST",
      headers: {
        Accept: OTS_MEDIA_TYPE,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "NotsipBook-NB-Anchor/1.0",
      },
      body: Buffer.from(digest),
      signal: AbortSignal.timeout(OTS_SUBMIT_TIMEOUT_MS),
    });
    if (!response.ok) {
      return null;
    }
    const reply = Buffer.from(await response.arrayBuffer());
    if (!isPlausibleCalendarTimestamp(reply)) {
      return null;
    }
    return reply;
  } catch {
    return null;
  }
}

/** Create a detached OTS receipt for a 32-byte root, or null if calendars fail. */
export async function createDetachedTimestamp(
  rootBytes: Buffer,
  calendars: readonly string[],
  submit: (calendar: string, digest: Buffer) => Promise<Buffer | null> = submitDigestToCalendar,
): Promise<{ proof: Buffer; calendar: string; fileDigest: Buffer } | null> {
  if (rootBytes.length !== 32) {
    return null;
  }
  const fileDigest = detachedFileDigest(rootBytes);
  for (const calendar of calendars) {
    const timestamp = await submit(calendar, fileDigest);
    if (!timestamp || !isPlausibleCalendarTimestamp(timestamp)) {
      continue;
    }
    const proof = wrapDetachedTimestamp(fileDigest, timestamp);
    if (!isOpenTimestampsReceiptForDigest(proof, fileDigest)) {
      continue;
    }
    return { proof, calendar, fileDigest };
  }
  return null;
}

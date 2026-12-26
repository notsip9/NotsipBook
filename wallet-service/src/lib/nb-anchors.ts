/**
 * Daily Merkle anchoring for notsipbooks with OpenTimestamps.
 *
 * Each UTC day's earning events are hashed into one Merkle root (see
 * `nb-monetary.ts`). That 32-byte root is treated as a file and its sha256 is
 * submitted to public OpenTimestamps calendars. The returned pending receipt is
 * wrapped into a standard `.ots` proof, so anyone can later upgrade and verify
 * that the root existed before a Bitcoin block. No token, gas, or account.
 */

import type { PrismaClient } from "@prisma/client";
import { badRequest, notFound } from "../../../backend/src/lib/errors";
import {
  anchorRoot,
  earningEventLeaf,
  formatNb,
  merkleProof,
  verifyMerkleProof,
} from "./nb-monetary";
import {
  createDetachedTimestamp,
  openTimestampsCalendars,
  OTS_MEDIA_TYPE,
  isOpenTimestampsReceiptForDigest,
} from "./nb-ots";
import { anchorDay, startOfUtcDay } from "./nb-treasury";

export {
  OTS_MEDIA_TYPE,
  OTS_HEADER_MAGIC,
  openTimestampsCalendars,
  isOpenTimestampsReceiptForDigest,
} from "./nb-ots";

type AnchorRecord = {
  id: string;
  anchorDate: Date;
  entryCount: number;
  root: string;
  algorithm: string;
  status: "PENDING" | "ANCHORED" | "FAILED";
  proofRef: string | null;
  proofBase64?: string | null;
  proofCalendar?: string | null;
  anchoredAt: Date | null;
  failureNote: string | null;
  createdAt: Date;
};

function serializeAnchor(row: AnchorRecord, options: { includeProof?: boolean } = {}) {
  return {
    id: row.id,
    date: row.anchorDate.toISOString().slice(0, 10),
    entryCount: row.entryCount,
    root: row.root,
    algorithm: row.algorithm,
    status: row.status,
    proofRef: row.proofRef,
    proofAvailable: Boolean(row.proofBase64),
    anchoredAt: row.anchoredAt,
    failureNote: row.failureNote,
    createdAt: row.createdAt,
    ...(options.includeProof
      ? {
          proof: row.proofBase64
            ? {
                mediaType: OTS_MEDIA_TYPE,
                calendar: row.proofCalendar ?? null,
                base64: row.proofBase64,
                rootFileBase64: Buffer.from(row.root, "hex").toString("base64"),
                verify:
                  "Save the base64 .ots receipt as root.bin.ots and the 32-byte root file as root.bin, then run `ots verify root.bin.ots` beside it. The calendar's pending receipt upgrades to a Bitcoin block attestation over time.",
              }
            : null,
        }
      : {}),
  };
}

function manifestRootBytes(root: string): Buffer {
  if (!/^[0-9a-f]{64}$/i.test(root)) {
    throw badRequest("Anchor manifest root is not a 32-byte hex digest.");
  }
  return Buffer.from(root, "hex");
}

/**
 * Submit one manifest's Merkle root to OpenTimestamps calendars and store the
 * receipt. Idempotent: a manifest that already has a proof is returned as-is.
 * A day with no earning events has nothing to timestamp and is left pending.
 */
export async function stampAnchorManifest(prisma: PrismaClient, manifestId: string) {
  const manifest = await prisma.nbAnchorManifest.findUnique({ where: { id: manifestId } });
  if (!manifest) {
    throw notFound("Anchor manifest not found.");
  }
  if (manifest.status === "ANCHORED" && manifest.proofBase64) {
    return serializeAnchor(manifest, { includeProof: true });
  }
  if (manifest.entryCount === 0) {
    return serializeAnchor(manifest, { includeProof: true });
  }
  if (process.env.NB_OTS_ENABLED === "false") {
    const skipped = await prisma.nbAnchorManifest.update({
      where: { id: manifest.id },
      data: {
        status: "PENDING",
        failureNote: "OpenTimestamps submission is disabled by configuration.",
      },
    });
    return serializeAnchor(skipped, { includeProof: true });
  }

  const rootBytes = manifestRootBytes(manifest.root);
  const anchored = await createDetachedTimestamp(rootBytes, openTimestampsCalendars());
  if (!anchored) {
    const failed = await prisma.nbAnchorManifest.update({
      where: { id: manifest.id },
      data: {
        status: "FAILED",
        failureNote: "No OpenTimestamps calendar accepted the anchor digest.",
      },
    });
    return serializeAnchor(failed, { includeProof: true });
  }

  const host = new URL(anchored.calendar).host;
  const updated = await prisma.nbAnchorManifest.update({
    where: { id: manifest.id },
    data: {
      status: "ANCHORED",
      proofRef: `ots:${host}`,
      proofBase64: anchored.proof.toString("base64"),
      proofCalendar: anchored.calendar,
      anchoredAt: new Date(),
      failureNote: null,
    },
  });
  return serializeAnchor(updated, { includeProof: true });
}

/**
 * Build (or refresh) the manifest for a UTC day and obtain its OpenTimestamps
 * receipt. `day` defaults to yesterday UTC, the last complete day.
 */
export async function runDailyAnchor(prisma: PrismaClient, day?: Date) {
  const defaultDay = startOfUtcDay(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const target = day ? startOfUtcDay(day) : defaultDay;
  const anchored = await anchorDay(prisma, target);
  return stampAnchorManifest(prisma, anchored.id);
}

export async function listAnchorManifests(prisma: PrismaClient, limit = 60) {
  const rows = await prisma.nbAnchorManifest.findMany({
    orderBy: { anchorDate: "desc" },
    take: Math.min(Math.max(limit, 1), 120),
  });
  return rows.map((row) => serializeAnchor(row));
}

export async function getAnchorManifestByDate(prisma: PrismaClient, dateText: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText.trim());
  if (!match) {
    throw badRequest("Anchor date must be formatted as YYYY-MM-DD.");
  }
  const anchorDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const row = await prisma.nbAnchorManifest.findUnique({ where: { anchorDate } });
  if (!row) {
    throw notFound("No anchor manifest exists for that day yet.");
  }
  return serializeAnchor(row, { includeProof: true });
}

/**
 * Rebuild the day's Merkle tree and return an inclusion proof for one earning
 * event. Only hashes and the public daily root are returned - never the user
 * id or work reference that form the leaf preimage.
 */
export async function getEarningInclusionProof(prisma: PrismaClient, eventId: string) {
  const event = await prisma.nbEarningEvent.findUnique({
    where: { id: eventId },
    select: { id: true, createdAt: true },
  });
  if (!event) {
    throw notFound("Earning event not found.");
  }
  const from = startOfUtcDay(event.createdAt);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  const events = await prisma.nbEarningEvent.findMany({
    where: { createdAt: { gte: from, lt: to } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, userId: true, source: true, amountGrantedMinor: true, createdAt: true },
  });
  const index = events.findIndex((row) => row.id === eventId);
  if (index < 0) {
    throw notFound("Earning event not found in its UTC day.");
  }
  const hashes = events.map((row) => earningEventLeaf(row));
  const proof = merkleProof(hashes, index);
  const manifest = await prisma.nbAnchorManifest.findUnique({ where: { anchorDate: from } });
  const inclusionValid = verifyMerkleProof(proof);

  return {
    algorithm: proof.algorithm,
    eventId,
    anchorDate: from.toISOString().slice(0, 10),
    index: proof.index,
    treeSize: hashes.length,
    leafHash: proof.leafHash,
    siblings: proof.siblings,
    root: proof.root,
    expectedRoot: anchorRoot(hashes),
    inclusionValid,
    matchesAnchor: manifest ? manifest.root === proof.root : null,
    anchor: manifest ? serializeAnchor(manifest) : null,
    note: "leafHash is sha256(id:userId:source:amountMinor:createdAt). Anyone can recompute the root from leafHash and siblings.",
  };
}

/** Format a granted earning amount for API responses. */
export function formatAnchorAmount(amountMinor: bigint): string {
  return formatNb(amountMinor);
}

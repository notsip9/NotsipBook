const privilegedMessageMetadataKeys = new Set([
  "amountNotsip",
  "approvedById",
  "approvedUserId",
  "callId",
  "callStatus",
  "callType",
  "callerId",
  "deliveredTo",
  "direction",
  "endedAt",
  "eventType",
  "playedBy",
  "recipientId",
  "recipientUsername",
  "removedUserId",
  "senderId",
  "senderUsername",
  "startedAt",
  "transferReference",
]);

const allowedUserDisplayTypes = new Set(["contact", "location", "poll", "status_reply", "sticker"]);

export function sanitizeUserMessageMetadata(input: Record<string, unknown> | undefined) {
  if (!input) {
    return {};
  }

  const metadata: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (privilegedMessageMetadataKeys.has(key)) {
      continue;
    }

    metadata[key] = value;
  }

  if (typeof metadata.displayType === "string" && !allowedUserDisplayTypes.has(metadata.displayType)) {
    delete metadata.displayType;
  }

  if (Array.isArray(metadata.options)) {
    metadata.options = metadata.options
      .map((option) => (typeof option === "string" ? option.trim() : ""))
      .filter(Boolean)
      .slice(0, 8);
  }

  if (Array.isArray(metadata.waveform)) {
    metadata.waveform = metadata.waveform
      .map((sample) => (typeof sample === "number" && Number.isFinite(sample) ? Math.max(0, Math.min(1, sample)) : null))
      .filter((sample): sample is number => sample !== null)
      .slice(0, 120);
  }

  if (typeof metadata.durationSeconds === "number" && Number.isFinite(metadata.durationSeconds)) {
    metadata.durationSeconds = Math.max(0, Math.min(60 * 60, Math.round(metadata.durationSeconds)));
  } else {
    delete metadata.durationSeconds;
  }

  return metadata;
}

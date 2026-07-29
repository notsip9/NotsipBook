"use client";

import * as Sentry from "@sentry/nextjs";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { revalidateApiResourcesMatching } from "@/hooks/use-api-resource";
import { ApiError, apiFetch, isNetworkConnectionError } from "@/lib/api/client";
import {
  discardUploadedMedia,
  uploadMediaFileWithDetails,
} from "@/lib/api/upload-media";
import { applyImageAdjustmentsToFile } from "@/lib/media/editor";
import { getEffectiveFileType } from "@/lib/media/upload-policy";
import {
  readOfflineOutboxRecords,
  removeOfflineOutboxRecord,
  restoreOfflineFile,
  saveOfflineOutboxRecord,
  subscribeToOfflineOutbox,
  OFFLINE_CHAT_MESSAGE_SENT_EVENT,
  OFFLINE_CHAT_REACTION_SENT_EVENT,
  type OfflineOutboxRecord,
  type OfflineUploadedMedia,
} from "@/lib/offline/outbox";

const OFFLINE_FLUSH_MESSAGE = "NB_FLUSH_OFFLINE_OUTBOX";

function emitWindowEvent(name: string, detail: unknown) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function getUploadedMedia(record: OfflineOutboxRecord, fileIndex: number) {
  return record.uploadedMedia.find((media) => media.fileIndex === fileIndex) ?? null;
}

async function cleanupUploadedMedia(record: OfflineOutboxRecord) {
  await Promise.allSettled(record.uploadedMedia.map((media) => discardUploadedMedia(media.id)));
}

export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  const { authenticated, user } = useAuth();
  const flushingRef = useRef(false);

  const flushOutbox = useCallback(async () => {
    if (!authenticated || !user?.id || flushingRef.current || !navigator.onLine) {
      return;
    }

    flushingRef.current = true;
    try {
      const records = await readOfflineOutboxRecords(user.id);
      for (const record of records) {
        let currentRecord = record;
        try {
          if (record.kind === "CHAT_REACTION") {
            const payload = await apiFetch(`/messages/${record.payload.messageId}/react`, {
              method: "POST",
              body: {
                emoji: record.payload.emoji,
                active: record.payload.active,
              },
            });
            await removeOfflineOutboxRecord(record.id);
            emitWindowEvent(OFFLINE_CHAT_REACTION_SENT_EVENT, {
              messageId: record.payload.messageId,
              payload,
            });
            continue;
          }

          if (record.kind === "CHAT_TEXT") {
            const payload = await apiFetch<{ message: unknown }>("/messages", {
              method: "POST",
              body: {
                chatId: record.payload.chatId,
                clientRequestId: record.payload.tempId,
                type: "TEXT",
                content: record.payload.content,
                replyToId: record.payload.replyToId ?? undefined,
                expiresAt: record.payload.expiresAt ?? undefined,
              },
            });
            await removeOfflineOutboxRecord(record.id);
            emitWindowEvent(OFFLINE_CHAT_MESSAGE_SENT_EVENT, {
              chatId: record.payload.chatId,
              tempId: record.payload.tempId,
              message: payload.message,
            });
            continue;
          }

          const uploadedMedia: OfflineUploadedMedia[] = [...record.uploadedMedia];

          for (const [fileIndex, storedFile] of record.files.entries()) {
            if (getUploadedMedia(currentRecord, fileIndex)) {
              continue;
            }

            let file = restoreOfflineFile(storedFile);
            if (
              (record.kind === "POST" || record.kind === "STATUS") &&
              getEffectiveFileType(file).startsWith("image/")
            ) {
              file = await applyImageAdjustmentsToFile(file, record.payload.adjustments);
            }

            const purpose = record.kind === "CHAT_ATTACHMENT"
              ? "CHAT"
              : record.kind === "POST"
                ? "POST"
                : "UPDATE";
            const uploaded = await uploadMediaFileWithDetails(file, purpose, {
              failureMessage:
                record.kind === "CHAT_ATTACHMENT" && record.payload.messageType === "AUDIO" && record.payload.metadata.voiceMessage
                  ? "Couldn't send the voice message. Tap to retry."
                  : undefined,
            });
            const fileType = getEffectiveFileType(file);
            uploadedMedia.push({
              fileIndex,
              id: uploaded.id,
              url: uploaded.url,
              type: fileType.startsWith("video/")
                ? "VIDEO"
                : fileType.startsWith("audio/")
                  ? "AUDIO"
                  : fileType.startsWith("image/")
                    ? "IMAGE"
                    : "DOCUMENT",
            });
            currentRecord = {
              ...currentRecord,
              uploadedMedia,
            };
            await saveOfflineOutboxRecord(currentRecord);
          }

          if (currentRecord.kind === "CHAT_ATTACHMENT") {
            const media = currentRecord.uploadedMedia[0];
            if (!media) {
              throw new Error("Queued attachment upload did not produce media.");
            }

            const payload = await apiFetch<{ message: unknown }>("/messages", {
              method: "POST",
              body: {
                chatId: currentRecord.payload.chatId,
                clientRequestId: currentRecord.payload.tempId,
                type: currentRecord.payload.messageType,
                content: currentRecord.payload.caption ?? undefined,
                mediaUrl: media.url,
                replyToId: currentRecord.payload.replyToId ?? undefined,
                expiresAt: currentRecord.payload.expiresAt ?? undefined,
                metadata: currentRecord.payload.metadata,
              },
            });
            await removeOfflineOutboxRecord(currentRecord.id);
            emitWindowEvent(OFFLINE_CHAT_MESSAGE_SENT_EVENT, {
              chatId: currentRecord.payload.chatId,
              tempId: currentRecord.payload.tempId,
              message: payload.message,
            });
            continue;
          }

          if (currentRecord.kind === "POST") {
            const media = currentRecord.uploadedMedia
              .sort((left, right) => left.fileIndex - right.fileIndex)
              .map((item) => ({
                url: item.url,
                type: item.type,
              }));
            await apiFetch("/posts", {
              method: "POST",
              body: {
                caption: currentRecord.payload.caption,
                clientRequestId: currentRecord.id,
                visibility: currentRecord.payload.visibility,
                media,
                mediaUrl: media[0]?.url,
                mediaType: media[0]?.type ?? "TEXT",
              },
            });
            await removeOfflineOutboxRecord(currentRecord.id);
            await revalidateApiResourcesMatching((path) => path.startsWith("/posts/feed"));
            toast.success("Queued post published.");
            continue;
          }

          if (currentRecord.kind !== "STATUS") {
            throw new Error("Unsupported queued item.");
          }

          const media = currentRecord.uploadedMedia[0];
          if (!media) {
            throw new Error("Queued status upload did not produce media.");
          }
          await apiFetch("/updates", {
            method: "POST",
            body: {
              mediaUrl: media.url,
              clientRequestId: currentRecord.id,
              caption: currentRecord.payload.caption ?? undefined,
              visibility: currentRecord.payload.visibility,
            },
          });
          await removeOfflineOutboxRecord(currentRecord.id);
          await revalidateApiResourcesMatching((path) => path.startsWith("/updates/feed"));
          toast.success("Queued status posted.");
        } catch (error) {
          if (isNetworkConnectionError(error) || (error instanceof ApiError && error.status >= 500)) {
            await saveOfflineOutboxRecord({
              ...currentRecord,
              attempts: currentRecord.attempts + 1,
              lastError: "Waiting for a stable connection.",
            });
            return;
          }

          await cleanupUploadedMedia(currentRecord);
          await removeOfflineOutboxRecord(currentRecord.id);
          Sentry.captureException(error, {
            tags: {
              feature: "offline-outbox",
              outbox_kind: record.kind,
            },
            extra: {
              outboxId: record.id,
              attempts: record.attempts,
            },
          });
          toast.error("A queued item couldn't be sent. Please try it again.");
        }
      }
    } catch (error) {
      Sentry.captureException(error, {
        tags: {
          feature: "offline-outbox-read",
        },
      });
    } finally {
      flushingRef.current = false;
    }
  }, [authenticated, user?.id]);

  useEffect(() => {
    void flushOutbox();
    return subscribeToOfflineOutbox(() => {
      void flushOutbox();
    });
  }, [flushOutbox]);

  useEffect(() => {
    const handleOnline = () => void flushOutbox();
    const handleFocus = () => void flushOutbox();
    const handleServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === OFFLINE_FLUSH_MESSAGE) {
        void flushOutbox();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleFocus);
    navigator.serviceWorker?.addEventListener("message", handleServiceWorkerMessage);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleFocus);
      navigator.serviceWorker?.removeEventListener("message", handleServiceWorkerMessage);
    };
  }, [flushOutbox]);

  return children;
}

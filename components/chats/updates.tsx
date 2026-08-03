"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Download, Eye, ImageIcon, Link2, LoaderCircle, MoreVertical, PenSquare, Play, Plus, Search, SendHorizontal, Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useApiResource } from "@/hooks/use-api-resource";
import { apiFetch, isNetworkConnectionError } from "@/lib/api/client";
import { resolveMediaAccessUrl } from "@/lib/api/media-access";
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import {
  discardUploadedMedia,
  getMediaUploadStageLabel,
  uploadMediaFileWithDetails,
} from "@/lib/api/upload-media";
import { warmMediaCacheBatch } from "@/lib/media/cache";
import {
  canRunBackgroundRefresh,
  getAdaptiveBackgroundRefreshInterval,
  subscribeToBackgroundRefreshResume,
} from "@/lib/performance/background-refresh";
import {
  applyImageAdjustmentsToFile,
  buildImageFilter,
  DEFAULT_IMAGE_ADJUSTMENTS,
  getVideoDuration,
  type ImageAdjustments,
} from "@/lib/media/editor";
import {
  describeUploadPolicy,
  getEffectiveFileType,
  validateUploadBasics,
  validateVideoDurationForPurpose,
} from "@/lib/media/upload-policy";
import {
  createOfflineOutboxId,
  saveOfflineOutboxRecord,
  storeOfflineFile,
} from "@/lib/offline/outbox";
import { useAuth } from "@/components/providers/auth-provider";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { usePlatformRuntime } from "@/components/providers/platform-runtime-provider";
import { AdaptiveVideo } from "@/components/media/adaptive-video";

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";
const UPDATES_REFRESH_INTERVAL_MS = 180000;
const MUTED_KEY = "nb:updates:muted";
const STATUS_AUDIO_MUTED_KEY = "nb:updates:viewer-audio-muted";
const TEXT_STATUS_COLORS = ["#0f766e", "#1d4ed8", "#b45309", "#7c3aed", "#be123c"];
const STATUS_TEXT_MAX_LENGTH = 500;
const MAX_STATUS_BATCH_ITEMS = 10;
const QUICK_REACTIONS = ["😍", "🔥", "😂", "👏", "🙏"];

type UpdateItem = {
  id: string;
  mediaUrl: string;
  thumbnailUrl: string | null;
  mediaType?: "IMAGE" | "VIDEO";
  caption: string | null;
  visibility: "PUBLIC" | "FRIENDS_ONLY" | "PRIVATE";
  createdAt: string;
  viewed: boolean;
  viewsCount: number;
  user: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
};

type UpdateGroup = {
  userId: string;
  user: UpdateItem["user"];
  items: UpdateItem[];
  unseenCount: number;
  preview: UpdateItem;
};

type ChannelItem = {
  id: string;
  name: string;
  description: string | null;
  coverImage: string | null;
  memberCount: number;
  groupCount: number;
  viewerIsAdmin?: boolean;
};

type StatusDraftItem = {
  id: string;
  file: File;
};

function isVideoUrl(url: string) {
  return /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i.test(url);
}

function isVideoUpdate(update: Pick<UpdateItem, "mediaType" | "mediaUrl">) {
  return update.mediaType === "VIDEO" || isVideoUrl(update.mediaUrl);
}

function formatStamp(value: string) {
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function buildGroups(items: UpdateItem[]) {
  const grouped = new Map<string, UpdateGroup>();
  for (const item of items) {
    const current = grouped.get(item.user.id);
    if (current) {
      current.items.push(item);
      current.unseenCount += item.viewed ? 0 : 1;
      if (+new Date(item.createdAt) > +new Date(current.preview.createdAt)) {
        current.preview = item;
      }
      continue;
    }
    grouped.set(item.user.id, {
      userId: item.user.id,
      user: item.user,
      items: [item],
      unseenCount: item.viewed ? 0 : 1,
      preview: item,
    });
  }
  return Array.from(grouped.values())
    .map((group) => ({ ...group, items: [...group.items].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt)) }))
    .sort((a, b) => +new Date(b.preview.createdAt) - +new Date(a.preview.createdAt));
}

async function createTextStatusFile(text: string, color: string) {
  const fontSize = text.length > 300 ? 42 : text.length > 180 ? 52 : text.length > 90 ? 62 : 72;
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Unable to prepare the text status.");
  }

  const maxWidth = 920;
  const lineHeight = fontSize * 1.2;
  context.font = `700 ${fontSize}px Arial, sans-serif`;
  const lines: string[] = [];

  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let currentLine = "";
    for (const word of words) {
      if (context.measureText(word).width > maxWidth) {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = "";
        }

        let chunk = "";
        for (const character of word) {
          const candidate = `${chunk}${character}`;
          if (context.measureText(candidate).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = character;
          } else {
            chunk = candidate;
          }
        }
        currentLine = chunk;
        continue;
      }

      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (context.measureText(candidate).width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = candidate;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "white";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const firstLineY = canvas.height / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => {
    context.fillText(line, canvas.width / 2, firstLineY + index * lineHeight, maxWidth);
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) {
        resolve(value);
      } else {
        reject(new Error("Unable to encode the text status."));
      }
    }, "image/png");
  });

  return new File([blob], `status-${Date.now()}.png`, { type: "image/png" });
}

function createStatusDraftItem(file: File): StatusDraftItem {
  const randomPart = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  return {
    id: `${file.name}-${file.size}-${file.lastModified}-${randomPart}`,
    file,
  };
}

export function Updates() {
  const { user } = useAuth();
  const { focusCommunity } = useAppShell();
  const { isFeatureEnabled } = usePlatformRuntime();
  const statusesEnabled = isFeatureEnabled("social.statuses");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const viewerVideoRef = useRef<HTMLVideoElement | null>(null);
  const { data, refresh, setData } = useApiResource<{ items: UpdateItem[] }>("/updates/feed?limit=200");
  const { data: channelsData } = useApiResource<{ items: ChannelItem[] }>("/communities?limit=200");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [mutedIds, setMutedIds] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createItems, setCreateItems] = useState<StatusDraftItem[]>([]);
  const [activeCreateItemId, setActiveCreateItemId] = useState<string | null>(null);
  const [createPreviewUrls, setCreatePreviewUrls] = useState<Record<string, string>>({});
  const [createEditorTab, setCreateEditorTab] = useState<"preview" | "edit" | "publish">("preview");
  const [createCaption, setCreateCaption] = useState("");
  const [createVisibility, setCreateVisibility] = useState<UpdateItem["visibility"]>("FRIENDS_ONLY");
  const [createAdjustments, setCreateAdjustments] = useState<ImageAdjustments>(DEFAULT_IMAGE_ADJUSTMENTS);
  const [createProgress, setCreateProgress] = useState(0);
  const [createUploadStage, setCreateUploadStage] = useState("");
  const [textStatusOpen, setTextStatusOpen] = useState(false);
  const [textStatusValue, setTextStatusValue] = useState("");
  const [textStatusColor, setTextStatusColor] = useState(TEXT_STATUS_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerGroupIndex, setViewerGroupIndex] = useState(0);
  const [viewerItemIndex, setViewerItemIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [viewerVideoMuted, setViewerVideoMuted] = useState(true);
  const [viewersUpdateId, setViewersUpdateId] = useState<string | null>(null);
  const { data: viewersData, refresh: refreshViewers } = useApiResource<{ items: Array<{ viewedAt: string; viewer: { id: string; username: string; profilePictureUrl: string | null } }> }>(
    `/updates/${viewersUpdateId ?? EMPTY_UUID}/views`,
    { enabled: Boolean(viewersUpdateId) },
  );

  useEffect(() => {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(MUTED_KEY);
    if (!raw) return;
    try {
      setMutedIds(JSON.parse(raw) as string[]);
    } catch {
      setMutedIds([]);
    }
  }, []);

  useEffect(() => {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(STATUS_AUDIO_MUTED_KEY);
    if (!raw) {
      return;
    }

    setViewerVideoMuted(raw !== "false");
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(MUTED_KEY, JSON.stringify(mutedIds));
    }
  }, [mutedIds]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STATUS_AUDIO_MUTED_KEY, String(viewerVideoMuted));
    }
  }, [viewerVideoMuted]);

  useEffect(() => {
    const urls = Object.fromEntries(createItems.map((item) => [item.id, URL.createObjectURL(item.file)]));
    setCreatePreviewUrls(urls);

    return () => {
      Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [createItems]);

  const createFilter = useMemo(() => buildImageFilter(createAdjustments), [createAdjustments]);
  const activeCreateItem = useMemo(
    () => createItems.find((item) => item.id === activeCreateItemId) ?? createItems[0] ?? null,
    [activeCreateItemId, createItems],
  );
  const createFile = activeCreateItem?.file ?? null;
  const createPreview = activeCreateItem ? createPreviewUrls[activeCreateItem.id] ?? null : null;

  const groups = useMemo(() => buildGroups(data?.items ?? []), [data?.items]);
  const filtered = groups.filter((group) => {
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return group.user.username.toLowerCase().includes(needle) || group.items.some((item) => (item.caption ?? "").toLowerCase().includes(needle));
  });
  const myGroup = filtered.find((group) => group.userId === user?.id) ?? null;
  const mutedGroups = filtered.filter((group) => group.userId !== user?.id && mutedIds.includes(group.userId));
  const activeGroups = filtered.filter((group) => group.userId !== user?.id && !mutedIds.includes(group.userId));
  const recentGroups = activeGroups.filter((group) => group.unseenCount > 0);
  const viewedGroups = activeGroups.filter((group) => group.unseenCount === 0);
  const statusRailGroups = useMemo(
    () => [...recentGroups, ...viewedGroups, ...mutedGroups],
    [mutedGroups, recentGroups, viewedGroups],
  );
  const viewerGroups = useMemo(
    () => (myGroup ? [myGroup, ...recentGroups, ...viewedGroups, ...mutedGroups] : [...recentGroups, ...viewedGroups, ...mutedGroups]),
    [mutedGroups, myGroup, recentGroups, viewedGroups],
  );
  const currentGroup = viewerGroups[viewerGroupIndex] ?? null;
  const currentItem = currentGroup?.items[viewerItemIndex] ?? null;
  const resolvedCurrentMediaUrl = useMediaAccessUrl(currentItem?.mediaUrl);
  const resolvedCurrentThumbnailUrl = useMediaAccessUrl(currentItem?.thumbnailUrl);
  const viewingOwn = currentItem?.user.id === user?.id;
  const filteredChannels = (channelsData?.items ?? []).filter((item) => {
    if (!query.trim()) {
      return true;
    }

    const needle = query.trim().toLowerCase();
    return item.name.toLowerCase().includes(needle) || (item.description ?? "").toLowerCase().includes(needle);
  });

  useEffect(() => {
    warmMediaCacheBatch(statusRailGroups.slice(0, 12).map((group) => group.preview.mediaUrl));
  }, [statusRailGroups]);

  useEffect(() => {
    if (!viewerOpen) {
      return;
    }

    warmMediaCacheBatch([
      currentItem?.mediaUrl,
      currentGroup?.items[viewerItemIndex + 1]?.mediaUrl,
      viewerGroups[viewerGroupIndex + 1]?.items[0]?.mediaUrl,
    ]);
  }, [currentGroup?.items, currentItem?.mediaUrl, viewerGroupIndex, viewerGroups, viewerItemIndex, viewerOpen]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!canRunBackgroundRefresh()) {
        return;
      }

      void refresh();
    }, getAdaptiveBackgroundRefreshInterval(UPDATES_REFRESH_INTERVAL_MS));
    const unsubscribeResumeRefresh = subscribeToBackgroundRefreshResume(refresh);

    return () => {
      window.clearInterval(intervalId);
      unsubscribeResumeRefresh();
    };
  }, [refresh]);

  useEffect(() => {
    if (!viewerOpen || !currentItem || currentItem.viewed || currentItem.user.id === user?.id) return;
    setData((current) =>
      current
        ? {
            items: current.items.map((item) =>
              item.id === currentItem.id
                ? {
                    ...item,
                    viewed: true,
                    viewsCount: item.viewsCount,
                  }
                : item,
            ),
          }
        : current,
    );
    void apiFetch("/updates/view", { method: "POST", body: { updateId: currentItem.id } }).catch(() => undefined);
  }, [currentItem, setData, user?.id, viewerOpen]);

  useEffect(() => {
    if (!viewerOpen || !currentItem || paused) return;
    setProgress(0);
    if (isVideoUpdate(currentItem)) {
      return;
    }

    const duration = 6000;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const next = Math.min(100, ((Date.now() - startedAt) / duration) * 100);
      setProgress(next);
      if (next >= 100) {
        window.clearInterval(timer);
        if (viewerItemIndex < (currentGroup?.items.length ?? 0) - 1) {
          setViewerItemIndex((current) => current + 1);
        } else if (viewerGroupIndex < viewerGroups.length - 1) {
          setViewerGroupIndex((current) => current + 1);
          setViewerItemIndex(0);
        } else {
          setViewerOpen(false);
        }
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [currentGroup?.items.length, currentItem, paused, viewerGroupIndex, viewerGroups.length, viewerItemIndex, viewerOpen]);

  useEffect(() => {
    const video = viewerVideoRef.current;
    if (!video || !viewerOpen || !currentItem || !isVideoUpdate(currentItem)) {
      return;
    }

    if (paused) {
      video.pause();
      return;
    }

    void video.play().catch(() => undefined);
  }, [currentItem, paused, viewerOpen]);

  function openViewer(group: UpdateGroup, itemIndex = 0) {
    const index = viewerGroups.findIndex((entry) => entry.userId === group.userId);
    if (index < 0) return;
    setViewerGroupIndex(index);
    setViewerItemIndex(itemIndex);
    setViewerOpen(true);
  }

  function handlePrevious() {
    if (!currentGroup) return;
    if (viewerItemIndex > 0) return setViewerItemIndex((current) => current - 1);
    if (viewerGroupIndex > 0) {
      const prev = viewerGroups[viewerGroupIndex - 1];
      setViewerGroupIndex((current) => current - 1);
      setViewerItemIndex(Math.max((prev?.items.length ?? 1) - 1, 0));
      return;
    }
    setViewerOpen(false);
  }

  function handleNext() {
    if (!currentGroup) return;
    if (viewerItemIndex < currentGroup.items.length - 1) return setViewerItemIndex((current) => current + 1);
    if (viewerGroupIndex < viewerGroups.length - 1) {
      setViewerGroupIndex((current) => current + 1);
      setViewerItemIndex(0);
      return;
    }
    setViewerOpen(false);
  }

  function toggleMuted(userId: string) {
    setMutedIds((current) => (current.includes(userId) ? current.filter((entry) => entry !== userId) : [...current, userId]));
  }

  function resetCreateComposer() {
    setCreateItems([]);
    setActiveCreateItemId(null);
    setCreateCaption("");
    setCreateVisibility("FRIENDS_ONLY");
    setCreateAdjustments(DEFAULT_IMAGE_ADJUSTMENTS);
    setCreateEditorTab("preview");
    setCreateProgress(0);
    setCreateUploadStage("");
  }

  async function prepareStatusFiles(fileList?: FileList | File[] | null) {
    if (!statusesEnabled) {
      toast.error("Status publishing is temporarily unavailable.");
      return;
    }

    const selectedFiles = Array.from(fileList ?? []).slice(0, MAX_STATUS_BATCH_ITEMS);
    if (selectedFiles.length === 0) return;

    if ((fileList?.length ?? 0) > MAX_STATUS_BATCH_ITEMS) {
      toast.info(`Status batches are limited to ${MAX_STATUS_BATCH_ITEMS} items so uploads stay reliable.`);
    }

    const accepted: File[] = [];
    for (const file of selectedFiles) {
      try {
        validateUploadBasics(file, "UPDATE");
        const fileType = getEffectiveFileType(file);
        if (fileType.startsWith("video/")) {
          const duration = await getVideoDuration(file).catch(() => null);
          if (typeof duration === "number" && duration > 0) {
            validateVideoDurationForPurpose(duration, "UPDATE");
          } else {
            toast.info("This video could not be preview-checked here. NotsipBook will verify it during upload.");
          }
        }
        accepted.push(file);
      } catch (error) {
        toast.error(`${file.name}: ${getUserFacingErrorMessage(error, "This file cannot be used as a status.")}`);
      }
    }

    if (accepted.length === 0) {
      return;
    }

    const nextItems = accepted.map(createStatusDraftItem);
    setCreateItems(nextItems);
    setActiveCreateItemId(nextItems[0]?.id ?? null);
    setCreateAdjustments(DEFAULT_IMAGE_ADJUSTMENTS);
    setCreateEditorTab(getEffectiveFileType(nextItems[0]!.file).startsWith("image/") ? "preview" : "publish");
    setCreateOpen(true);
  }

  async function prepareStatus(file?: File | null) {
    if (!file) return;
    await prepareStatusFiles([file]);
  }

  function removeStatusDraftItem(itemId: string) {
    const next = createItems.filter((item) => item.id !== itemId);
    setCreateItems(next);
    if (activeCreateItemId === itemId) {
      setActiveCreateItemId(next[0]?.id ?? null);
    }
  }

  function moveStatusDraftItem(itemId: string, direction: -1 | 1) {
    setCreateItems((current) => {
      const index = current.findIndex((item) => item.id === itemId);
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || targetIndex >= current.length) {
        return current;
      }

      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(targetIndex, 0, item!);
      return next;
    });
  }

  async function postStatus() {
    if (!statusesEnabled) {
      toast.error("Status publishing is temporarily unavailable.");
      return;
    }

    if (createItems.length === 0) return;
    setSaving(true);
    setCreateProgress(8);
    setCreateUploadStage("Preparing status upload...");
    try {
      const publishedUpdates: UpdateItem[] = [];
      const failedItems: StatusDraftItem[] = [];
      const failures: string[] = [];
      let queuedCount = 0;

      for (const [index, item] of createItems.entries()) {
        setActiveCreateItemId(item.id);
        const baseProgress = (index / createItems.length) * 100;
        const itemWeight = 100 / createItems.length;
        const setItemProgress = (value: number) => setCreateProgress(Math.min(99, baseProgress + itemWeight * value));
        let uploadedMediaId: string | null = null;
        let uploadedMediaUrl: string | null = null;
        let statusPublished = false;
        const clientRequestId = createOfflineOutboxId("status");

        try {
          let uploadFile = item.file;
          const fileType = getEffectiveFileType(item.file);
          setCreateUploadStage(`Preparing status ${index + 1}/${createItems.length}...`);
          setItemProgress(0.12);

          if (fileType.startsWith("image/")) {
            uploadFile = await applyImageAdjustmentsToFile(item.file, createAdjustments);
          }

          setItemProgress(0.35);
          const uploadedMedia = await uploadMediaFileWithDetails(uploadFile, "UPDATE", {
            onStage: (stage) => {
              setCreateUploadStage(`${getMediaUploadStageLabel(stage)} (${index + 1}/${createItems.length})`);
              if (stage === "uploading") setItemProgress(0.5);
              if (stage === "processing") setItemProgress(0.72);
              if (stage === "ready") setItemProgress(0.82);
            },
          });
          uploadedMediaId = uploadedMedia.id;
          uploadedMediaUrl = uploadedMedia.url;

          setCreateUploadStage(`Publishing status ${index + 1}/${createItems.length}...`);
          setItemProgress(0.88);
          const payload = await apiFetch<{ update: UpdateItem }>("/updates", {
            method: "POST",
            body: {
              mediaUrl: uploadedMedia.url,
              caption: createCaption || undefined,
              visibility: createVisibility,
              clientRequestId,
            },
          });
          statusPublished = true;
          publishedUpdates.push(payload.update);
          setItemProgress(1);
        } catch (error) {
          if (isNetworkConnectionError(error) && user?.id) {
            try {
              const queuedItems = createItems.slice(index);
              for (const [queuedOffset, queuedItem] of queuedItems.entries()) {
                const queuedFileType = getEffectiveFileType(queuedItem.file);
                await saveOfflineOutboxRecord({
                  id: queuedOffset === 0 ? clientRequestId : createOfflineOutboxId("status"),
                  kind: "STATUS",
                  userId: user.id,
                  payload: {
                    caption: createCaption || null,
                    visibility: createVisibility,
                    adjustments: createAdjustments,
                  },
                  files: [storeOfflineFile(queuedItem.file)],
                  uploadedMedia:
                    queuedOffset === 0 && uploadedMediaId && uploadedMediaUrl
                      ? [
                          {
                            fileIndex: 0,
                            id: uploadedMediaId,
                            url: uploadedMediaUrl,
                            type: queuedFileType.startsWith("video/") ? "VIDEO" : "IMAGE",
                          },
                        ]
                      : [],
                  createdAt: new Date().toISOString(),
                  attempts: 0,
                  lastError: null,
                });
              }
              queuedCount += queuedItems.length;
              break;
            } catch (queueError) {
              Sentry.captureException(queueError, {
                tags: {
                  feature: "status-offline-queue",
                },
              });
            }
          }

          if (uploadedMediaId && !statusPublished) {
            await discardUploadedMedia(uploadedMediaId).catch((cleanupError) => {
              Sentry.captureException(cleanupError, {
                tags: {
                  feature: "status-publish-cleanup",
                },
              });
            });
          }
          Sentry.captureException(error, {
            tags: {
              feature: "status-publish",
              status_batch_index: String(index),
            },
          });
          failedItems.push(item);
          failures.push("Couldn't post this status. Check your connection and try again.");
          if (isNetworkConnectionError(error)) {
            failedItems.push(...createItems.slice(index + 1));
            break;
          }
        }
      }

      if (publishedUpdates.length > 0) {
        setData((current) => ({
          items: [
            ...publishedUpdates,
            ...(current?.items ?? []).filter((item) => !publishedUpdates.some((published) => published.id === item.id)),
          ].sort((left, right) => +new Date(right.createdAt) - +new Date(left.createdAt)),
        }));
      }

      setCreateProgress(100);
      if (failures.length > 0) {
        setCreateItems(failedItems);
        setActiveCreateItemId(failedItems[0]?.id ?? null);
        setCreateUploadStage(`${failures.length} item${failures.length === 1 ? "" : "s"} need retry.`);
        toast.error(failures[0]!);
      } else if (queuedCount > 0) {
        setCreateOpen(false);
        resetCreateComposer();
        toast(`${queuedCount === 1 ? "Status" : `${queuedCount} statuses`} queued. ${
          queuedCount === 1 ? "It" : "They"
        } will post when the connection comes back.`);
      } else {
        setCreateOpen(false);
        resetCreateComposer();
        toast.success(createItems.length === 1 ? "Status posted." : `${createItems.length} statuses posted.`);
        await refresh();
      }
    } catch (error) {
      Sentry.captureException(error, {
        tags: {
          feature: "status-publish",
        },
      });
      toast.error("Couldn't post this status. Check your connection and try again.");
    } finally {
      setSaving(false);
      setTimeout(() => setCreateProgress(0), 200);
    }
  }

  function createTextStatus() {
    if (!statusesEnabled) {
      toast.error("Status publishing is temporarily unavailable.");
      return;
    }

    setTextStatusValue("");
    setTextStatusColor(TEXT_STATUS_COLORS[0]);
    setTextStatusOpen(true);
  }

  async function handleCreateTextStatus() {
    if (!textStatusValue.trim()) {
      toast("Write something for your text status first.");
      return;
    }

    const safeText = textStatusValue.trim().slice(0, STATUS_TEXT_MAX_LENGTH);
    await prepareStatus(await createTextStatusFile(safeText, textStatusColor));
    setCreateCaption(safeText);
    setTextStatusOpen(false);
  }

  async function sendReply(message: string) {
    if (!currentItem || !message.trim()) return;
    try {
      const chat = await apiFetch<{ chat: { id: string } }>("/chats/create", {
        method: "POST",
        body: { type: "PRIVATE", memberIds: [currentItem.user.id] },
      });
      await apiFetch("/messages", {
        method: "POST",
        body: {
          chatId: chat.chat.id,
          type: "TEXT",
          content: message.trim(),
          metadata: {
            displayType: "status_reply",
            statusId: currentItem.id,
            statusPreviewUrl: currentItem.mediaUrl,
            statusUsername: currentItem.user.username,
          },
        },
      });
      setReplyDraft("");
      toast.success("Reply sent.");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to reply to this status."));
    }
  }

  async function deleteStatus() {
    if (!currentItem || !viewingOwn) return;
    await apiFetch(`/updates/${currentItem.id}`, { method: "DELETE" });
    setData((current) =>
      current
        ? {
            items: current.items.filter((item) => item.id !== currentItem.id),
          }
        : current,
    );
    toast.success("Status deleted.");
    setViewerOpen(false);
    setViewersUpdateId(null);
    await refresh();
  }

  return (
    <div className="relative flex-1 overflow-y-auto bg-background">
      <div className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="text-[1.8rem] font-semibold tracking-tight">Updates</div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => setSearchOpen((open) => !open)}><Search className="h-5 w-5" /></Button>
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => toast("Use the story viewer to mute updates or inspect viewers.")}><MoreVertical className="h-5 w-5" /></Button>
          </div>
        </div>
        {searchOpen ? (
          <div className="px-4 pb-3">
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search statuses or channels" />
          </div>
        ) : null}
      </div>

      <div className="space-y-8 px-4 pb-32 pt-5">
        <section className="space-y-3">
          <div className="text-[1.25rem] font-semibold tracking-tight">Status</div>
          {!statusesEnabled ? (
            <div className="border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
              Status publishing is temporarily unavailable. Existing statuses remain viewable.
            </div>
          ) : null}
          <div className="flex gap-3 overflow-x-auto pb-1">
            <button
              className="flex min-h-[11rem] min-w-[7.75rem] flex-col justify-between rounded-[2rem] border bg-card px-4 py-4 text-left shadow-sm"
              onClick={() => {
                if (myGroup) {
                  openViewer(myGroup);
                  return;
                }
                if (!statusesEnabled) {
                  toast.error("Status publishing is temporarily unavailable.");
                  return;
                }
                inputRef.current?.click();
              }}
            >
              <div className="relative">
                <Avatar className="h-16 w-16 border border-border/70">
                  <AvatarImage src={user?.profilePictureUrl ?? undefined} />
                  <AvatarFallback>{user?.username?.slice(0, 2).toUpperCase() ?? "ME"}</AvatarFallback>
                </Avatar>
                <div className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                  <Plus className="h-4 w-4" />
                </div>
              </div>
              <div>
                <div className="text-[1.05rem] font-semibold leading-tight">{myGroup ? "My status" : "Add status"}</div>
                <div className="mt-2 text-xs text-muted-foreground">
                  {myGroup ? `${myGroup.items.length} updates` : "Photo, video, or text"}
                </div>
              </div>
            </button>

            {statusRailGroups.map((group) => {
              const previewIsVideo = isVideoUpdate(group.preview);
              return (
                <button
                  key={group.userId}
                  className="relative min-h-[11rem] min-w-[7.75rem] overflow-hidden rounded-[2rem] border bg-card text-left shadow-sm"
                  onClick={() => openViewer(group)}
                >
                  <div className="absolute inset-0">
                    {previewIsVideo ? (
                      <div className="relative h-full w-full">
                        {group.preview.thumbnailUrl ? (
                          <img src={resolveMediaAccessUrl(group.preview.thumbnailUrl)} alt={group.user.username} className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full bg-gradient-to-br from-slate-700 via-slate-900 to-black" />
                        )}
                        <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                          <div className="rounded-full bg-black/45 p-2 text-white">
                            <Play className="h-4 w-4" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <img src={resolveMediaAccessUrl(group.preview.mediaUrl)} alt={group.user.username} className="h-full w-full object-cover" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/10" />
                  </div>

                  <div className="relative flex h-full flex-col justify-between p-3">
                    <div className={group.unseenCount > 0 ? "rounded-full bg-emerald-400 p-[2px] shadow-sm" : "rounded-full bg-white/35 p-[2px]"}>
                      <Avatar className="h-11 w-11 border-2 border-background/90">
                        <AvatarImage src={group.user.profilePictureUrl ?? undefined} />
                        <AvatarFallback>{group.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                    </div>
                    <div>
                      <div className="line-clamp-2 text-[1.05rem] font-semibold leading-tight text-white">{group.user.username}</div>
                      <div className="mt-1 text-xs text-white/75">
                        {group.unseenCount > 0 ? `${Math.min(group.unseenCount, 99)} new` : formatStamp(group.preview.createdAt)}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="text-[1.25rem] font-semibold tracking-tight">Channels</div>
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full px-4"
              onClick={() => {
                if (filteredChannels[0]) {
                  focusCommunity(filteredChannels[0].id);
                  return;
                }

                toast("No channel-style communities are available yet.");
              }}
            >
              Explore
            </Button>
          </div>

          <div className="space-y-1">
            {filteredChannels.map((channel) => (
              <button
                key={channel.id}
                className="flex w-full items-center gap-3 rounded-[1.75rem] px-1 py-3 text-left transition-colors hover:bg-muted/40"
                onClick={() => focusCommunity(channel.id)}
              >
                <Avatar className="h-14 w-14 border border-border/60">
                  {channel.coverImage ? <AvatarImage src={channel.coverImage} /> : null}
                  <AvatarFallback className="bg-primary text-base font-semibold text-primary-foreground">
                    {channel.name
                      .split(" ")
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join("")
                      .toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[1.05rem] font-semibold">{channel.name}</div>
                  <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                    {channel.coverImage ? <ImageIcon className="h-4 w-4 flex-shrink-0" /> : <Link2 className="h-4 w-4 flex-shrink-0" />}
                    <span className="truncate">
                      {channel.description?.trim() || `${channel.groupCount} groups · ${channel.memberCount.toLocaleString()} members`}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <div className="text-xs font-medium text-emerald-500">
                    {channel.groupCount} groups
                  </div>
                  <span className="rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-black">
                    {channel.memberCount.toLocaleString()}
                  </span>
                </div>
              </button>
            ))}

            {filteredChannels.length === 0 ? (
              <div className="rounded-[1.75rem] border bg-card px-4 py-6 text-sm text-muted-foreground shadow-sm">
                No channels match your current search.
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <div className="pointer-events-none fixed bottom-20 right-4 z-20 flex flex-col items-end gap-3">
        <Button variant="secondary" className="pointer-events-auto h-12 w-12 rounded-full shadow-lg" onClick={() => void createTextStatus()} disabled={!statusesEnabled}><PenSquare className="h-5 w-5" /></Button>
        <Button className="pointer-events-auto h-14 w-14 rounded-full shadow-lg" onClick={() => inputRef.current?.click()} disabled={!statusesEnabled}><Camera className="h-6 w-6" /></Button>
      </div>

      <input ref={cameraRef} type="file" accept="image/*,video/*" capture="environment" className="hidden" disabled={!statusesEnabled} onChange={(event) => { void prepareStatus(event.target.files?.[0]); event.target.value = ""; }} />
      <input ref={inputRef} type="file" accept="image/*,video/*" multiple className="hidden" disabled={!statusesEnabled} onChange={(event) => { void prepareStatusFiles(event.target.files); event.target.value = ""; }} />

      <Dialog open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) resetCreateComposer(); }}>
        <DialogContent className="max-h-[95vh] overflow-y-auto p-0 sm:max-w-4xl">
          <div className="space-y-5 p-5">
            <DialogHeader>
              <DialogTitle>Create status</DialogTitle>
              <DialogDescription>Preview the status, tune image media if needed, then choose the audience before posting.</DialogDescription>
            </DialogHeader>

            <Tabs value={createEditorTab} onValueChange={(value) => setCreateEditorTab(value as "preview" | "edit" | "publish")} className="gap-4">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="preview">Preview</TabsTrigger>
                <TabsTrigger value="edit">Edit</TabsTrigger>
                <TabsTrigger value="publish">Publish</TabsTrigger>
              </TabsList>

              <TabsContent value="preview" className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.9fr)]">
                  <div className="overflow-hidden rounded-[2rem] border bg-muted">
                    {createPreview ? (
                      createFile && isVideoUrl(createFile.name) ? (
                        <video src={createPreview} className="max-h-[70vh] w-full bg-black object-contain" controls playsInline />
                      ) : (
                        <img src={createPreview} alt="Status preview" className="max-h-[70vh] w-full object-contain" style={{ filter: createFilter }} />
                      )
                    ) : (
                      <div className="flex min-h-80 items-center justify-center px-6 text-center text-sm text-muted-foreground">
                        Choose a photo, video, or text status to continue.
                      </div>
                    )}
                  </div>

                  <Card className="space-y-4 p-4">
                    <div className="space-y-2">
                      <div className="text-sm font-semibold">Status source</div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Button className="gap-2" onClick={() => inputRef.current?.click()} disabled={!statusesEnabled}>
                          <Plus className="h-4 w-4" />
                          Gallery
                        </Button>
                        <Button variant="outline" className="gap-2" onClick={() => cameraRef.current?.click()} disabled={!statusesEnabled}>
                          <Camera className="h-4 w-4" />
                          Camera
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-2xl border bg-background p-4 text-sm">
                      <div className="font-semibold">Story preview</div>
                      <div className="text-muted-foreground">
                        {createCaption.trim() || "Add a caption or leave it empty for a clean story frame."}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Status uploads: {describeUploadPolicy("UPDATE")}.
                      </div>
                    </div>

                    {createItems.length > 0 && (
                      <div className="space-y-2 rounded-2xl border bg-background p-3">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="font-semibold">Status queue</span>
                          <span className="text-xs text-muted-foreground">
                            {createItems.length}/{MAX_STATUS_BATCH_ITEMS}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {createItems.map((item, index) => {
                            const selected = item.id === activeCreateItem?.id;
                            return (
                              <div key={item.id} className={`rounded-xl border px-3 py-2 ${selected ? "border-primary bg-primary/10" : "bg-muted/30"}`}>
                                <button type="button" className="w-full text-left" onClick={() => setActiveCreateItemId(item.id)}>
                                  <div className="truncate text-sm font-medium">
                                    {index + 1}. {item.file.name}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    {getEffectiveFileType(item.file).startsWith("video/") ? "Video" : "Photo"} - {Math.max(item.file.size / 1024 / 1024, 0.01).toFixed(2)} MB
                                  </div>
                                </button>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  <Button type="button" variant="outline" size="sm" disabled={index === 0 || saving} onClick={() => moveStatusDraftItem(item.id, -1)}>
                                    Up
                                  </Button>
                                  <Button type="button" variant="outline" size="sm" disabled={index === createItems.length - 1 || saving} onClick={() => moveStatusDraftItem(item.id, 1)}>
                                    Down
                                  </Button>
                                  <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => removeStatusDraftItem(item.id)}>
                                    Remove
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {createFile && (
                      <Button variant="outline" className="w-full" onClick={() => activeCreateItem && removeStatusDraftItem(activeCreateItem.id)} disabled={saving}>
                        Remove selected status media
                      </Button>
                    )}
                  </Card>
                </div>
              </TabsContent>

              <TabsContent value="edit" className="space-y-4">
                {createFile && getEffectiveFileType(createFile).startsWith("image/") ? (
                  <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,1fr)]">
                    <div className="overflow-hidden rounded-[2rem] border bg-muted">
                      {createPreview && (
                        <img src={createPreview} alt="Status edit preview" className="max-h-[70vh] w-full object-contain" style={{ filter: createFilter }} />
                      )}
                    </div>
                    <Card className="space-y-4 p-4">
                      {[
                        ["Brightness", "brightness", createAdjustments.brightness, 70, 140],
                        ["Contrast", "contrast", createAdjustments.contrast, 70, 140],
                        ["Saturation", "saturation", createAdjustments.saturation, 70, 140],
                        ["Warmth", "sepia", createAdjustments.sepia, 0, 60],
                      ].map(([label, key, value, min, max]) => (
                        <div key={key} className="space-y-2">
                          <div className="flex items-center justify-between text-sm">
                            <span>{label}</span>
                            <span className="text-muted-foreground">{value}</span>
                          </div>
                          <Slider
                            value={[Number(value)]}
                            min={Number(min)}
                            max={Number(max)}
                            step={1}
                            onValueChange={([next]) =>
                              setCreateAdjustments((current) => ({
                                ...current,
                                [key]: next,
                              }))
                            }
                          />
                        </div>
                      ))}

                      <Button variant="outline" className="w-full" onClick={() => setCreateAdjustments(DEFAULT_IMAGE_ADJUSTMENTS)}>
                        Reset adjustments
                      </Button>
                    </Card>
                  </div>
                ) : (
                  <Card className="rounded-[2rem] p-6 text-sm text-muted-foreground">
                    Image adjustments appear for photo and text statuses. Video statuses can still be previewed and published from the other tabs.
                  </Card>
                )}
              </TabsContent>

              <TabsContent value="publish" className="space-y-4">
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,1fr)]">
                  <Card className="space-y-4 p-4">
                    <div className="space-y-2">
                      <Label htmlFor="status-caption">Caption</Label>
                      <Textarea
                        id="status-caption"
                        value={createCaption}
                        maxLength={500}
                        onChange={(event) => setCreateCaption(event.target.value)}
                        placeholder="Add a caption..."
                        rows={4}
                      />
                      <div className="text-right text-xs text-muted-foreground">{createCaption.length}/500</div>
                    </div>

                    <div className="space-y-2">
                      <Label>Audience</Label>
                      <Select value={createVisibility} onValueChange={(value) => setCreateVisibility(value as UpdateItem["visibility"])}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Choose who can view this status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="FRIENDS_ONLY">Friends</SelectItem>
                          <SelectItem value="PUBLIC">Public</SelectItem>
                          <SelectItem value="PRIVATE">Only me</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {saving && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                          {createUploadStage || "Uploading your status..."}
                        </div>
                        <Progress value={createProgress} />
                        {createItems.length > 1 && (
                          <div className="text-xs text-muted-foreground">
                            Uploading one item at a time keeps the phone and server responsive.
                          </div>
                        )}
                      </div>
                    )}
                  </Card>

                  <div className="overflow-hidden rounded-[2rem] border bg-muted">
                    {createPreview ? (
                      createFile && isVideoUrl(createFile.name) ? (
                        <video src={createPreview} className="max-h-[70vh] w-full bg-black object-contain" controls playsInline />
                      ) : (
                        <img src={createPreview} alt="Status publish preview" className="max-h-[70vh] w-full object-contain" style={{ filter: createFilter }} />
                      )
                    ) : (
                      <div className="flex min-h-80 items-center justify-center px-6 text-center text-sm text-muted-foreground">
                        Choose media first to post a new status.
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={() => void postStatus()} disabled={!statusesEnabled || createItems.length === 0 || saving}>
                    {saving && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
                    {createItems.length > 1 ? `Post ${createItems.length} statuses` : "Post status"}
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={textStatusOpen} onOpenChange={setTextStatusOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Text status</DialogTitle>
            <DialogDescription>Write a status message, choose a background color, and continue to preview.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="overflow-hidden rounded-[2rem] border">
              <div className="flex min-h-80 items-center justify-center px-8 py-10 text-center text-3xl font-semibold text-white" style={{ backgroundColor: textStatusColor }}>
                {textStatusValue.trim() || "Your text status preview"}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="text-status">Status text</Label>
              <Textarea
                id="text-status"
                rows={4}
                maxLength={STATUS_TEXT_MAX_LENGTH}
                value={textStatusValue}
                onChange={(event) => setTextStatusValue(event.target.value)}
                placeholder="What's on your mind?"
              />
              <div className="text-right text-xs text-muted-foreground">
                {textStatusValue.length}/{STATUS_TEXT_MAX_LENGTH}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Background color</Label>
              <div className="flex flex-wrap gap-2">
                {TEXT_STATUS_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Choose ${color} background`}
                    className={`h-10 w-10 rounded-full border-2 ${textStatusColor === color ? "border-foreground" : "border-transparent"}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setTextStatusColor(color)}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTextStatusOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void handleCreateTextStatus()} disabled={!statusesEnabled}>
                Continue
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
        <DialogContent showCloseButton={false} className="h-[100dvh] w-screen max-w-none rounded-none border-0 bg-black p-0 sm:max-w-none">
          <DialogHeader className="sr-only">
            <DialogTitle>Status viewer</DialogTitle>
            <DialogDescription>View status updates and reply privately.</DialogDescription>
          </DialogHeader>
          {currentItem && currentGroup && (
            <div className="flex h-full flex-col text-white">
              <div className="absolute inset-x-0 top-0 z-20 space-y-4 p-4">
                <div className="grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-1">{currentGroup.items.map((item, index) => <div key={item.id} className="h-1 rounded-full bg-white/20"><div className="h-full rounded-full bg-white transition-all" style={{ width: index < viewerItemIndex ? "100%" : index === viewerItemIndex ? `${progress}%` : "0%" }} /></div>)}</div>
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10 border border-white/20"><AvatarImage src={currentGroup.user.profilePictureUrl ?? undefined} /><AvatarFallback>{currentGroup.user.username.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar>
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">@{currentGroup.user.username}</div><div className="text-xs text-white/70">{formatStamp(currentItem.createdAt)}</div></div>
                  <a href={resolvedCurrentMediaUrl ?? "#"} download className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10"><Download className="h-5 w-5" /></a>
                  {isVideoUpdate(currentItem) && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 rounded-full text-white hover:bg-white/10"
                      onClick={() => setViewerVideoMuted((current) => !current)}
                    >
                      {viewerVideoMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full text-white hover:bg-white/10" onClick={() => setViewerOpen(false)}><X className="h-5 w-5" /></Button>
                </div>
              </div>

              <div className="relative flex flex-1 items-center justify-center px-4 pt-20" onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerCancel={() => setPaused(false)}>
                <button className="absolute inset-y-0 left-0 z-10 w-1/3" onClick={handlePrevious} />
                <button className="absolute inset-y-0 right-0 z-10 w-1/3" onClick={handleNext} />
                {isVideoUpdate(currentItem) ? (
                  <AdaptiveVideo
                    ref={viewerVideoRef}
                    src={resolvedCurrentMediaUrl ?? undefined}
                    poster={resolvedCurrentThumbnailUrl ?? undefined}
                    className="max-h-full w-full object-contain"
                    autoPlay
                    playsInline
                    muted={viewerVideoMuted}
                    controls
                    onLoadedMetadata={(event) => {
                      const video = event.currentTarget;
                      if (Number.isFinite(video.duration) && video.duration > 0) {
                        setProgress(Math.min(100, (video.currentTime / video.duration) * 100));
                      }
                    }}
                    onTimeUpdate={(event) => {
                      const video = event.currentTarget;
                      if (Number.isFinite(video.duration) && video.duration > 0) {
                        setProgress(Math.min(100, (video.currentTime / video.duration) * 100));
                      }
                    }}
                    onEnded={handleNext}
                  />
                ) : <img src={resolvedCurrentMediaUrl ?? undefined} alt={currentItem.caption ?? currentGroup.user.username} className="max-h-full w-full object-contain" />}
              </div>

              <div className="space-y-3 bg-gradient-to-t from-black via-black/85 to-transparent px-4 pb-6 pt-4">
                {currentItem.caption && <div className="text-sm leading-6 text-white/90">{currentItem.caption}</div>}
                {viewingOwn ? (
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" className="flex-1 gap-2" onClick={() => setViewersUpdateId(currentItem.id)}><Eye className="h-4 w-4" />{currentItem.viewsCount} views</Button>
                    <Button variant="destructive" className="flex-1" onClick={() => void deleteStatus()}>Delete</Button>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      {QUICK_REACTIONS.map((emoji) => <Button key={emoji} variant="secondary" className="h-10 rounded-full bg-white/10 text-base text-white hover:bg-white/20" onClick={() => void sendReply(emoji)}>{emoji}</Button>)}
                      <Button variant="secondary" className="h-10 rounded-full bg-white/10 text-white hover:bg-white/20" onClick={() => toggleMuted(currentGroup.userId)}><Volume2 className="h-4 w-4" /></Button>
                    </div>
                    <div className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-2">
                      <Input value={replyDraft} onChange={(event) => setReplyDraft(event.target.value)} placeholder={`Reply to ${currentGroup.user.username}`} className="border-0 bg-transparent text-white placeholder:text-white/60 focus-visible:ring-0" />
                      <Button size="icon" className="h-10 w-10 rounded-full" disabled={!replyDraft.trim()} onClick={() => void sendReply(replyDraft)}><SendHorizontal className="h-4 w-4" /></Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(viewersUpdateId)} onOpenChange={(open) => !open && setViewersUpdateId(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-md">
          <DialogHeader><DialogTitle>Status viewers</DialogTitle><DialogDescription>Who has seen this update.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            {viewersData?.items.map((entry) => <div key={`${entry.viewer.id}-${entry.viewedAt}`} className="flex items-center gap-3 rounded-2xl border px-3 py-3"><Avatar className="h-10 w-10"><AvatarImage src={entry.viewer.profilePictureUrl ?? undefined} /><AvatarFallback>{entry.viewer.username.slice(0, 2).toUpperCase()}</AvatarFallback></Avatar><div className="min-w-0 flex-1"><div className="truncate font-medium">@{entry.viewer.username}</div><div className="text-xs text-muted-foreground">{formatStamp(entry.viewedAt)}</div></div></div>)}
            {viewersUpdateId && !viewersData?.items.length && <div className="rounded-2xl border px-4 py-8 text-center text-sm text-muted-foreground">No views yet.</div>}
          </div>
          <div className="flex justify-end"><Button variant="outline" onClick={() => void refreshViewers()}>Refresh</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

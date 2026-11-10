"use client";

import * as Sentry from "@sentry/nextjs";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type TouchEvent as ReactTouchEvent } from "react";
import { format, isSameDay } from "date-fns";
import {
  ArrowDown,
  ArrowLeft,
  Copy,
  FileText,
  Film,
  Forward,
  ImageIcon,
  Info,
  MapPin,
  Menu,
  Mic,
  Lock,
  Paperclip,
  Pause,
  Pencil,
  Phone,
  Play,
  Reply,
  Search,
  SendHorizontal,
  Smile,
  Sticker,
  Star,
  Trash2,
  Video,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApiResource } from "@/hooks/use-api-resource";
import { ApiError, apiFetch, isNetworkConnectionError } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { resolveMediaAccessUrl } from "@/lib/api/media-access";
import { normalizeResponsePayload } from "@/lib/api/normalize-response";
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url";
import { markChatReadInCaches } from "@/lib/realtime/cache-sync";
import {
  discardUploadedMedia,
  uploadMediaFileWithDetails,
} from "@/lib/api/upload-media";
import {
  OFFLINE_CHAT_MESSAGE_SENT_EVENT,
  OFFLINE_CHAT_REACTION_SENT_EVENT,
  createOfflineOutboxId,
  readOfflineOutboxRecords,
  restoreOfflineFile,
  saveOfflineOutboxRecord,
  storeOfflineFile,
  type OfflineChatAttachmentRecord,
  type OfflineChatTextRecord,
} from "@/lib/offline/outbox";
import { cn } from "@/lib/utils";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { useAuth } from "@/components/providers/auth-provider";
import { openConfirmDialog, openPromptDialog } from "@/components/providers/interaction-provider";
import { usePlatformRuntime } from "@/components/providers/platform-runtime-provider";
import { useRealtime } from "@/components/providers/realtime-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  enqueueQueuedChatAction,
  mutateChatConversationSnapshot,
  readQueuedChatActions,
  readChatConversationSnapshot,
  readQueuedTextMessages,
  removeQueuedChatAction,
  removeQueuedTextMessage,
  setChatConversationDetail,
  subscribeToChatConversationSnapshot,
  writeChatConversationSnapshot,
} from "./chat-local-store";
import { ChatMessageItem } from "./chat-message-item";
import { ChatSettingsScreen } from "./chat-settings-screen";
import {
  buildLocalPreferenceKey,
  ChatDetail,
  ChatMessage,
  applyMessageDeliveredReceipt,
  applyMessageReadReceipt,
  formatDayLabel,
  getDisplayName,
  getDocumentEntries,
  getLinkEntries,
  getMediaEntries,
  getMessageTypeForFile,
  getPresenceLabel,
  mergeMessage,
  PaginationMeta,
} from "./chat-room-types";
import { traceRealtimeLifecycle } from "@/lib/realtime/diagnostics";

const DISAPPEARING_OPTIONS = [
  { value: 0, label: "Off", description: "Keep messages in the conversation." },
  { value: 24, label: "24 hours", description: "New messages disappear after one day." },
  { value: 24 * 7, label: "7 days", description: "New messages disappear after one week." },
  { value: 24 * 90, label: "90 days", description: "New messages disappear after three months." },
] as const;

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const REMOTE_TYPING_TTL_MS = 6_500;
const LOCAL_TYPING_KEEPALIVE_MS = 2_500;
const LOCAL_TYPING_ACK_TIMEOUT_MS = 2_500;

type ForwardChatTarget = {
  id: string;
  name: string;
  type: ChatDetail["type"];
  preview: {
    text: string;
    senderLabel: string | null;
  };
};

type WalletSummaryPayload = {
  wallet: {
    id: string;
    balanceNotsip: string;
    balanceNotsipText: string;
    transferPinConfigured: boolean;
    transferPinSetAt: string | null;
  };
  recentTransfers: Array<{
    id: string;
    reference: string;
    amountNotsip: string;
    amountNotsipText: string;
    direction: "OUTGOING" | "INCOMING";
    peer: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
    };
    chatId: string | null;
    createdAt: string;
    note: string | null;
  }>;
};

type PendingAttachmentUpload = {
  file: File;
  messageType: ChatMessage["type"];
  caption: string | null;
  replyToId: string | undefined;
  expiresAt: string | null;
  metadata: Record<string, unknown>;
  tempUrl: string;
  failureMessage: string;
  uploadedMediaId?: string;
  uploadedMediaUrl?: string;
  createdAt: string;
  durablyQueued?: boolean;
};

function getDisappearingLabel(hours: number) {
  const option = DISAPPEARING_OPTIONS.find((entry) => entry.value === hours);
  return option?.label ?? "Off";
}

function isMatchingPendingMessage(current: ChatMessage, incoming: ChatMessage) {
  if (!current.id.startsWith("temp-")) {
    return false;
  }

  if (current.senderId !== incoming.senderId || current.type !== incoming.type || current.replyToId !== incoming.replyToId) {
    return false;
  }

  if ((current.content ?? null) !== (incoming.content ?? null)) {
    return false;
  }

  const currentFilename = typeof current.metadata.filename === "string" ? current.metadata.filename : null;
  const incomingFilename = typeof incoming.metadata.filename === "string" ? incoming.metadata.filename : null;

  if (current.type === "DOCUMENT" || current.type === "IMAGE" || current.type === "VIDEO" || current.type === "AUDIO") {
    return currentFilename === incomingFilename;
  }

  return true;
}

function buildWallpaperClasses(wallpaper: string) {
  if (wallpaper === "sunset") {
    return "bg-[radial-gradient(circle_at_top_left,_rgba(255,190,92,0.14),transparent_28%),radial-gradient(circle_at_bottom_right,_rgba(236,72,153,0.1),transparent_24%),linear-gradient(180deg,rgba(255,255,255,0.86),rgba(255,255,255,0.72))] dark:bg-[radial-gradient(circle_at_top_left,_rgba(255,190,92,0.12),transparent_28%),radial-gradient(circle_at_bottom_right,_rgba(236,72,153,0.12),transparent_24%),linear-gradient(180deg,rgba(15,23,42,0.94),rgba(15,23,42,0.88))]";
  }

  if (wallpaper === "night") {
    return "bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.12),transparent_22%),linear-gradient(180deg,rgba(241,245,249,0.92),rgba(226,232,240,0.84))] dark:bg-[radial-gradient(circle_at_top,_rgba(59,130,246,0.16),transparent_26%),linear-gradient(180deg,rgba(2,6,23,0.96),rgba(15,23,42,0.88))]";
  }

  return "bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.12),transparent_24%),radial-gradient(circle_at_bottom_right,_rgba(34,197,94,0.1),transparent_20%),linear-gradient(180deg,rgba(248,250,252,0.96),rgba(240,253,244,0.88))] dark:bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.12),transparent_24%),radial-gradient(circle_at_bottom_right,_rgba(34,197,94,0.1),transparent_20%),linear-gradient(180deg,rgba(2,6,23,0.96),rgba(15,23,42,0.9))]";
}

function formatRecordingClock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function buildWaveformPreview(samples: number[], size = 30) {
  if (samples.length === 0) {
    return Array.from({ length: size }, () => 0.22);
  }

  const bucketSize = Math.max(1, Math.floor(samples.length / size));
  return Array.from({ length: size }, (_, index) => {
    const start = index * bucketSize;
    const bucket = samples.slice(start, start + bucketSize);
    const average = bucket.length > 0 ? bucket.reduce((sum, value) => sum + value, 0) / bucket.length : 0.18;
    return Math.max(0.12, Math.min(1, Number(average.toFixed(2))));
  });
}

function encodeWaveformToWav(samples: Float32Array, sampleRate: number) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  samples.forEach((sample) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  });

  return new Blob([buffer], { type: "audio/wav" });
}

function mixAudioBufferToMono(audioBuffer: AudioBuffer) {
  const mixed = new Float32Array(audioBuffer.length);
  const channelCount = Math.max(1, audioBuffer.numberOfChannels);

  for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
    const channelData = audioBuffer.getChannelData(channelIndex);
    for (let sampleIndex = 0; sampleIndex < channelData.length; sampleIndex += 1) {
      mixed[sampleIndex] += channelData[sampleIndex] / channelCount;
    }
  }

  return mixed;
}

function openNativeEmojiKeyboard(target: HTMLInputElement | HTMLTextAreaElement | null) {
  if (!target) {
    return;
  }

  target.focus();
  const valueLength = target.value.length;
  target.setSelectionRange?.(valueLength, valueLength);

  const virtualKeyboard = (navigator as Navigator & {
    virtualKeyboard?: { show?: () => void };
  }).virtualKeyboard;
  virtualKeyboard?.show?.();
}

function canUseInlineVoiceRecording() {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function shouldUseTapToRecord() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

function mergeMessageCollection(current: ChatMessage[], incoming: ChatMessage[]) {
  return incoming.reduce((nextMessages, message) => mergeMessage(nextMessages, message), current);
}

function areMessageCollectionsEquivalent(left: ChatMessage[], right: ChatMessage[]) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((message, index) => {
    const nextMessage = right[index];
    return (
      nextMessage &&
      message.id === nextMessage.id &&
      message.updatedAt === nextMessage.updatedAt &&
      message.deliveryStatus === nextMessage.deliveryStatus &&
      message.readsCount === nextMessage.readsCount &&
      message.reactionsCount === nextMessage.reactionsCount &&
      message.isReadByViewer === nextMessage.isReadByViewer &&
      message.playedByViewer === nextMessage.playedByViewer &&
      message.isDeleted === nextMessage.isDeleted &&
      message.clientStatus === nextMessage.clientStatus
    );
  });
}

function areChatDetailsEquivalent(left: ChatDetail | null, right: ChatDetail | null) {
  if (!left || !right) {
    return left === right;
  }

  if (
    left.id !== right.id ||
    left.name !== right.name ||
    left.unreadCount !== right.unreadCount ||
    left.lastActivityAt !== right.lastActivityAt ||
    left.preview.text !== right.preview.text ||
    left.preview.senderLabel !== right.preview.senderLabel ||
    left.members.length !== right.members.length
  ) {
    return false;
  }

  return left.members.every((member, index) => {
    const nextMember = right.members[index];
    return (
      nextMember &&
      member.userId === nextMember.userId &&
      member.role === nextMember.role &&
      member.user.isOnline === nextMember.user.isOnline &&
      member.user.lastActive === nextMember.user.lastActive &&
      member.user.profilePictureUrl === nextMember.user.profilePictureUrl &&
      member.user.username === nextMember.user.username
    );
  });
}

function canUseVibration() {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) {
    return false;
  }

  const userActivation = (navigator as Navigator & {
    userActivation?: {
      isActive?: boolean;
      hasBeenActive?: boolean;
    };
  }).userActivation;

  if (!userActivation) {
    return false;
  }

  return Boolean(userActivation.isActive || userActivation.hasBeenActive);
}

function safeVibrate(pattern: number | number[]) {
  if (!canUseVibration()) {
    return;
  }

  navigator.vibrate(pattern);
}

function openPicker(input: HTMLInputElement | null) {
  if (!input) {
    return;
  }

  const pickerCapableInput = input as HTMLInputElement & {
    showPicker?: () => void;
  };

  if (typeof pickerCapableInput.showPicker === "function") {
    pickerCapableInput.showPicker();
    return;
  }

  input.click();
}

function getTouchClientPosition(event: TouchEvent) {
  const touch = event.changedTouches[0] ?? event.touches[0];
  if (!touch) {
    return null;
  }

  return {
    x: touch.clientX,
    y: touch.clientY,
  };
}

function pickLaterPresenceTimestamp(current: string | null | undefined, incoming: string | null | undefined) {
  if (!incoming) {
    return current ?? null;
  }

  if (!current) {
    return incoming;
  }

  return +new Date(incoming) > +new Date(current) ? incoming : current;
}

export function ChatRoom({ chatId }: { chatId: string }) {
  const { user, authenticated, loading: authLoading } = useAuth();
  const { socket, connected, startCall } = useRealtime();
  const { closeChat, activeChatMessageId, openUserPreview } = useAppShell();
  const { isFeatureEnabled } = usePlatformRuntime();
  const textMessagesEnabled = isFeatureEnabled("messaging.text");
  const attachmentsEnabled = isFeatureEnabled("messaging.attachments");
  const voiceMessagesEnabled = isFeatureEnabled("messaging.voice");
  const voiceCallsEnabled = isFeatureEnabled("calls.voice");
  const videoCallsEnabled = isFeatureEnabled("calls.video");
  const walletTransfersEnabled = isFeatureEnabled("wallet.transfers");
  const [sendMoneyOpen, setSendMoneyOpen] = useState(false);
  const { data: chatData, loading: loadingChat, refresh: refreshChatData, setData: setChatData } = useApiResource<{
    chat: ChatDetail;
  }>(`/chats/${chatId}`, {
    enabled: !authLoading && authenticated,
  });
  const {
    data: walletData,
    loading: walletLoading,
    refresh: refreshWallet,
    setData: setWalletData,
  } = useApiResource<WalletSummaryPayload>("/wallet", {
    enabled: !authLoading && authenticated && sendMoneyOpen,
  });

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [offlineChat, setOfflineChat] = useState<ChatDetail | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showScrollButton, setShowScrollButton] = useState(false);
  const [newMessageCount, setNewMessageCount] = useState(0);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [actionMessage, setActionMessage] = useState<ChatMessage | null>(null);
  const [messageInfo, setMessageInfo] = useState<ChatMessage | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [viewerMediaUrl, setViewerMediaUrl] = useState<string | null>(null);
  const [disappearingHours, setDisappearingHours] = useState(0);
  const [disappearingOpen, setDisappearingOpen] = useState(false);
  const [wallpaper, setWallpaper] = useState("mint");
  const [uploadingLabel, setUploadingLabel] = useState<string | null>(null);
  const [initialUnreadMessageId, setInitialUnreadMessageId] = useState<string | null>(null);
  const [reactionMessage, setReactionMessage] = useState<ChatMessage | null>(null);
  const [reactionInput, setReactionInput] = useState("");
  const [forwardMessage, setForwardMessage] = useState<ChatMessage | null>(null);
  const [forwardTargets, setForwardTargets] = useState<ForwardChatTarget[]>([]);
  const [loadingForwardTargets, setLoadingForwardTargets] = useState(false);
  const [profilePreviewUrl, setProfilePreviewUrl] = useState<string | null>(null);
  const [settingsActionId, setSettingsActionId] = useState<string | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isRecordingLocked, setIsRecordingLocked] = useState(false);
  const [isRecordingPaused, setIsRecordingPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordingWaveform, setRecordingWaveform] = useState<number[]>(Array.from({ length: 20 }, () => 0.3));
  const [sendMoneyStep, setSendMoneyStep] = useState<"amount" | "setup" | "pin">("amount");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferPin, setTransferPin] = useState("");
  const [transferPinSetup, setTransferPinSetup] = useState("");
  const [transferPinConfirm, setTransferPinConfirm] = useState("");
  const [sendingTransfer, setSendingTransfer] = useState(false);
  const transferClientRequestIdRef = useRef<string | null>(null);
  const [presenceLabelClock, setPresenceLabelClock] = useState(0);
  const resolvedViewerMediaUrl = useMediaAccessUrl(viewerMediaUrl);
  const resolvedProfilePreviewUrl = useMediaAccessUrl(profilePreviewUrl);

  const listRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const typingTimeoutRef = useRef<number | null>(null);
  const typingStateRef = useRef(false);
  const typingIntentRef = useRef(false);
  const typingLastEmitAtRef = useRef(0);
  const typingRetryTimerRef = useRef<number | null>(null);
  const emitTypingRef = useRef<((active: boolean, reason?: string, options?: { force?: boolean }) => void) | null>(null);
  const remoteTypingTimersRef = useRef<Map<string, number>>(new Map());
  const remoteTypingUsernamesRef = useRef<Map<string, string>>(new Map());
  const roomLeaveTimersRef = useRef<Map<string, number>>(new Map());
  const chatActivityRefreshTimeoutRef = useRef<number | null>(null);
  const prependAnchorRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
  const conversationHydratedRef = useRef(false);
  const serverMessagesLoadedRef = useRef(false);
  const snapshotCanPersistEmptyRef = useRef(false);
  const outboxFlushInFlightRef = useRef(false);
  const actionQueueFlushInFlightRef = useRef(false);
  const historyWarmupRef = useRef(false);
  const latestSyncAtRef = useRef(0);
  const messagesRef = useRef<ChatMessage[]>([]);
  const pendingAttachmentUploadsRef = useRef<Map<string, PendingAttachmentUpload>>(new Map());
  const shouldStickToBottomRef = useRef(true);
  const scrollIntentRef = useRef<"idle" | "initial" | "bottom" | "preserve" | "prepend">("idle");
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const voiceInputRef = useRef<HTMLInputElement | null>(null);
  const documentInputRef = useRef<HTMLInputElement | null>(null);
  const reactionInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const roomJoinAttemptRef = useRef(0);
  const roomJoinAckAtRef = useRef(0);
  const participantIdsRef = useRef<string[]>([]);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingAudioContextRef = useRef<AudioContext | null>(null);
  const recordingAnalyserRef = useRef<AnalyserNode | null>(null);
  const recordingSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const recordingProcessorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const recordingMonitorGainNodeRef = useRef<GainNode | null>(null);
  const recordingWaveformFrameRef = useRef<number | null>(null);
  const recordingWaveformSamplesRef = useRef<number[]>([]);
  const recordingPcmChunksRef = useRef<Float32Array[]>([]);
  const recordingPcmSampleRateRef = useRef(48_000);
  const recordingSecondsRef = useRef(0);
  const recordingActionRef = useRef<"send" | "discard" | null>(null);
  const ignoreVoiceButtonClickRef = useRef(false);
  const recordingGestureRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    holdTimeout: number | null;
    recordingStarted: boolean;
    cancelled: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    holdTimeout: null,
    recordingStarted: false,
    cancelled: false,
  });
  const recordingWindowHandlersRef = useRef<{
    move: ((event: PointerEvent) => void) | null;
    up: ((event: PointerEvent) => void) | null;
    cancel: ((event: PointerEvent) => void) | null;
    touchMove: ((event: TouchEvent) => void) | null;
    touchEnd: ((event: TouchEvent) => void) | null;
    touchCancel: ((event: TouchEvent) => void) | null;
    mouseUp: ((event: MouseEvent) => void) | null;
  }>({
    move: null,
    up: null,
    cancel: null,
    touchMove: null,
    touchEnd: null,
    touchCancel: null,
    mouseUp: null,
  });

  const chat = chatData?.chat ?? offlineChat ?? null;
  const currentUserId = user?.id ?? "";
  void presenceLabelClock;
  const displayName = chat && currentUserId ? getDisplayName(chat, currentUserId) : "Chat";
  const presenceLabel =
    chat && currentUserId ? getPresenceLabel(chat, currentUserId, typingUsers, connected) : "Loading...";
  const currentUserMembership = chat?.members.find((member) => member.userId === currentUserId) ?? null;
  const otherMember = chat?.type === "PRIVATE" ? chat.members.find((member) => member.userId !== currentUserId) ?? null : null;
  const canSendNotsipTransfer = walletTransfersEnabled && chat?.type === "PRIVATE" && Boolean(otherMember);
  const mediaEntries = getMediaEntries(messages);
  const linkEntries = getLinkEntries(messages);
  const documentEntries = getDocumentEntries(messages);
  const matchedMessages = searchQuery.trim()
    ? messages.filter((message) =>
        `${message.content ?? ""} ${message.replyTo?.content ?? ""}`
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase()),
      )
    : [];
  const actionMessageIsTransfer = Boolean(actionMessage?.metadata.displayType === "notsip_transfer");

  useEffect(() => {
    const shouldTickPresenceLabel =
      chat?.type === "PRIVATE" &&
      Boolean(otherMember?.user.lastActive) &&
      otherMember?.user.isOnline === false;

    if (!shouldTickPresenceLabel) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setPresenceLabelClock((current) => current + 1);
    }, 30_000);

    return () => window.clearInterval(intervalId);
  }, [chat?.type, otherMember?.user.isOnline, otherMember?.user.lastActive]);

  useEffect(() => {
    if (sendMoneyOpen) {
      return;
    }

    setSendMoneyStep("amount");
    setTransferAmount("");
    setTransferPin("");
    setTransferPinSetup("");
    setTransferPinConfirm("");
    setSendingTransfer(false);
    transferClientRequestIdRef.current = null;
  }, [sendMoneyOpen]);

  const getUserSnapshot = useCallback((userId: string) => {
    if (userId === currentUserId) {
      return {
        id: currentUserId,
        username: user?.username ?? "you",
        profilePictureUrl: user?.profilePictureUrl ?? null,
      };
    }

    const member = chat?.members.find((entry) => entry.userId === userId)?.user;
    return {
      id: userId,
      username: member?.username ?? "unknown",
      profilePictureUrl: member?.profilePictureUrl ?? null,
    };
  }, [chat, currentUserId, user?.profilePictureUrl, user?.username]);
  const getUserSnapshotRef = useRef(getUserSnapshot);

  useEffect(() => {
    getUserSnapshotRef.current = getUserSnapshot;
  }, [getUserSnapshot]);

  useEffect(() => {
    participantIdsRef.current = chat?.members.map((member) => member.userId) ?? [currentUserId].filter(Boolean);
  }, [chat?.members, currentUserId]);

  const getExpiresAtValue = useCallback(() => {
    if (!disappearingHours) {
      return null;
    }

    return new Date(Date.now() + disappearingHours * 60 * 60 * 1000).toISOString();
  }, [disappearingHours]);

  const stopRecordingWaveformMonitor = useCallback(() => {
    if (recordingWaveformFrameRef.current) {
      window.cancelAnimationFrame(recordingWaveformFrameRef.current);
      recordingWaveformFrameRef.current = null;
    }

    if (recordingSourceNodeRef.current) {
      recordingSourceNodeRef.current.disconnect();
      recordingSourceNodeRef.current = null;
    }

    if (recordingProcessorNodeRef.current) {
      recordingProcessorNodeRef.current.disconnect();
      recordingProcessorNodeRef.current.onaudioprocess = null;
      recordingProcessorNodeRef.current = null;
    }

    if (recordingMonitorGainNodeRef.current) {
      recordingMonitorGainNodeRef.current.disconnect();
      recordingMonitorGainNodeRef.current = null;
    }

    recordingAnalyserRef.current = null;
    if (recordingAudioContextRef.current) {
      void recordingAudioContextRef.current.close().catch(() => undefined);
      recordingAudioContextRef.current = null;
    }
  }, []);

  const startRecordingWaveformMonitor = useCallback((stream: MediaStream) => {
    const AudioContextImpl =
      window.AudioContext ??
      (window as Window & {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;

    if (!AudioContextImpl) {
      return;
    }

    stopRecordingWaveformMonitor();
    recordingWaveformSamplesRef.current = [];
    recordingPcmChunksRef.current = [];

    const context = new AudioContextImpl();
    const analyser = context.createAnalyser();
    const processor = context.createScriptProcessor(4096, 1, 1);
    const gainNode = context.createGain();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.82;
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    source.connect(processor);
    gainNode.gain.value = 0;
    processor.connect(gainNode);
    gainNode.connect(context.destination);

    recordingAudioContextRef.current = context;
    recordingAnalyserRef.current = analyser;
    recordingSourceNodeRef.current = source;
    recordingProcessorNodeRef.current = processor;
    recordingMonitorGainNodeRef.current = gainNode;
    recordingPcmSampleRateRef.current = context.sampleRate;

    processor.onaudioprocess = (event) => {
      const currentRecorder = mediaRecorderRef.current;
      if (!currentRecorder || currentRecorder.state !== "recording") {
        return;
      }

      const channelCount = event.inputBuffer.numberOfChannels;
      if (channelCount === 0) {
        return;
      }

      const frameLength = event.inputBuffer.length;
      const monoChunk = new Float32Array(frameLength);

      for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
        const channelData = event.inputBuffer.getChannelData(channelIndex);
        for (let sampleIndex = 0; sampleIndex < frameLength; sampleIndex += 1) {
          monoChunk[sampleIndex] += (channelData[sampleIndex] ?? 0) / channelCount;
        }
      }

      recordingPcmChunksRef.current.push(monoChunk);
    };

    const samples = new Uint8Array(analyser.frequencyBinCount);
    const updateWaveform = () => {
      const currentRecorder = mediaRecorderRef.current;
      if (!recordingAnalyserRef.current || !currentRecorder || currentRecorder.state !== "recording") {
        recordingWaveformFrameRef.current = null;
        return;
      }

      recordingAnalyserRef.current.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        sum += Math.abs(sample - 128) / 128;
      }

      const nextValue = Math.max(0.12, Math.min(1, Number((sum / samples.length * 3.2).toFixed(2))));
      recordingWaveformSamplesRef.current.push(nextValue);
      setRecordingWaveform((current) => current.slice(-27).concat(nextValue));
      recordingWaveformFrameRef.current = window.requestAnimationFrame(updateWaveform);
    };

    recordingWaveformFrameRef.current = window.requestAnimationFrame(updateWaveform);
  }, [stopRecordingWaveformMonitor]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    setDisappearingHours(Number(window.localStorage.getItem(buildLocalPreferenceKey(chatId, "disappearing-hours")) ?? "0"));
    setWallpaper(window.localStorage.getItem(buildLocalPreferenceKey(chatId, "wallpaper")) ?? "mint");
  }, [chatId]);

  useEffect(() => {
    recordingSecondsRef.current = recordingSeconds;
  }, [recordingSeconds]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(buildLocalPreferenceKey(chatId, "disappearing-hours"), String(disappearingHours));
  }, [chatId, disappearingHours]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(buildLocalPreferenceKey(chatId, "wallpaper"), wallpaper);
  }, [chatId, wallpaper]);

  useEffect(() => {
    if (!isRecordingAudio) {
      setRecordingSeconds(0);
      setIsRecordingLocked(false);
      setIsRecordingPaused(false);
      setRecordingWaveform(Array.from({ length: 20 }, () => 0.3));
      return;
    }

    if (isRecordingPaused) {
      return;
    }

    const interval = window.setInterval(() => {
      setRecordingSeconds((current) => {
        if (current + 1 >= 420) {
          window.setTimeout(() => handleFinishVoiceRecording("send"), 0);
        }
        return current + 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isRecordingAudio, isRecordingPaused]);

  useEffect(() => {
    const pendingUploads = pendingAttachmentUploadsRef.current;

    return () => {
      if (recordingGestureRef.current.holdTimeout) {
        clearTimeout(recordingGestureRef.current.holdTimeout);
      }
      const handlers = recordingWindowHandlersRef.current;
      if (handlers.move) {
        window.removeEventListener("pointermove", handlers.move);
      }
      if (handlers.up) {
        window.removeEventListener("pointerup", handlers.up);
      }
      if (handlers.cancel) {
        window.removeEventListener("pointercancel", handlers.cancel);
      }
      if (handlers.touchMove) {
        window.removeEventListener("touchmove", handlers.touchMove);
      }
      if (handlers.touchEnd) {
        window.removeEventListener("touchend", handlers.touchEnd);
      }
      if (handlers.touchCancel) {
        window.removeEventListener("touchcancel", handlers.touchCancel);
      }
      if (handlers.mouseUp) {
        window.removeEventListener("mouseup", handlers.mouseUp);
      }
      mediaRecorderRef.current?.stream.getTracks().forEach((track) => track.stop());
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
      stopRecordingWaveformMonitor();
      pendingUploads.forEach((pending) => {
        URL.revokeObjectURL(pending.tempUrl);
        if (pending.uploadedMediaId && !pending.durablyQueued) {
          void discardUploadedMedia(pending.uploadedMediaId).catch((error) => {
            Sentry.captureException(error, {
              tags: {
                feature: "chat-attachment-cleanup",
              },
            });
          });
        }
      });
      pendingUploads.clear();
    };
  }, [stopRecordingWaveformMonitor]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior, block: "end" });
    shouldStickToBottomRef.current = true;
    setNewMessageCount(0);
    setShowScrollButton(false);
  }, []);

  const isNearBottom = useCallback(() => {
    const scroller = listRef.current;
    if (!scroller) {
      return true;
    }

    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
  }, []);

  async function uploadMedia(file: File, failureMessage: string) {
    return uploadMediaFileWithDetails(file, "CHAT", {
      failureMessage,
    });
  }

  const loadMessages = useCallback(async (
    page: number,
    mode: "replace" | "prepend" = "replace",
    options: { silent?: boolean; preserveViewport?: boolean } = {},
  ) => {
    const cachedSnapshot = mode === "replace" ? readChatConversationSnapshot(chatId) : null;
    const hasCachedConversation = Boolean(cachedSnapshot);
    const hasVisibleMessages = messagesRef.current.length > 0;

    if (mode === "prepend") {
      setLoadingMore(true);
      if (listRef.current) {
        prependAnchorRef.current = {
          scrollHeight: listRef.current.scrollHeight,
          scrollTop: listRef.current.scrollTop,
        };
      }
      scrollIntentRef.current = "prepend";
    } else if (!options.silent && !hasCachedConversation) {
      setLoadingMessages(true);
    }

    try {
      const payload = await apiFetch<{ items: ChatMessage[]; meta: PaginationMeta }>(
        `/messages?chatId=${chatId}&page=${page}&limit=30`,
      );
      if (mode === "replace") {
        serverMessagesLoadedRef.current = true;
        snapshotCanPersistEmptyRef.current = true;
        const firstUnread = payload.items.find((message) => message.senderId !== currentUserId && !message.isReadByViewer);
        setInitialUnreadMessageId(firstUnread?.id ?? null);
        scrollIntentRef.current = options.preserveViewport
          ? "preserve"
          : hasVisibleMessages
            ? shouldStickToBottomRef.current
              ? "bottom"
              : "preserve"
            : "initial";
        setMessages((current) => {
          if (!hasCachedConversation && !options.preserveViewport && current.length === 0) {
            return payload.items;
          }

          return mergeMessageCollection(current, payload.items);
        });
      } else {
        setMessages((current) => mergeMessageCollection(current, payload.items));
      }
      setPagination(payload.meta);
      setConnectionNotice(null);
    } catch (error) {
      if (isNetworkConnectionError(error) && (hasCachedConversation || hasVisibleMessages)) {
        return;
      }

      if (!(error instanceof ApiError && error.status === 0 && hasCachedConversation)) {
        toast.error("Unable to load messages.");
      }
    } finally {
      setLoadingMessages(false);
      setLoadingMore(false);
    }
  }, [chatId, currentUserId]);

  const syncLatestMessages = useCallback(async () => {
    if (Date.now() - latestSyncAtRef.current < 900) {
      return;
    }

    latestSyncAtRef.current = Date.now();

    try {
      const payload = await apiFetch<{ items: ChatMessage[]; meta: PaginationMeta }>(
        `/messages?chatId=${chatId}&page=1&limit=30`,
      );
      const firstUnread = payload.items.find((message) => message.senderId !== currentUserId && !message.isReadByViewer);
      if (firstUnread && !initialUnreadMessageId) {
        setInitialUnreadMessageId(firstUnread.id);
      }

      setMessages((current) => mergeMessageCollection(current, payload.items));
      setPagination((current) =>
        current
          ? {
              ...payload.meta,
              total: Math.max(current.total, payload.meta.total),
              totalPages: Math.max(current.totalPages, payload.meta.totalPages),
              hasNextPage: current.hasNextPage || payload.meta.hasNextPage,
            }
          : payload.meta,
      );
    } catch (error) {
      if (!isNetworkConnectionError(error)) {
        throw error;
      }
    }
  }, [chatId, currentUserId, initialUnreadMessageId]);

  const warmCachedHistory = useCallback(async () => {
    if (historyWarmupRef.current) {
      return;
    }

    const cachedSnapshot = readChatConversationSnapshot(chatId);
    const currentMessages = cachedSnapshot?.messages ?? messagesRef.current;
    const currentPagination = cachedSnapshot?.pagination ?? pagination;

    if (currentMessages.length >= 540 || !currentPagination?.hasNextPage) {
      return;
    }

    historyWarmupRef.current = true;
    try {
      let mergedMessages = currentMessages;
      let nextPage = currentPagination.page + 1;
      let nextPagination = currentPagination;

      while (nextPagination.hasNextPage && mergedMessages.length < 540) {
        const payload = await apiFetch<{ items: ChatMessage[]; meta: PaginationMeta }>(
          `/messages?chatId=${chatId}&page=${nextPage}&limit=30`,
        );
        mergedMessages = mergeMessageCollection(mergedMessages, payload.items);
        nextPagination = payload.meta;
        mutateChatConversationSnapshot(chatId, (current) => ({
          chat: current?.chat ?? chatData?.chat ?? offlineChat ?? null,
          messages: mergeMessageCollection(current?.messages ?? [], payload.items),
          pagination: payload.meta,
          initialUnreadMessageId: current?.initialUnreadMessageId ?? initialUnreadMessageId,
          savedAt: current?.savedAt ?? Date.now(),
        }));
        nextPage += 1;
      }
    } catch {
      // Background warmup should never block the visible conversation.
    } finally {
      historyWarmupRef.current = false;
    }
  }, [chatData?.chat, chatId, initialUnreadMessageId, offlineChat, pagination]);

  const flushQueuedChatActions = useCallback(async () => {
    if (!connected || actionQueueFlushInFlightRef.current) {
      return;
    }

    const queuedActions = readQueuedChatActions().filter((entry) => entry.chatId === chatId);
    if (queuedActions.length === 0) {
      return;
    }

    actionQueueFlushInFlightRef.current = true;
    try {
      for (const action of queuedActions) {
        try {
          if (action.type === "delete-for-me") {
            await apiFetch(`/messages/${action.messageId}/for-me`, {
              method: "DELETE",
            });
          } else {
            const payload = await apiFetch<{ message: ChatMessage }>(`/messages/${action.messageId}`, {
              method: "DELETE",
            });
            setMessages((current) => mergeMessage(current, payload.message));
            setMessageInfo((current) => (current?.id === payload.message.id ? payload.message : current));
          }

          removeQueuedChatAction(action.id);
        } catch (error) {
          if (error instanceof ApiError && error.status === 0) {
            return;
          }

          removeQueuedChatAction(action.id);
          toast.error(getUserFacingErrorMessage(error, "A queued chat action could not be completed."));
        }
      }
    } finally {
      actionQueueFlushInFlightRef.current = false;
    }
  }, [chatId, connected]);

  const markAllRead = useCallback(async () => {
    try {
      await apiFetch("/messages/read-all", {
        method: "POST",
        body: { chatId },
      });
      markChatReadInCaches(chatId);
      const readAt = new Date().toISOString();
      setMessages((current) =>
        current.map((message) =>
          message.senderId === currentUserId || message.isReadByViewer
            ? message
            : {
                ...message,
                isReadByViewer: true,
                readsCount: message.readsCount + 1,
                reads: [
                  ...message.reads,
                  {
                    userId: currentUserId,
                    readAt,
                    user: getUserSnapshot(currentUserId),
                  },
                ],
              },
        ),
      );
      setInitialUnreadMessageId(null);
    } catch {
      // ignore background read sync errors
    }
  }, [chatId, currentUserId, getUserSnapshot]);

  const jumpToMessage = useCallback((messageId: string) => {
    const node = messageRefs.current[messageId];
    if (!node) {
      return;
    }

    node.scrollIntoView({ block: "center", behavior: "smooth" });
    node.classList.add("ring-2", "ring-primary/60");
    window.setTimeout(() => {
      node.classList.remove("ring-2", "ring-primary/60");
    }, 1400);
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (authLoading || !authenticated) {
      return;
    }

    conversationHydratedRef.current = false;
    serverMessagesLoadedRef.current = false;
    const cachedSnapshot = readChatConversationSnapshot(chatId);
    const cachedMessages = cachedSnapshot?.messages ?? [];
    snapshotCanPersistEmptyRef.current = Boolean(cachedSnapshot && cachedSnapshot.messages.length === 0);
    setOfflineChat(cachedSnapshot?.chat ?? null);
    messagesRef.current = cachedMessages;
    setMessages(cachedMessages);
    setPagination(cachedSnapshot?.pagination ?? null);
    setInitialUnreadMessageId(cachedSnapshot?.initialUnreadMessageId ?? null);
    setLoadingMessages(!cachedSnapshot);
    setReplyingTo(null);
    setEditingMessage(null);
    setSearchQuery("");
    setSearchOpen(false);
    setSettingsOpen(false);
    setTypingUsers([]);
    setShowScrollButton(false);
    setNewMessageCount(0);
    setConnectionNotice(null);
    historyWarmupRef.current = false;
    latestSyncAtRef.current = 0;
    shouldStickToBottomRef.current = true;
    scrollIntentRef.current = "initial";
    conversationHydratedRef.current = true;
    void loadMessages(1, "replace", {
      silent: Boolean(cachedSnapshot),
      preserveViewport: false,
    });
  }, [authLoading, authenticated, chatId, loadMessages]);

  useEffect(() => {
    if (!conversationHydratedRef.current) {
      return;
    }

    if (loadingMessages && messages.length === 0) {
      return;
    }

    if (!serverMessagesLoadedRef.current && messages.length === 0 && !snapshotCanPersistEmptyRef.current) {
      return;
    }

    writeChatConversationSnapshot(chatId, {
      chat,
      messages,
      pagination,
      initialUnreadMessageId,
    });
  }, [chat, chatId, initialUnreadMessageId, loadingMessages, messages, pagination]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    return subscribeToChatConversationSnapshot(chatId, (snapshot) => {
      if (!snapshot) {
        return;
      }

      setMessages((current) => {
        const merged = mergeMessageCollection(current, snapshot.messages);
        if (areMessageCollectionsEquivalent(current, merged)) {
          return current;
        }

        traceRealtimeLifecycle("chat-room:local-store-sync", {
          chatId,
          currentCount: current.length,
          nextCount: merged.length,
        });
        return merged;
      });
      setPagination((current) => {
        if (!snapshot.pagination) {
          return current;
        }

        return current &&
          current.page === snapshot.pagination.page &&
          current.limit === snapshot.pagination.limit &&
          current.total === snapshot.pagination.total &&
          current.totalPages === snapshot.pagination.totalPages &&
          current.hasNextPage === snapshot.pagination.hasNextPage &&
          current.hasPreviousPage === snapshot.pagination.hasPreviousPage
          ? current
          : snapshot.pagination;
      });
      setInitialUnreadMessageId(snapshot.initialUnreadMessageId);
      setOfflineChat((current) => {
        if (!snapshot.chat) {
          return current;
        }

        return areChatDetailsEquivalent(current, snapshot.chat) ? current : snapshot.chat;
      });
    });
  }, [chatId]);

  useEffect(() => {
    if (!chatData?.chat) {
      return;
    }

    setOfflineChat(chatData.chat);
    setChatConversationDetail(chatId, chatData.chat);
  }, [chatData?.chat, chatId]);

  useEffect(() => {
    if (connected) {
      setConnectionNotice(null);
    }
  }, [connected]);

  useEffect(() => {
    return () => {
      if (chatActivityRefreshTimeoutRef.current) {
        window.clearTimeout(chatActivityRefreshTimeoutRef.current);
        chatActivityRefreshTimeoutRef.current = null;
      }
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!messages.length) {
      return;
    }

    if (prependAnchorRef.current && listRef.current) {
      listRef.current.scrollTop =
        listRef.current.scrollHeight - prependAnchorRef.current.scrollHeight + prependAnchorRef.current.scrollTop;
      prependAnchorRef.current = null;
      scrollIntentRef.current = "idle";
      return;
    }

    if (activeChatMessageId) {
      jumpToMessage(activeChatMessageId);
      return;
    }

    const nextScrollIntent = scrollIntentRef.current;
    scrollIntentRef.current = "idle";

    if (nextScrollIntent === "initial") {
      scrollToBottom("auto");
      window.setTimeout(() => {
        void markAllRead();
      }, 0);
      return;
    }

    if (nextScrollIntent === "bottom") {
      scrollToBottom();
      window.setTimeout(() => {
        void markAllRead();
      }, 0);
    }
  }, [activeChatMessageId, jumpToMessage, markAllRead, messages, scrollToBottom]);

  const handleIncomingMessage = useCallback((payload: ChatMessage) => {
    const normalizedPayload = normalizeResponsePayload(payload);

    if (normalizedPayload.chatId !== chatId) {
      return;
    }

    const nearBottom = isNearBottom();
    scrollIntentRef.current = nearBottom || normalizedPayload.senderId === currentUserId ? "bottom" : "preserve";
    const clientMessageId =
      typeof normalizedPayload.metadata.clientMessageId === "string"
        ? normalizedPayload.metadata.clientMessageId
        : null;
    if (clientMessageId) {
      const pending = pendingAttachmentUploadsRef.current.get(clientMessageId);
      if (pending) {
        URL.revokeObjectURL(pending.tempUrl);
        pendingAttachmentUploadsRef.current.delete(clientMessageId);
      }
    }

    setMessages((current) =>
      mergeMessage(
        current.filter((message) => !isMatchingPendingMessage(message, normalizedPayload)),
        normalizedPayload,
      ),
    );

    if (normalizedPayload.senderId !== currentUserId) {
      if (nearBottom) {
        setConnectionNotice(null);
      } else {
        setShowScrollButton(true);
        setNewMessageCount((count) => count + 1);
      }
    }
  }, [chatId, currentUserId, isNearBottom]);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    let cancelled = false;
    void readOfflineOutboxRecords(user.id)
      .then((records) => {
        if (cancelled) {
          return;
        }

        const queuedItems = records.filter(
          (record): record is OfflineChatAttachmentRecord | OfflineChatTextRecord =>
            (record.kind === "CHAT_ATTACHMENT" || record.kind === "CHAT_TEXT") &&
            record.payload.chatId === chatId,
        );
        const queuedAttachments = queuedItems.filter(
          (record): record is OfflineChatAttachmentRecord =>
            record.kind === "CHAT_ATTACHMENT",
        );
        queuedAttachments.forEach((record) => {
          if (pendingAttachmentUploadsRef.current.has(record.payload.tempId) || record.files.length === 0) {
            return;
          }

          const file = restoreOfflineFile(record.files[0]!);
          const tempUrl = URL.createObjectURL(file);
          const uploadedMedia = record.uploadedMedia[0];
          pendingAttachmentUploadsRef.current.set(record.payload.tempId, {
            file,
            messageType: record.payload.messageType,
            caption: record.payload.caption,
            replyToId: record.payload.replyToId ?? undefined,
            expiresAt: record.payload.expiresAt,
            metadata: record.payload.metadata,
            tempUrl,
            failureMessage:
              record.payload.messageType === "AUDIO" && record.payload.metadata.voiceMessage
                ? "Couldn't send the voice message. Tap to retry."
                : "Couldn't send this attachment. Tap to retry.",
            uploadedMediaId: uploadedMedia?.id,
            uploadedMediaUrl: uploadedMedia?.url,
            createdAt: record.createdAt,
            durablyQueued: true,
          });
          setMessages((current) => {
            if (current.some((message) => message.id === record.payload.tempId)) {
              return current;
            }

            return mergeMessage(current, {
              id: record.payload.tempId,
              chatId,
              senderId: currentUserId,
              type: record.payload.messageType,
              content: record.payload.caption,
              mediaUrl: tempUrl,
              metadata: record.payload.metadata,
              replyToId: record.payload.replyToId,
              createdAt: record.createdAt,
              updatedAt: record.createdAt,
              editedAt: null,
              deletedAt: null,
              isDeleted: false,
              expiresAt: record.payload.expiresAt,
              forwardedCount: 0,
              sender: {
                id: currentUserId,
                username: user.username,
                profilePictureUrl: user.profilePictureUrl,
              },
              reads: [],
              reactions: [],
              replyTo: null,
              isReadByViewer: true,
              reactionsCount: 0,
              readsCount: 1,
              starsCount: 0,
              starredByViewer: false,
              playedByViewer: record.payload.messageType === "AUDIO",
              deliveryStatus: "sent",
              clientStatus: "queued",
            });
          });
        });
        const queuedTextMessages = queuedItems.filter(
          (record): record is OfflineChatTextRecord => record.kind === "CHAT_TEXT",
        );
        queuedTextMessages.forEach((record) => {
          setMessages((current) => {
            if (current.some((message) => message.id === record.payload.tempId)) {
              return current;
            }

            return mergeMessage(current, {
              id: record.payload.tempId,
              chatId,
              senderId: currentUserId,
              type: "TEXT",
              content: record.payload.content,
              mediaUrl: null,
              metadata: {},
              replyToId: record.payload.replyToId,
              createdAt: record.createdAt,
              updatedAt: record.createdAt,
              editedAt: null,
              deletedAt: null,
              isDeleted: false,
              expiresAt: record.payload.expiresAt,
              forwardedCount: 0,
              sender: {
                id: currentUserId,
                username: user.username,
                profilePictureUrl: user.profilePictureUrl,
              },
              reads: [],
              reactions: [],
              replyTo: null,
              isReadByViewer: true,
              reactionsCount: 0,
              readsCount: 1,
              starsCount: 0,
              starredByViewer: false,
              playedByViewer: false,
              deliveryStatus: "sent",
              clientStatus: "queued",
            });
          });
        });
      })
      .catch((error) => {
        Sentry.captureException(error, {
          tags: {
            feature: "chat-offline-outbox-read",
          },
        });
      });

    return () => {
      cancelled = true;
    };
  }, [chatId, currentUserId, user?.id, user?.profilePictureUrl, user?.username]);

  useEffect(() => {
    const handleOfflineMessageSent = (event: Event) => {
      const detail = (event as CustomEvent<{
        chatId: string;
        tempId: string;
        message: ChatMessage;
      }>).detail;
      if (!detail || detail.chatId !== chatId) {
        return;
      }

      const pending = pendingAttachmentUploadsRef.current.get(detail.tempId);
      if (pending) {
        URL.revokeObjectURL(pending.tempUrl);
        pendingAttachmentUploadsRef.current.delete(detail.tempId);
      }
      setMessages((current) => mergeMessage(
        current.filter((message) => message.id !== detail.tempId),
        normalizeResponsePayload(detail.message),
      ));
    };
    const handleOfflineReactionSent = (event: Event) => {
      const detail = (event as CustomEvent<{
        messageId: string;
        payload?: {
          message?: ChatMessage;
        };
      }>).detail;
      if (detail?.payload?.message) {
        setMessages((current) => mergeMessage(current, normalizeResponsePayload(detail.payload!.message!)));
      }
    };

    window.addEventListener(OFFLINE_CHAT_MESSAGE_SENT_EVENT, handleOfflineMessageSent);
    window.addEventListener(OFFLINE_CHAT_REACTION_SENT_EVENT, handleOfflineReactionSent);
    return () => {
      window.removeEventListener(OFFLINE_CHAT_MESSAGE_SENT_EVENT, handleOfflineMessageSent);
      window.removeEventListener(OFFLINE_CHAT_REACTION_SENT_EVENT, handleOfflineReactionSent);
    };
  }, [chatId]);

  const flushQueuedMessages = useCallback(async () => {
    if (!connected || outboxFlushInFlightRef.current) {
      return;
    }

    const queuedMessages = readQueuedTextMessages(chatId);
    if (queuedMessages.length === 0) {
      return;
    }

    outboxFlushInFlightRef.current = true;
    try {
      for (const queuedMessage of queuedMessages) {
        try {
          const payload = await apiFetch<{ message: ChatMessage }>("/messages", {
            method: "POST",
            body: {
              chatId,
              clientRequestId: queuedMessage.tempId,
              type: "TEXT",
              content: queuedMessage.content,
              replyToId: queuedMessage.replyToId ?? undefined,
              expiresAt: queuedMessage.expiresAt ?? undefined,
            },
          });

          removeQueuedTextMessage(chatId, queuedMessage.tempId);
          setMessages((current) =>
            mergeMessage(
              current.filter((message) => message.id !== queuedMessage.tempId),
              payload.message,
            ),
          );
        } catch (error) {
          if (error instanceof ApiError && error.status === 0) {
            return;
          }

          removeQueuedTextMessage(chatId, queuedMessage.tempId);
          setMessages((current) =>
            current.map((message) =>
              message.id === queuedMessage.tempId
                ? {
                    ...message,
                    clientStatus: "failed",
                  }
                : message,
            ),
          );
        }
      }
    } finally {
      outboxFlushInFlightRef.current = false;
    }
  }, [chatId, connected]);

  useEffect(() => {
    if (!authenticated) {
      return;
    }

    void flushQueuedMessages();
    void flushQueuedChatActions();
  }, [authenticated, flushQueuedChatActions, flushQueuedMessages]);

  useEffect(() => {
    if (!authenticated || !connected) {
      return;
    }

    void flushQueuedChatActions();
  }, [authenticated, connected, flushQueuedChatActions]);

  useEffect(() => {
    if (connected) {
      return;
    }

    remoteTypingTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    remoteTypingTimersRef.current.clear();
    remoteTypingUsernamesRef.current.clear();
    setTypingUsers([]);
  }, [connected]);

  useEffect(() => {
    const handleReconnect = () => {
      void flushQueuedMessages();
      void flushQueuedChatActions();
      void syncLatestMessages();
    };

    window.addEventListener("online", handleReconnect);
    return () => {
      window.removeEventListener("online", handleReconnect);
    };
  }, [flushQueuedChatActions, flushQueuedMessages, syncLatestMessages]);

  useEffect(() => {
    if (!connected) {
      return;
    }

    void warmCachedHistory();
  }, [connected, warmCachedHistory]);

  const handleChatActivity = useCallback((payload: { chatId: string }) => {
    if (payload.chatId !== chatId) {
      return;
    }

    if (chatActivityRefreshTimeoutRef.current) {
      window.clearTimeout(chatActivityRefreshTimeoutRef.current);
    }

    chatActivityRefreshTimeoutRef.current = window.setTimeout(() => {
      chatActivityRefreshTimeoutRef.current = null;
      void refreshChatData();
    }, 180);
  }, [chatId, refreshChatData]);

  const handleMessageRead = useCallback((payload: { chatId?: string; messageId: string; userId: string; readAt: string }) => {
    if (payload.chatId && payload.chatId !== chatId) {
      return;
    }

    setMessages((current) =>
      current.map((message) =>
        message.id !== payload.messageId
          ? message
          : applyMessageReadReceipt(
              message,
              payload,
              currentUserId,
              participantIdsRef.current.length > 0 ? participantIdsRef.current : [currentUserId],
              getUserSnapshotRef.current,
            ),
      ),
    );
    if (payload.userId === currentUserId) {
      setInitialUnreadMessageId(null);
    }
  }, [chatId, currentUserId]);

  const handleMessagePlayed = useCallback((payload: ChatMessage) => {
    if (payload.chatId !== chatId) {
      return;
    }

    setMessages((current) => mergeMessage(current, payload));
  }, [chatId]);

  const handleMessageUpdate = useCallback((payload: ChatMessage) => {
    if (payload.chatId !== chatId) {
      return;
    }

    setMessages((current) => mergeMessage(current, normalizeResponsePayload(payload)));
  }, [chatId]);

  const handleMessageDelivered = useCallback((payload: { chatId?: string; messageId: string; userIds?: string[] }) => {
    if (payload.chatId && payload.chatId !== chatId) {
      return;
    }

    if (!payload.userIds?.some((userId) => userId !== currentUserId)) {
      return;
    }

    setMessages((current) =>
      current.map((message) => {
        if (message.id !== payload.messageId || message.senderId !== currentUserId) {
          return message;
        }

        return applyMessageDeliveredReceipt(
          message,
          payload,
          currentUserId,
          participantIdsRef.current.length > 0 ? participantIdsRef.current : [currentUserId],
        );
      }),
    );
  }, [chatId, currentUserId]);

  const handlePresence = useCallback((payload: { userId: string; online: boolean; lastActive?: string | null }) => {
    const applyPresence = (current: ChatDetail): ChatDetail => {
      let changed = false;
      const members = current.members.map((member) => {
        if (member.userId !== payload.userId) {
          return member;
        }

        const nextLastActive = payload.online
          ? member.user.lastActive
          : pickLaterPresenceTimestamp(member.user.lastActive, payload.lastActive);
        if (member.user.isOnline === payload.online && member.user.lastActive === nextLastActive) {
          return member;
        }

        changed = true;
        return {
          ...member,
          user: {
            ...member.user,
            isOnline: payload.online,
            lastActive: nextLastActive,
          },
        };
      });

      return changed ? { ...current, members } : current;
    };

    setChatData((current) =>
      current
        ? (() => {
            const chat = applyPresence(current.chat);
            return chat === current.chat ? current : { chat };
          })()
        : current,
    );
    setOfflineChat((current) => {
      if (!current) {
        return current;
      }

      const chat = applyPresence(current);
      return chat === current ? current : chat;
    });
  }, [setChatData]);

  const clearTypingRetryTimer = useCallback(() => {
    if (typingRetryTimerRef.current !== null) {
      window.clearTimeout(typingRetryTimerRef.current);
      typingRetryTimerRef.current = null;
    }
  }, []);

  const refreshTypingUsersFromRef = useCallback(() => {
    setTypingUsers(Array.from(remoteTypingUsernamesRef.current.values()));
  }, []);

  const clearRemoteTypingUser = useCallback((userId: string) => {
    const timer = remoteTypingTimersRef.current.get(userId);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      remoteTypingTimersRef.current.delete(userId);
    }

    if (remoteTypingUsernamesRef.current.delete(userId)) {
      refreshTypingUsersFromRef();
    }
  }, [refreshTypingUsersFromRef]);

  const clearAllRemoteTypingUsers = useCallback(() => {
    remoteTypingTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    remoteTypingTimersRef.current.clear();
    if (remoteTypingUsernamesRef.current.size > 0) {
      remoteTypingUsernamesRef.current.clear();
      setTypingUsers([]);
    }
  }, []);

  const registerRemoteTypingUser = useCallback((payload: { userId: string; username: string }) => {
    remoteTypingUsernamesRef.current.set(payload.userId, payload.username);
    const existingTimer = remoteTypingTimersRef.current.get(payload.userId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }

    remoteTypingTimersRef.current.set(
      payload.userId,
      window.setTimeout(() => clearRemoteTypingUser(payload.userId), REMOTE_TYPING_TTL_MS),
    );
    refreshTypingUsersFromRef();
  }, [clearRemoteTypingUser, refreshTypingUsersFromRef]);

  const handleTypingStart = useCallback((payload: { chatId: string; userId: string; username: string }) => {
    if (payload.chatId !== chatId || payload.userId === currentUserId) {
      return;
    }

    traceRealtimeLifecycle("typing:receive_start", {
      chatId,
      userId: payload.userId,
      socketId: socket?.id ?? null,
    });
    registerRemoteTypingUser(payload);
    handlePresence({ userId: payload.userId, online: true });
  }, [chatId, currentUserId, handlePresence, registerRemoteTypingUser, socket?.id]);

  const handleTypingStop = useCallback((payload: { chatId: string; userId: string; username: string }) => {
    if (payload.chatId !== chatId || payload.userId === currentUserId) {
      return;
    }

    traceRealtimeLifecycle("typing:receive_stop", {
      chatId,
      userId: payload.userId,
      socketId: socket?.id ?? null,
    });
    clearRemoteTypingUser(payload.userId);
  }, [chatId, clearRemoteTypingUser, currentUserId, socket?.id]);

  useEffect(() => {
    if (!socket) {
      return;
    }

    const roomLeaveTimers = roomLeaveTimersRef.current;
    const pendingLeaveTimer = roomLeaveTimers.get(chatId);
    if (pendingLeaveTimer !== undefined) {
      window.clearTimeout(pendingLeaveTimer);
      roomLeaveTimers.delete(chatId);
    }
    roomJoinAckAtRef.current = 0;
    let roomJoinRetryTimer: number | null = null;
    let roomIntegrityTimer: number | null = null;

    const clearRoomJoinRetry = () => {
      if (roomJoinRetryTimer !== null) {
        window.clearTimeout(roomJoinRetryTimer);
        roomJoinRetryTimer = null;
      }
    };

    const scheduleRoomJoinRetry = (reason: string) => {
      clearRoomJoinRetry();
      roomJoinRetryTimer = window.setTimeout(() => {
        requestRoomJoin(reason);
      }, 1500);
    };

    const requestRoomJoin = (reason: string) => {
      const attempt = roomJoinAttemptRef.current + 1;
      roomJoinAttemptRef.current = attempt;
      traceRealtimeLifecycle("chat-room:join_attempt", {
        chatId,
        reason,
        socketId: socket.id ?? null,
        connected: socket.connected,
        attempt,
      });

      if (!socket.connected) {
        scheduleRoomJoinRetry("socket-not-connected");
        return;
      }

      socket.timeout(4_000).emit(
        "join_chat",
        { chatId },
        (error: Error | null, ack?: { ok?: boolean; chatId?: string; at?: string }) => {
          if (attempt !== roomJoinAttemptRef.current) {
            return;
          }

          if (error || !ack?.ok || ack.chatId !== chatId) {
            traceRealtimeLifecycle("chat-room:join_failed", {
              chatId,
              reason,
              socketId: socket.id ?? null,
              error: error instanceof Error ? error.message : error ? String(error) : null,
              ackOk: Boolean(ack?.ok),
              ackChatId: ack?.chatId ?? null,
            });
            scheduleRoomJoinRetry("join-ack-missed");
            return;
          }

          clearRoomJoinRetry();
          roomJoinAckAtRef.current = Date.now();
          traceRealtimeLifecycle("chat-room:join_ack", {
            chatId,
            reason,
            socketId: socket.id ?? null,
            serverAt: ack.at ?? null,
          });
          if (typingIntentRef.current) {
            typingStateRef.current = false;
            emitTypingRef.current?.(true, "room-join", { force: true });
          }
          void syncLatestMessages();
        },
      );
    };

    const handleSocketConnect = () => {
      requestRoomJoin("socket-connect");
      void refreshChatData();
      void flushQueuedMessages();
      void flushQueuedChatActions();
    };
    const handleChatDeleted = (payload: { chatId: string }) => {
      if (payload.chatId !== chatId) {
        return;
      }

      toast("This group is no longer available.");
      closeChat();
    };
    const handleUserOnline = ({ userId }: { userId: string }) => handlePresence({ userId, online: true });
    const handleUserOffline = ({ userId, lastActive }: { userId: string; lastActive?: string | null }) =>
      handlePresence({ userId, online: false, lastActive });
    const handlePresenceState = (payload: { users?: Array<{ userId: string; online: boolean; lastActive?: string | null }> }) => {
      payload.users?.forEach(handlePresence);
    };
    const handleResume = () => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }

      requestRoomJoin("resume");
      void syncLatestMessages();
    };

    requestRoomJoin("mount");
    roomIntegrityTimer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }

      if (!socket.connected || Date.now() - roomJoinAckAtRef.current > 45_000) {
        requestRoomJoin("integrity-check");
      }
    }, 30_000);
    socket.on("message_receive", handleIncomingMessage);
    socket.on("message_send", handleIncomingMessage);
    socket.on("message_reaction", handleMessageUpdate);
    socket.on("message_update", handleMessageUpdate);
    socket.on("message_played", handleMessagePlayed);
    socket.on("message_delivered", handleMessageDelivered);
    socket.on("chat_activity", handleChatActivity);
    socket.on("message_read", handleMessageRead);
    socket.on("typing_start", handleTypingStart);
    socket.on("typing_stop", handleTypingStop);
    socket.on("user_online", handleUserOnline);
    socket.on("user_offline", handleUserOffline);
    socket.on("presence_state", handlePresenceState);
    socket.on("chat_deleted", handleChatDeleted);
    socket.on("connect", handleSocketConnect);
    window.addEventListener("focus", handleResume);
    window.addEventListener("online", handleResume);
    document.addEventListener("visibilitychange", handleResume);

    return () => {
      clearRoomJoinRetry();
      if (roomIntegrityTimer !== null) {
        window.clearInterval(roomIntegrityTimer);
      }
      const leaveTimer = window.setTimeout(() => {
        roomLeaveTimers.delete(chatId);
        clearAllRemoteTypingUsers();
        if (socket.connected) {
          traceRealtimeLifecycle("chat-room:leave", {
            chatId,
            socketId: socket.id ?? null,
          });
          socket.timeout(1_500).emit("leave_chat", { chatId }, () => undefined);
        }
      }, 750);
      roomLeaveTimers.set(chatId, leaveTimer);
      socket.off("message_receive", handleIncomingMessage);
      socket.off("message_send", handleIncomingMessage);
      socket.off("message_reaction", handleMessageUpdate);
      socket.off("message_update", handleMessageUpdate);
      socket.off("message_played", handleMessagePlayed);
      socket.off("message_delivered", handleMessageDelivered);
      socket.off("chat_activity", handleChatActivity);
      socket.off("message_read", handleMessageRead);
      socket.off("typing_start", handleTypingStart);
      socket.off("typing_stop", handleTypingStop);
      socket.off("user_online", handleUserOnline);
      socket.off("user_offline", handleUserOffline);
      socket.off("presence_state", handlePresenceState);
      socket.off("chat_deleted", handleChatDeleted);
      socket.off("connect", handleSocketConnect);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("online", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [
    chatId,
    clearAllRemoteTypingUsers,
    closeChat,
    handleIncomingMessage,
    handleChatActivity,
    handleMessageUpdate,
    handleMessagePlayed,
    handleMessageDelivered,
    handleMessageRead,
    handlePresence,
    handleTypingStart,
    handleTypingStop,
    flushQueuedMessages,
    loadMessages,
    flushQueuedChatActions,
    refreshChatData,
    syncLatestMessages,
    socket,
  ]);

  function emitTyping(active: boolean, reason = "draft", options: { force?: boolean } = {}) {
    typingIntentRef.current = active;
    const now = Date.now();
    const shouldSend =
      options.force ||
      typingStateRef.current !== active ||
      (active && now - typingLastEmitAtRef.current >= LOCAL_TYPING_KEEPALIVE_MS);

    if (!shouldSend) {
      return;
    }

    clearTypingRetryTimer();

    if (!socket || !socket.connected) {
      typingStateRef.current = active;
      traceRealtimeLifecycle("typing:emit_deferred", {
        chatId,
        active,
        reason,
      });
      return;
    }

    typingStateRef.current = active;
    typingLastEmitAtRef.current = now;
    const eventName = active ? "typing_start" : "typing_stop";
    traceRealtimeLifecycle("typing:emit", {
      chatId,
      active,
      reason,
      socketId: socket.id ?? null,
    });

    socket.timeout(LOCAL_TYPING_ACK_TIMEOUT_MS).emit(
      eventName,
      { chatId },
      (error: Error | null, ack?: { ok?: boolean; chatId?: string; active?: boolean; at?: string }) => {
        if (!error && ack?.ok && ack.chatId === chatId) {
          traceRealtimeLifecycle("typing:ack", {
            chatId,
            active,
            reason,
            socketId: socket.id ?? null,
            serverAt: ack.at ?? null,
          });
          return;
        }

        traceRealtimeLifecycle("typing:ack_missed", {
          chatId,
          active,
          reason,
          socketId: socket.id ?? null,
          error: error instanceof Error ? error.message : error ? String(error) : null,
          ackOk: Boolean(ack?.ok),
          ackChatId: ack?.chatId ?? null,
        });

        if (!active || !typingIntentRef.current) {
          return;
        }

        clearTypingRetryTimer();
        typingRetryTimerRef.current = window.setTimeout(() => {
          typingStateRef.current = false;
          emitTyping(true, "ack-retry", { force: true });
        }, 1_200);
      },
    );
  }
  emitTypingRef.current = emitTyping;

  function handleDraftChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    setDraft(value);
    emitTyping(Boolean(value.trim()), "draft");
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    if (value.trim()) {
      typingTimeoutRef.current = window.setTimeout(() => emitTyping(false), 1500);
    }
  }

  useEffect(() => {
    return () => {
      clearTypingRetryTimer();
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }

      if (typingIntentRef.current || typingStateRef.current) {
        socket?.timeout(1_500).emit("typing_stop", { chatId }, () => undefined);
        typingIntentRef.current = false;
        typingStateRef.current = false;
      }
    };
  }, [chatId, clearTypingRetryTimer, socket]);

  async function sendTextMessage() {
    const content = draft.trim();
    if (!content) {
      return;
    }
    if (!textMessagesEnabled) {
      toast.error("Chat messaging is temporarily unavailable.");
      return;
    }

    if (editingMessage) {
      try {
        const payload = await apiFetch<{ message: ChatMessage }>(`/messages/${editingMessage.id}`, {
          method: "PATCH",
          body: { content },
        });
        setMessages((current) => mergeMessage(current, payload.message));
        setEditingMessage(null);
        setReplyingTo(null);
        setDraft("");
      } catch (error) {
        toast.error(getUserFacingErrorMessage(error, "Unable to edit the message."));
      }
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const expiresAt = getExpiresAtValue();
    const replyToId = replyingTo?.id ?? null;
    const replyPreview = replyingTo
      ? {
          id: replyingTo.id,
          content: replyingTo.content,
          sender: replyingTo.sender,
        }
      : null;

    setMessages((current) => [
      ...current,
      {
        id: tempId,
        chatId,
        senderId: currentUserId,
        type: "TEXT",
        content,
        mediaUrl: null,
        metadata: {},
        replyToId,
        createdAt,
        updatedAt: createdAt,
        editedAt: null,
        deletedAt: null,
        isDeleted: false,
        expiresAt,
        forwardedCount: 0,
        sender: {
          id: currentUserId,
          username: user?.username ?? "me",
          profilePictureUrl: user?.profilePictureUrl ?? null,
        },
        reads: [
          {
            userId: currentUserId,
            readAt: createdAt,
            user: getUserSnapshot(currentUserId),
          },
        ],
        reactions: [],
        replyTo: replyPreview,
        isReadByViewer: true,
        reactionsCount: 0,
        readsCount: 1,
        starsCount: 0,
        starredByViewer: false,
        playedByViewer: false,
        deliveryStatus: "sent",
        clientStatus: "sending",
      },
    ]);
    setDraft("");
    setReplyingTo(null);
    emitTyping(false);
    window.setTimeout(() => scrollToBottom(), 30);

    try {
      const payload = await apiFetch<{ message: ChatMessage }>("/messages", {
        method: "POST",
        body: {
          chatId,
          clientRequestId: tempId,
          type: "TEXT",
          content,
          replyToId: replyToId ?? undefined,
          expiresAt: expiresAt ?? undefined,
        },
      });
      handleIncomingMessage(payload.message);
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        if (!user?.id) {
          setMessages((current) =>
            current.map((message) =>
              message.id === tempId
                ? {
                    ...message,
                    clientStatus: "failed",
                  }
                : message,
            ),
          );
          toast.error("Couldn't send this message. Check your connection and try again.");
          return;
        }
        await saveOfflineOutboxRecord({
          id: tempId,
          kind: "CHAT_TEXT",
          userId: user.id,
          payload: {
            tempId,
            chatId,
            content,
            replyToId,
            expiresAt,
          },
          files: [],
          uploadedMedia: [],
          createdAt,
          attempts: 0,
          lastError: null,
        });
        setMessages((current) =>
          current.map((message) =>
            message.id === tempId
              ? {
                  ...message,
                  clientStatus: "queued",
                }
              : message,
          ),
        );
        toast("Message queued. It will send when the connection comes back.");
        return;
      }

      setMessages((current) =>
        current.map((message) =>
          message.id === tempId
            ? {
                ...message,
                clientStatus: "failed",
              }
            : message,
        ),
      );
      toast.error(getUserFacingErrorMessage(error, "Unable to send the message."));
    }
  }

  async function handleCreateTransferPin() {
    if (transferPinSetup.length !== 6 || transferPinConfirm.length !== 6) {
      toast.error("Enter and confirm the same 6-digit transfer PIN.");
      return;
    }

    if (transferPinSetup !== transferPinConfirm) {
      toast.error("The two transfer PIN entries do not match.");
      return;
    }

    setSendingTransfer(true);
    try {
      const payload = await apiFetch<{ wallet: WalletSummaryPayload["wallet"] }>("/wallet/pin", {
        method: "POST",
        body: {
          pin: transferPinSetup,
          confirmPin: transferPinConfirm,
        },
      });
      setWalletData((current) => ({
        wallet: payload.wallet,
        recentTransfers: current?.recentTransfers ?? [],
      }));
      setTransferPin(transferPinSetup);
      setTransferPinSetup("");
      setTransferPinConfirm("");
      setSendMoneyStep("pin");
      toast.success("Your 6-digit transfer PIN is ready.");
      void refreshWallet();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to save your transfer PIN."));
    } finally {
      setSendingTransfer(false);
    }
  }

  function handleAdvanceSendMoneyStep() {
    if (!canSendNotsipTransfer) {
      toast.error("NotsipBooks can only be sent inside direct chats.");
      return;
    }

    if (!transferAmount.trim()) {
      toast.error("Enter the amount of NotsipBooks to send.");
      return;
    }

    if (walletData?.wallet.transferPinConfigured === false) {
      setSendMoneyStep("setup");
      return;
    }

    transferClientRequestIdRef.current ??= crypto.randomUUID();
    setSendMoneyStep("pin");
  }

  async function handleSendNotsipTransfer() {
    if (!canSendNotsipTransfer || !otherMember) {
      toast.error("NotsipBooks can only be sent inside direct chats.");
      return;
    }

    if (!transferAmount.trim()) {
      toast.error("Enter the amount of NotsipBooks to send.");
      return;
    }

    if (transferPin.length !== 6) {
      toast.error("Enter your 6-digit transfer PIN.");
      return;
    }

    setSendingTransfer(true);
    const clientRequestId = (transferClientRequestIdRef.current ??= crypto.randomUUID());
    try {
      const payload = await apiFetch<{
        wallet: WalletSummaryPayload["wallet"];
        transfer: {
          id: string;
          reference: string;
          amountNotsip: string;
        };
        message: ChatMessage | null;
      }>("/wallet/transfers/chat", {
        method: "POST",
        headers: {
          "Idempotency-Key": clientRequestId,
        },
        body: {
          chatId,
          amount: transferAmount,
          pin: transferPin,
        },
      });

      setWalletData((current) => ({
        wallet: payload.wallet,
        recentTransfers: current?.recentTransfers ?? [],
      }));
      if (payload.message) {
        handleIncomingMessage(payload.message);
      }
      setSendMoneyOpen(false);
      transferClientRequestIdRef.current = null;
      toast.success(`Payment completed: ${payload.transfer.amountNotsip} NB to @${otherMember.user.username}. FT Id ${payload.transfer.reference}.`);
      void refreshWallet();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to send NotsipBooks."));
    } finally {
      setSendingTransfer(false);
    }
  }

  async function deliverPendingAttachment(tempId: string) {
    const pending = pendingAttachmentUploadsRef.current.get(tempId);
    if (!pending) {
      return;
    }
    const pendingIsVoiceMessage = pending.messageType === "AUDIO" && pending.metadata.voiceMessage === true;
    if (pendingIsVoiceMessage ? !voiceMessagesEnabled : !attachmentsEnabled) {
      toast.error(
        pendingIsVoiceMessage
          ? "Voice messages are temporarily unavailable."
          : "Chat attachments are temporarily unavailable.",
      );
      return;
    }

    setMessages((current) =>
      current.map((message) =>
        message.id === tempId
          ? {
              ...message,
              clientStatus: "sending",
            }
          : message,
      ),
    );
    setUploadingLabel(pending.messageType === "AUDIO" && pending.metadata.voiceMessage ? "voice" : "attachment");

    try {
      if (!pending.uploadedMediaId || !pending.uploadedMediaUrl) {
        const uploadedMedia = await uploadMedia(pending.file, pending.failureMessage);
        pending.uploadedMediaId = uploadedMedia.id;
        pending.uploadedMediaUrl = uploadedMedia.url;
      }
      const payload = await apiFetch<{ message: ChatMessage }>("/messages", {
        method: "POST",
        body: {
          chatId,
          clientRequestId: tempId,
          type: pending.messageType,
          content: pending.caption ?? undefined,
          mediaUrl: pending.uploadedMediaUrl,
          replyToId: pending.replyToId,
          metadata: pending.metadata,
          expiresAt: pending.expiresAt ?? undefined,
        },
      });
      URL.revokeObjectURL(pending.tempUrl);
      pendingAttachmentUploadsRef.current.delete(tempId);
      setMessages((current) => current.filter((message) => message.id !== tempId));
      handleIncomingMessage(payload.message);
    } catch (error) {
      if (!pendingAttachmentUploadsRef.current.has(tempId)) {
        return;
      }
      if (isNetworkConnectionError(error) && user?.id) {
        const uploadedMedia =
          pending.uploadedMediaId && pending.uploadedMediaUrl
            ? [
                {
                  fileIndex: 0,
                  id: pending.uploadedMediaId,
                  url: pending.uploadedMediaUrl,
                  type: pending.messageType as "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT",
                },
              ]
            : [];
        try {
          await saveOfflineOutboxRecord({
            id: tempId,
            kind: "CHAT_ATTACHMENT",
            userId: user.id,
            payload: {
              tempId,
              chatId,
              messageType: pending.messageType as "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT",
              caption: pending.caption,
              replyToId: pending.replyToId ?? null,
              expiresAt: pending.expiresAt,
              metadata: pending.metadata,
            },
            files: [storeOfflineFile(pending.file)],
            uploadedMedia,
            createdAt: pending.createdAt,
            attempts: 0,
            lastError: null,
          });
          pending.durablyQueued = true;
          setMessages((current) =>
            current.map((message) =>
              message.id === tempId
                ? {
                    ...message,
                    clientStatus: "queued",
                  }
                : message,
            ),
          );
          toast("Attachment queued. It will send when the connection comes back.");
          return;
        } catch (queueError) {
          Sentry.captureException(queueError, {
            tags: {
              feature: "chat-attachment-offline-queue",
            },
          });
        }
      }
      Sentry.captureException(error, {
        tags: {
          feature: pending.messageType === "AUDIO" && pending.metadata.voiceMessage
            ? "voice-message-send"
            : "chat-attachment-send",
        },
        extra: {
          messageType: pending.messageType,
          mimeType: pending.metadata.mimeType,
          fileSizeBytes: pending.file.size,
        },
      });
      setMessages((current) =>
        current.map((message) =>
          message.id === tempId
            ? {
                ...message,
                clientStatus: "failed",
              }
            : message,
        ),
      );
      toast.error(pending.failureMessage);
    } finally {
      setUploadingLabel(null);
    }
  }

  function retryPendingAttachment(tempId: string) {
    void deliverPendingAttachment(tempId);
  }

  async function sendFileMessage(file: File, additionalMetadata: Record<string, unknown> = {}) {
    const messageType = getMessageTypeForFile(file);
    const isVoiceMessage = messageType === "AUDIO" && additionalMetadata.voiceMessage === true;
    if (isVoiceMessage ? !voiceMessagesEnabled : !attachmentsEnabled) {
      toast.error(
        isVoiceMessage
          ? "Voice messages are temporarily unavailable."
          : "Chat attachments are temporarily unavailable.",
      );
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const tempUrl = URL.createObjectURL(file);
    const caption = draft.trim() || null;
    const replyToId = replyingTo?.id;
    const createdAt = new Date().toISOString();
    const expiresAt = getExpiresAtValue();
    const replyPreview = replyingTo
      ? {
          id: replyingTo.id,
          content: replyingTo.content,
          sender: replyingTo.sender,
        }
      : null;
    const metadata: Record<string, unknown> = {
      clientMessageId: tempId,
      filename: file.name,
      size: file.size,
      mimeType: file.type,
      ...additionalMetadata,
    };
    const failureMessage =
      messageType === "AUDIO" && metadata.voiceMessage
        ? "Couldn't send the voice message. Tap to retry."
        : "Couldn't send this attachment. Tap to retry.";

    setMessages((current) => [
      ...current,
      {
        id: tempId,
        chatId,
        senderId: currentUserId,
        type: messageType,
        content: caption,
        mediaUrl: tempUrl,
        metadata,
        replyToId: replyToId ?? null,
        createdAt,
        updatedAt: createdAt,
        editedAt: null,
        deletedAt: null,
        isDeleted: false,
        expiresAt,
        forwardedCount: 0,
        sender: {
          id: currentUserId,
          username: user?.username ?? "me",
          profilePictureUrl: user?.profilePictureUrl ?? null,
        },
        reads: [
          {
            userId: currentUserId,
            readAt: createdAt,
            user: getUserSnapshot(currentUserId),
          },
        ],
        reactions: [],
        replyTo: replyPreview,
        isReadByViewer: true,
        reactionsCount: 0,
        readsCount: 1,
        starsCount: 0,
        starredByViewer: false,
        playedByViewer: messageType === "AUDIO",
        deliveryStatus: "sent",
        clientStatus: "sending",
      },
    ]);
    pendingAttachmentUploadsRef.current.set(tempId, {
      file,
      messageType,
      caption,
      replyToId,
      expiresAt,
      metadata,
      tempUrl,
      failureMessage,
      createdAt,
    });
    setDraft("");
    setReplyingTo(null);
    setAttachmentOpen(false);
    window.setTimeout(() => scrollToBottom(), 30);

    await deliverPendingAttachment(tempId);
  }

  async function analyzeVoiceMessageBlob(blob: Blob) {
    const fallbackWaveform = buildWaveformPreview(recordingWaveformSamplesRef.current, 30);
    const fallbackDuration = Math.max(1, recordingSecondsRef.current);
    const AudioContextImpl =
      window.AudioContext ??
      (window as Window & {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;

    if (!AudioContextImpl) {
      return {
        waveform: fallbackWaveform,
        durationSeconds: fallbackDuration,
        audioBuffer: null as AudioBuffer | null,
      };
    }

    let context: AudioContext | null = null;

    try {
      context = new AudioContextImpl();
      const arrayBuffer = await blob.arrayBuffer();
      const audioBuffer = await context.decodeAudioData(arrayBuffer.slice(0));
      const channelData = audioBuffer.getChannelData(0);
      const step = Math.max(1, Math.floor(channelData.length / 160));
      const rawSamples: number[] = [];

      for (let index = 0; index < channelData.length; index += step) {
        let sum = 0;
        let count = 0;
        const end = Math.min(index + step, channelData.length);
        for (let inner = index; inner < end; inner += 1) {
          sum += Math.abs(channelData[inner] ?? 0);
          count += 1;
        }
        rawSamples.push(count > 0 ? sum / count : 0.12);
      }

      const peak = Math.max(...rawSamples, 0.12);
      return {
        waveform: buildWaveformPreview(rawSamples.map((sample) => sample / peak), 30),
        durationSeconds: Math.max(1, Math.round(audioBuffer.duration)),
        audioBuffer,
      };
    } catch {
      return {
        waveform: fallbackWaveform,
        durationSeconds: fallbackDuration,
        audioBuffer: null as AudioBuffer | null,
      };
    } finally {
      if (context) {
        void context.close().catch(() => undefined);
      }
    }
  }

  function buildVoiceWaveformFromSamples(samples: Float32Array, targetSize = 30) {
    if (samples.length === 0) {
      return buildWaveformPreview(recordingWaveformSamplesRef.current, targetSize);
    }

    const bucketSize = Math.max(1, Math.floor(samples.length / targetSize));
    const buckets = Array.from({ length: targetSize }, (_, index) => {
      const start = index * bucketSize;
      const end = Math.min(start + bucketSize, samples.length);
      if (start >= end) {
        return 0.12;
      }

      let sum = 0;
      let count = 0;
      for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
        sum += Math.abs(samples[sampleIndex] ?? 0);
        count += 1;
      }

      return count > 0 ? sum / count : 0.12;
    });

    const peak = Math.max(...buckets, 0.12);
    return buildWaveformPreview(buckets.map((sample) => sample / peak), targetSize);
  }

  function mergeRecordedPcmChunks() {
    if (recordingPcmChunksRef.current.length === 0) {
      return null;
    }

    const totalLength = recordingPcmChunksRef.current.reduce((sum, chunk) => sum + chunk.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;

    for (const chunk of recordingPcmChunksRef.current) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    return merged;
  }

  function buildVoiceMessageFromPcm() {
    const samples = mergeRecordedPcmChunks();
    if (!samples || samples.length === 0) {
      return null;
    }

    const sampleRate = recordingPcmSampleRateRef.current || 48_000;
    const wavBlob = encodeWaveformToWav(samples, sampleRate);

    return {
      file: new File([wavBlob], `voice-message-${Date.now()}.wav`, { type: "audio/wav" }),
      metadata: {
        waveform: buildVoiceWaveformFromSamples(samples, 30),
        durationSeconds: Math.max(1, Math.round(samples.length / sampleRate)),
        voiceMessage: true,
        mimeType: "audio/wav",
      },
    };
  }

  async function prepareVoiceMessageUpload(blob: Blob, mimeType: string) {
    const pcmVoiceMessage = buildVoiceMessageFromPcm();
    if (pcmVoiceMessage) {
      return pcmVoiceMessage;
    }

    const analysis = await analyzeVoiceMessageBlob(blob);
    if (analysis.audioBuffer) {
      const wavBlob = encodeWaveformToWav(mixAudioBufferToMono(analysis.audioBuffer), analysis.audioBuffer.sampleRate);
      return {
        file: new File([wavBlob], `voice-message-${Date.now()}.wav`, { type: "audio/wav" }),
        metadata: {
          waveform: analysis.waveform,
          durationSeconds: analysis.durationSeconds,
          voiceMessage: true,
          mimeType: "audio/wav",
        },
      };
    }

    const extension = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "m4a" : mimeType.includes("wav") ? "wav" : "webm";
    return {
      file: new File([blob], `voice-message-${Date.now()}.${extension}`, { type: mimeType }),
      metadata: {
        waveform: analysis.waveform,
        durationSeconds: analysis.durationSeconds,
        voiceMessage: true,
        mimeType,
      },
    };
  }

  async function handleMarkVoiceMessagePlayed(messageId: string, playbackRate: number) {
    try {
      const payload = await apiFetch<{ success: boolean }>(`/messages/${messageId}/play`, {
        method: "POST",
        body: {
          playbackRate,
        },
      });

      if (payload.success) {
        setMessages((current) =>
          current.map((message) =>
            message.id !== messageId
              ? message
              : {
                  ...message,
                  playedByViewer: true,
                  isReadByViewer: true,
                },
          ),
        );
      }
    } catch {
      // playback should stay responsive even if the receipt write fails
    }
  }

  async function sendStructuredMessage(content: string, metadata: Record<string, unknown>) {
    if (!attachmentsEnabled) {
      toast.error("Chat attachments are temporarily unavailable.");
      return;
    }

    try {
      const expiresAt = getExpiresAtValue();
      const payload = await apiFetch<{ message: ChatMessage }>("/messages", {
        method: "POST",
        body: {
          chatId,
          type: "TEXT",
          content,
          metadata,
          replyToId: replyingTo?.id ?? undefined,
          expiresAt: expiresAt ?? undefined,
        },
      });
      handleIncomingMessage(payload.message);
      setReplyingTo(null);
      setAttachmentOpen(false);
      window.setTimeout(() => scrollToBottom(), 30);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to send the item."));
    }
  }

  async function sendRemoteMediaMessage(
    type: ChatMessage["type"],
    mediaUrl: string,
    content: string | null,
    metadata: Record<string, unknown>,
  ) {
    try {
      const expiresAt = getExpiresAtValue();
      const payload = await apiFetch<{ message: ChatMessage }>("/messages", {
        method: "POST",
        body: {
          chatId,
          type,
          mediaUrl,
          content: content ?? undefined,
          metadata,
          replyToId: replyingTo?.id ?? undefined,
          expiresAt: expiresAt ?? undefined,
        },
      });
      handleIncomingMessage(payload.message);
      setReplyingTo(null);
      setAttachmentOpen(false);
      window.setTimeout(() => scrollToBottom(), 30);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to send the attachment."));
    }
  }

  async function handleCopyMessage(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(message.content ?? message.mediaUrl ?? "");
      toast.success("Message copied.");
      setActionMessage(null);
    } catch {
      toast.error("Unable to copy the message.");
    }
  }

  async function handleReaction(messageId: string, emoji: string) {
    const currentMessage = messagesRef.current.find((message) => message.id === messageId);
    const active = !currentMessage?.reactions.some(
      (reaction) => reaction.userId === currentUserId && reaction.emoji === emoji,
    );
    try {
      const payload = await apiFetch<{ message: ChatMessage }>(`/messages/${messageId}/react`, {
        method: "POST",
        body: { emoji, active },
      });
      setMessages((current) => mergeMessage(current, payload.message));
      setMessageInfo((current) => (current?.id === payload.message.id ? payload.message : current));
    } catch (error) {
      if (isNetworkConnectionError(error) && user?.id) {
        await saveOfflineOutboxRecord({
          id: createOfflineOutboxId(`reaction-${messageId}`),
          kind: "CHAT_REACTION",
          userId: user.id,
          payload: {
            messageId,
            emoji,
            active,
          },
          files: [],
          uploadedMedia: [],
          createdAt: new Date().toISOString(),
          attempts: 0,
          lastError: null,
        }).catch((queueError) => {
          Sentry.captureException(queueError, {
            tags: {
              feature: "chat-reaction-offline-queue",
            },
          });
          throw queueError;
        });
        toast("Reaction queued. It will sync when the connection comes back.");
        return;
      }
      toast.error(getUserFacingErrorMessage(error, "Unable to react."));
    }
  }

  async function handleReactFromInput() {
    const emoji = reactionInput.trim();
    if (!reactionMessage || !emoji) {
      return;
    }

    await handleReaction(reactionMessage.id, emoji);
    setReactionInput("");
    setReactionMessage(null);
  }

  async function handleToggleStar(message: ChatMessage) {
    try {
      const payload = await apiFetch<{ message: ChatMessage }>(`/messages/${message.id}/star`, {
        method: "POST",
      });
      setMessages((current) => mergeMessage(current, payload.message));
      setMessageInfo((current) => (current?.id === payload.message.id ? payload.message : current));
      setActionMessage((current) => (current?.id === payload.message.id ? payload.message : current));
      toast(payload.message.starredByViewer ? "Message starred." : "Message removed from starred.");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to update starred messages."));
    }
  }

  async function handleDeleteForMe(message: ChatMessage) {
    try {
      await apiFetch(`/messages/${message.id}/for-me`, {
        method: "DELETE",
      });
      setMessages((current) => current.filter((entry) => entry.id !== message.id));
      setActionMessage(null);
      setMessageInfo((current) => (current?.id === message.id ? null : current));
      toast.success("Message removed from your view.");
    } catch (error) {
      if (isNetworkConnectionError(error)) {
        enqueueQueuedChatAction({
          id: `delete-for-me:${message.id}`,
          type: "delete-for-me",
          chatId,
          messageId: message.id,
          queuedAt: new Date().toISOString(),
        });
        setMessages((current) => current.filter((entry) => entry.id !== message.id));
        setActionMessage(null);
        setMessageInfo((current) => (current?.id === message.id ? null : current));
        toast.success("Message removed here. It will sync when the connection returns.");
        return;
      }

      toast.error(getUserFacingErrorMessage(error, "Unable to remove the message."));
    }
  }

  async function handleDeleteForEveryone(message: ChatMessage) {
    if (
      !(await openConfirmDialog({
        title: "Delete this message for everyone?",
        description: "This will replace the message across the chat for every participant.",
        confirmLabel: "Delete for everyone",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return;
    }

    try {
      const payload = await apiFetch<{ message: ChatMessage }>(`/messages/${message.id}`, {
        method: "DELETE",
      });
      setMessages((current) => mergeMessage(current, payload.message));
      setActionMessage(null);
      setMessageInfo((current) => (current?.id === payload.message.id ? payload.message : current));
    } catch (error) {
      if (isNetworkConnectionError(error)) {
        const queuedAt = new Date().toISOString();
        enqueueQueuedChatAction({
          id: `delete-for-everyone:${message.id}`,
          type: "delete-for-everyone",
          chatId,
          messageId: message.id,
          queuedAt,
        });
        setMessages((current) =>
          current.map((entry) =>
            entry.id !== message.id
              ? entry
              : {
                  ...entry,
                  content: null,
                  mediaUrl: null,
                  isDeleted: true,
                  deletedAt: queuedAt,
                },
          ),
        );
        setActionMessage(null);
        setMessageInfo((current) =>
          current?.id === message.id
            ? {
                ...current,
                content: null,
                mediaUrl: null,
                isDeleted: true,
                deletedAt: queuedAt,
              }
            : current,
        );
        toast.success("Delete queued. It will sync when the connection returns.");
        return;
      }

      toast.error(getUserFacingErrorMessage(error, "Unable to delete the message."));
    }
  }

  async function handleOpenForwardDialog(message: ChatMessage) {
    setLoadingForwardTargets(true);
    setForwardMessage(message);
    setActionMessage(null);

    try {
      const payload = await apiFetch<{ items: ForwardChatTarget[] }>("/chats?limit=50");
      setForwardTargets(payload.items.filter((entry) => entry.id !== chatId));
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to load chats for forwarding."));
      setForwardMessage(null);
    } finally {
      setLoadingForwardTargets(false);
    }
  }

  async function handleForwardToChat(targetChatId: string) {
    if (!forwardMessage) {
      return;
    }

    try {
      await apiFetch(`/messages/${forwardMessage.id}/forward`, {
        method: "POST",
        body: {
          chatId: targetChatId,
        },
      });
      toast.success("Message forwarded.");
      setForwardMessage(null);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to forward the message."));
    }
  }

  async function handleStartCall(callType: "VOICE" | "VIDEO") {
    const callEnabled = callType === "VIDEO" ? videoCallsEnabled : voiceCallsEnabled;
    if (!callEnabled) {
      toast.error(`${callType === "VIDEO" ? "Video" : "Voice"} calls are temporarily unavailable.`);
      return;
    }

    let receiver: ChatDetail["members"][number] | null =
      chat?.type === "PRIVATE" ? chat.members.find((member) => member.userId !== currentUserId) ?? null : null;

    if (!receiver && chat && chat.type !== "PRIVATE") {
      const candidates = chat.members.filter((member) => member.userId !== currentUserId);
      if (candidates.length === 1) {
        receiver = candidates[0] ?? null;
      } else if (candidates.length > 1) {
        const selected = await openPromptDialog({
          title: callType === "VIDEO" ? "Start video call" : "Start voice call",
          description: `Group calls are one-to-one for now. Type who to call from this group: ${candidates
            .map((member) => `@${member.user.username}`)
            .join(", ")}`,
          defaultValue: candidates[0]?.user.username,
          placeholder: "Friend username",
          confirmLabel: "Call",
        });

        if (!selected) {
          return;
        }

        receiver =
          candidates.find((member) => member.user.username.toLowerCase() === selected.trim().replace(/^@/, "").toLowerCase()) ??
          null;
      }
    }

    if (!receiver) {
      toast.error("Choose a group member to call.");
      return;
    }

    try {
      await startCall({
        receiverId: receiver.userId,
        receiverUsername: receiver.user.username,
        chatId,
        callType,
      });
      toast.success(callType === "VIDEO" ? "Video call started." : "Voice call started.");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to start the call."));
    }
  }

  async function handleOpenSettings() {
    setSearchOpen(false);
    setSettingsOpen(true);
  }

  async function handleOpenContact() {
    if (!otherMember) {
      return;
    }

    openUserPreview(otherMember.user.id);
  }

  async function handleAddMembers() {
    setSettingsActionId("add-members");
    try {
      const friends = await apiFetch<{ items: Array<{ id: string; username: string }> }>("/friends/list");
      const existingMemberIds = new Set(chat?.members.map((member) => member.userId) ?? []);
      const eligibleFriends = friends.items.filter((friend) => !existingMemberIds.has(friend.id));

      if (eligibleFriends.length === 0) {
        toast("There are no remaining friends you can add to this group right now.");
        return;
      }

      const friendInput = await openPromptDialog({
        title: "Add members",
        description: `Enter friend usernames, separated by commas. Available: ${eligibleFriends
          .map((friend) => friend.username)
          .join(", ")}`,
        placeholder: "alice, bob",
        confirmLabel: "Add members",
      });
      if (!friendInput) {
        return;
      }

      const tokens = friendInput
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
      const selectedFriends = eligibleFriends.filter(
        (friend) => tokens.includes(friend.username.toLowerCase()),
      );

      if (selectedFriends.length === 0) {
        toast.error("No matching friends found for that group.");
        return;
      }

      await Promise.all(
        selectedFriends.map((friend) =>
          apiFetch("/chats/add-member", {
            method: "POST",
            body: {
              chatId,
              userId: friend.id,
            },
          }),
        ),
      );

      await refreshChatData();
      toast.success(selectedFriends.length === 1 ? "Member added." : `${selectedFriends.length} members added.`);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to add members."));
    } finally {
      setSettingsActionId((current) => (current === "add-members" ? null : current));
    }
  }

  async function handlePromoteMember(userId: string) {
    const member = chat?.members.find((entry) => entry.userId === userId);
    if (!member) {
      return;
    }

    if (
      !(await openConfirmDialog({
        title: `Make @${member.user.username} an admin?`,
        description: "They will be able to add or remove members and manage this group.",
        confirmLabel: "Make admin",
        cancelLabel: "Cancel",
      }))
    ) {
      return;
    }

    const actionId = `promote-${userId}`;
    setSettingsActionId(actionId);
    try {
      await apiFetch("/chats/make-admin", {
        method: "POST",
        body: {
          chatId,
          userId,
        },
      });
      await refreshChatData();
      toast.success(`@${member.user.username} is now an admin.`);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to update that role."));
    } finally {
      setSettingsActionId((current) => (current === actionId ? null : current));
    }
  }

  async function handleRemoveMemberFromSettings(userId: string) {
    const member = chat?.members.find((entry) => entry.userId === userId);
    if (!member) {
      return;
    }

    if (
      !(await openConfirmDialog({
        title: `Remove @${member.user.username}?`,
        description: "They will lose access to this group until an admin adds them again.",
        confirmLabel: "Remove member",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return;
    }

    const actionId = `remove-${userId}`;
    setSettingsActionId(actionId);
    try {
      await apiFetch("/chats/remove-member", {
        method: "POST",
        body: {
          chatId,
          userId,
        },
      });
      await refreshChatData();
      toast.success(`@${member.user.username} was removed.`);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to remove that member."));
    } finally {
      setSettingsActionId((current) => (current === actionId ? null : current));
    }
  }

  async function handleClearChat() {
    if (
      !(await openConfirmDialog({
        title: "Clear this chat?",
        description: "This removes the current messages from your view only, but keeps the chat itself visible.",
        confirmLabel: "Clear chat",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return;
    }

    setSettingsActionId("clear-chat");
    try {
      await apiFetch(`/chats/${chatId}/clear`, {
        method: "POST",
      });
      setMessages([]);
      setPagination(null);
      setInitialUnreadMessageId(null);
      setReplyingTo(null);
      setEditingMessage(null);
      setSearchQuery("");
      await refreshChatData();
      toast.success("Chat cleared from your view.");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to clear this chat."));
    } finally {
      setSettingsActionId((current) => (current === "clear-chat" ? null : current));
    }
  }

  async function handleDeleteChatLocal() {
    if (
      !(await openConfirmDialog({
        title: "Delete this chat locally?",
        description: "This removes the conversation from your list for now, but it may return if new messages arrive later.",
        confirmLabel: "Delete chat",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return;
    }

    setSettingsActionId("delete-chat");
    try {
      await apiFetch(`/chats/${chatId}/delete-local`, {
        method: "POST",
      });
      toast.success("Chat removed from your view.");
      closeChat();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this chat."));
    } finally {
      setSettingsActionId((current) => (current === "delete-chat" ? null : current));
    }
  }

  async function handleLeaveGroup() {
    if (
      !(await openConfirmDialog({
        title: "Leave this group?",
        description: "You will stop receiving new messages here unless an admin adds you back.",
        confirmLabel: "Leave group",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return;
    }

    setSettingsActionId("leave-group");
    try {
      await apiFetch(`/chats/${chatId}/leave`, {
        method: "POST",
      });
      toast.success("You left the group.");
      closeChat();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to leave this group."));
    } finally {
      setSettingsActionId((current) => (current === "leave-group" ? null : current));
    }
  }

  async function handleDeleteGroup() {
    if (
      !(await openConfirmDialog({
        title: "Delete this group permanently?",
        description: "This deletes the group for every member and cannot be undone.",
        confirmLabel: "Delete group",
        cancelLabel: "Cancel",
        destructive: true,
      }))
    ) {
      return;
    }

    setSettingsActionId("delete-group");
    try {
      await apiFetch(`/chats/${chatId}`, {
        method: "DELETE",
      });
      toast.success("Group deleted.");
      closeChat();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to delete this group."));
    } finally {
      setSettingsActionId((current) => (current === "delete-group" ? null : current));
    }
  }

  async function handleSendGifAttachment() {
    toast("Attach an uploaded image or video instead of pasting an external GIF link.");
  }

  async function handleSendLocationAttachment() {
    const label = await openPromptDialog({
      title: "Share a location",
      description: "Add a short label for this location.",
      defaultValue: "Shared location",
      placeholder: "Shared location",
      confirmLabel: "Continue",
    });
    if (!label) {
      return;
    }

    const mapUrl = await openPromptDialog({
      title: "Location link",
      description: "Paste a maps URL for this location.",
      defaultValue: "https://maps.google.com",
      placeholder: "https://maps.google.com",
      inputType: "url",
      confirmLabel: "Send location",
    });
    if (!mapUrl) {
      return;
    }

    await sendStructuredMessage(label, {
      displayType: "location",
      mapUrl,
    });
  }

  async function handleSendContactAttachment() {
    const name = await openPromptDialog({
      title: "Share a contact",
      description: "Enter the contact name.",
      placeholder: "Contact name",
      confirmLabel: "Continue",
    });
    if (!name) {
      return;
    }

    const value = await openPromptDialog({
      title: "Contact details",
      description: "Enter a phone number or email address.",
      placeholder: "Phone or email",
      confirmLabel: "Send contact",
    });
    if (!value) {
      return;
    }

    await sendStructuredMessage(name, {
      displayType: "contact",
      value,
    });
  }

  async function handleSendPollAttachment() {
    const question = await openPromptDialog({
      title: "Create a poll",
      description: "Enter the poll question.",
      placeholder: "Poll question",
      confirmLabel: "Continue",
    });
    if (!question) {
      return;
    }

    const options = await openPromptDialog({
      title: "Poll options",
      description: "Enter comma-separated options.",
      defaultValue: "Yes,No",
      placeholder: "Yes, No, Maybe",
      confirmLabel: "Send poll",
    });
    if (!options) {
      return;
    }

    await sendStructuredMessage(question, {
      displayType: "poll",
      options: options
        .split(",")
        .map((option) => option.trim())
        .filter(Boolean),
    });
  }

  async function handleSendStickerAttachment() {
    const value = (await openPromptDialog({
      title: "Send a sticker",
      description: "Enter a sticker or emoji.",
      defaultValue: "🎉",
      placeholder: "🎉",
      confirmLabel: "Send sticker",
    }))?.trim();
    if (!value) {
      return;
    }

    await sendStructuredMessage(value, {
      displayType: "sticker",
    });
  }

  async function handleStartVoiceRecording() {
    if (isRecordingAudio) {
      return false;
    }
    if (!voiceMessagesEnabled) {
      toast.error("Voice messages are temporarily unavailable.");
      return false;
    }

    if (!canUseInlineVoiceRecording()) {
      toast.error("Inline voice recording is not available in this browser. Use Attach > Audio if you want to send an existing file.");
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMimeType = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
      ].find((mimeType) => MediaRecorder.isTypeSupported(mimeType));
      const recorder = preferredMimeType ? new MediaRecorder(stream, { mimeType: preferredMimeType }) : new MediaRecorder(stream);
      recordingChunksRef.current = [];
      recordingStreamRef.current = stream;
      recordingActionRef.current = null;
      recordingWaveformSamplesRef.current = [];
      recordingPcmChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const action = recordingActionRef.current;
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(recordingChunksRef.current, { type: mimeType });

        stopRecordingWaveformMonitor();
        stream.getTracks().forEach((track) => track.stop());
        recordingStreamRef.current = null;
        mediaRecorderRef.current = null;
        recordingChunksRef.current = [];
        recordingPcmChunksRef.current = [];
        setIsRecordingAudio(false);
        setRecordingSeconds(0);

        if (action === "send" && blob.size > 0) {
          void prepareVoiceMessageUpload(blob, mimeType)
            .then(({ file, metadata }) => sendFileMessage(file, metadata))
            .catch(() => {
              toast.error("Couldn't prepare the voice message. Please record it again.");
            });
        }
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      startRecordingWaveformMonitor(stream);
      setIsRecordingAudio(true);
      setIsRecordingLocked(false);
      setIsRecordingPaused(false);
      setRecordingSeconds(0);
      setRecordingWaveform(Array.from({ length: 28 }, () => 0.22));
      return true;
    } catch (error) {
      toast.error(
        getUserFacingErrorMessage(
          error,
          "Microphone permission is required to record voice messages.",
        ),
      );
      return false;
    }
  }

  function handleFinishVoiceRecording(action: "send" | "discard") {
    if (!mediaRecorderRef.current) {
      return;
    }

    recordingActionRef.current = action;
    if (mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingLocked(false);
    setIsRecordingPaused(false);
  }

  function toggleRecordingPause() {
    if (!mediaRecorderRef.current) {
      return;
    }

    if (mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.pause();
      stopRecordingWaveformMonitor();
      setIsRecordingPaused(true);
      return;
    }

    if (mediaRecorderRef.current.state === "paused") {
      mediaRecorderRef.current.resume();
      if (recordingStreamRef.current) {
        startRecordingWaveformMonitor(recordingStreamRef.current);
      }
      setIsRecordingPaused(false);
    }
  }

  function detachRecordingGestureListeners() {
    const handlers = recordingWindowHandlersRef.current;
    if (handlers.move) {
      window.removeEventListener("pointermove", handlers.move);
    }
    if (handlers.up) {
      window.removeEventListener("pointerup", handlers.up);
    }
    if (handlers.cancel) {
      window.removeEventListener("pointercancel", handlers.cancel);
    }
    if (handlers.touchMove) {
      window.removeEventListener("touchmove", handlers.touchMove);
    }
    if (handlers.touchEnd) {
      window.removeEventListener("touchend", handlers.touchEnd);
    }
    if (handlers.touchCancel) {
      window.removeEventListener("touchcancel", handlers.touchCancel);
    }
    if (handlers.mouseUp) {
      window.removeEventListener("mouseup", handlers.mouseUp);
    }
    recordingWindowHandlersRef.current = {
      move: null,
      up: null,
      cancel: null,
      touchMove: null,
      touchEnd: null,
      touchCancel: null,
      mouseUp: null,
    };
  }

  function resetRecordingGesture() {
    if (recordingGestureRef.current.holdTimeout) {
      clearTimeout(recordingGestureRef.current.holdTimeout);
    }

    detachRecordingGestureListeners();

    recordingGestureRef.current = {
      pointerId: null,
      startX: 0,
      startY: 0,
      holdTimeout: null,
      recordingStarted: false,
      cancelled: false,
    };
  }

  function handleVoiceGestureMove(pointerId: number | null, clientX: number, clientY: number) {
    if (draft.trim()) {
      return;
    }

    const gesture = recordingGestureRef.current;
    if ((pointerId !== null && gesture.pointerId !== pointerId) || !gesture.recordingStarted || gesture.cancelled) {
      return;
    }

    const deltaX = clientX - gesture.startX;
    const deltaY = clientY - gesture.startY;

    if (!isRecordingLocked && deltaX <= -88) {
      gesture.cancelled = true;
      safeVibrate(10);
      handleFinishVoiceRecording("discard");
      resetRecordingGesture();
      return;
    }

    if (!isRecordingLocked && deltaY <= -72) {
      setIsRecordingLocked(true);
      safeVibrate([12, 32, 12]);
    }
  }

  function handleVoiceGestureUp(pointerId: number | null) {
    if (draft.trim()) {
      void sendTextMessage();
      return;
    }

    const gesture = recordingGestureRef.current;
    if (pointerId !== null && gesture.pointerId !== pointerId) {
      return;
    }

    if (gesture.holdTimeout) {
      clearTimeout(gesture.holdTimeout);
      gesture.holdTimeout = null;
    }

    if (gesture.recordingStarted && !gesture.cancelled && !isRecordingLocked && isRecordingAudio) {
      handleFinishVoiceRecording("send");
    }

    resetRecordingGesture();
  }

  function handleVoiceGestureCancel(pointerId: number | null) {
    if (draft.trim()) {
      return;
    }

    const gesture = recordingGestureRef.current;
    if (pointerId !== null && gesture.pointerId !== pointerId) {
      return;
    }

    if (gesture.recordingStarted && !gesture.cancelled && !isRecordingLocked && isRecordingAudio) {
      handleFinishVoiceRecording("discard");
    }

    resetRecordingGesture();
  }

  function beginVoiceRecordingGesture({
    pointerId,
    startX,
    startY,
  }: {
    pointerId: number | null;
    startX: number;
    startY: number;
  }) {
    const gesture = recordingGestureRef.current;
    gesture.pointerId = pointerId;
    gesture.startX = startX;
    gesture.startY = startY;
    gesture.cancelled = false;
    gesture.recordingStarted = false;
    gesture.holdTimeout = null;
    const activePointerId = pointerId;

    void handleStartVoiceRecording().then((started) => {
      const currentGesture = recordingGestureRef.current;
      if (!started) {
        currentGesture.cancelled = true;
        return;
      }

      if (currentGesture.pointerId !== activePointerId || currentGesture.cancelled) {
        recordingActionRef.current = "discard";
        mediaRecorderRef.current?.stop();
        return;
      }

      currentGesture.recordingStarted = true;
      safeVibrate(18);
    });

    const moveListener = (nextEvent: PointerEvent) => {
      handleVoiceGestureMove(nextEvent.pointerId, nextEvent.clientX, nextEvent.clientY);
    };
    const upListener = (nextEvent: PointerEvent) => {
      handleVoiceGestureUp(nextEvent.pointerId);
    };
    const cancelListener = (nextEvent: PointerEvent) => {
      handleVoiceGestureCancel(nextEvent.pointerId);
    };
    const touchMoveListener = (nextEvent: TouchEvent) => {
      const point = getTouchClientPosition(nextEvent);
      if (!point) {
        return;
      }

      nextEvent.preventDefault();
      handleVoiceGestureMove(null, point.x, point.y);
    };
    const touchEndListener = () => {
      handleVoiceGestureUp(null);
    };
    const touchCancelListener = () => {
      handleVoiceGestureCancel(null);
    };
    const mouseUpListener = () => {
      handleVoiceGestureUp(null);
    };

    recordingWindowHandlersRef.current = {
      move: moveListener,
      up: upListener,
      cancel: cancelListener,
      touchMove: touchMoveListener,
      touchEnd: touchEndListener,
      touchCancel: touchCancelListener,
      mouseUp: mouseUpListener,
    };

    window.addEventListener("pointermove", moveListener);
    window.addEventListener("pointerup", upListener);
    window.addEventListener("pointercancel", cancelListener);
    window.addEventListener("touchmove", touchMoveListener, { passive: false });
    window.addEventListener("touchend", touchEndListener, { passive: true });
    window.addEventListener("touchcancel", touchCancelListener, { passive: true });
    window.addEventListener("mouseup", mouseUpListener);
  }

  function handleVoiceButtonPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (draft.trim() || isRecordingAudio) {
      return;
    }

    if (event.pointerType === "touch" || event.pointerType === "mouse") {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    beginVoiceRecordingGesture({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    });
  }

  async function handleStartLockedVoiceRecording() {
    if (draft.trim() || isRecordingAudio) {
      return;
    }

    const started = await handleStartVoiceRecording();
    if (!started) {
      return;
    }

    setIsRecordingLocked(true);
    safeVibrate([12, 32, 12]);
  }

  function handleVoiceButtonTouchStart(event: ReactTouchEvent<HTMLButtonElement>) {
    if (draft.trim() || isRecordingAudio) {
      return;
    }

    if (shouldUseTapToRecord()) {
      return;
    }

    if (!canUseInlineVoiceRecording()) {
      return;
    }

    const touch = event.touches[0];
    if (!touch) {
      return;
    }

    event.preventDefault();
    ignoreVoiceButtonClickRef.current = true;
    beginVoiceRecordingGesture({
      pointerId: null,
      startX: touch.clientX,
      startY: touch.clientY,
    });
  }

  function handleVoiceButtonTouchMove(event: ReactTouchEvent<HTMLButtonElement>) {
    if (shouldUseTapToRecord()) {
      return;
    }

    if (!isRecordingAudio) {
      return;
    }

    const touch = event.touches[0];
    if (!touch) {
      return;
    }

    event.preventDefault();
    handleVoiceGestureMove(null, touch.clientX, touch.clientY);
  }

  function handleVoiceButtonTouchEnd(event: ReactTouchEvent<HTMLButtonElement>) {
    if (shouldUseTapToRecord()) {
      return;
    }

    if (!isRecordingAudio) {
      return;
    }

    event.preventDefault();
    handleVoiceGestureUp(null);
  }

  function handleVoiceButtonTouchCancel(event: ReactTouchEvent<HTMLButtonElement>) {
    if (shouldUseTapToRecord()) {
      return;
    }

    if (!isRecordingAudio) {
      return;
    }

    event.preventDefault();
    handleVoiceGestureCancel(null);
  }

  function handleScroll() {
    const scroller = listRef.current;
    if (!scroller) {
      return;
    }

    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
    shouldStickToBottomRef.current = nearBottom;
    setShowScrollButton(!nearBottom);
    if (nearBottom) {
      setNewMessageCount(0);
      setConnectionNotice(null);
      if (initialUnreadMessageId) {
        void markAllRead();
      }
    }

    if (scroller.scrollTop < 120 && pagination?.hasNextPage && !loadingMore) {
      void loadMessages(pagination.page + 1, "prepend");
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!attachmentsEnabled) {
      toast.error("Chat attachments are temporarily unavailable.");
      event.target.value = "";
      return;
    }
    if (file) {
      void sendFileMessage(file);
    }
    event.target.value = "";
  }

  function handleVoiceFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!voiceMessagesEnabled) {
      toast.error("Voice messages are temporarily unavailable.");
      event.target.value = "";
      return;
    }
    if (file) {
      void sendFileMessage(file, { voiceMessage: true });
    }
    event.target.value = "";
  }

  if (!chat && loadingChat && messages.length === 0) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Spinner className="size-5" />
          Loading conversation...
        </div>
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-background px-6 text-center">
        <div className="space-y-3">
          <div className="text-base font-semibold text-foreground">Conversation unavailable</div>
          <div className="text-sm text-muted-foreground">
            Open this chat while connected once so NotsipBook can keep it ready offline on this device.
          </div>
          <Button variant="outline" onClick={closeChat}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex h-[100dvh] min-h-[100dvh] flex-col overflow-hidden bg-background"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <header className="z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-card/95 px-3 backdrop-blur">
        {settingsOpen ? (
          <>
            <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full" onClick={() => setSettingsOpen(false)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{displayName} settings</div>
              <div className="truncate text-xs text-muted-foreground">{presenceLabel}</div>
            </div>
          </>
        ) : (
          <>
            <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full" onClick={closeChat}>
              <ArrowLeft className="h-5 w-5" />
            </Button>

            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                className="rounded-full"
                onClick={() =>
                  setProfilePreviewUrl(
                    chat.members.find((member) => member.userId !== currentUserId)?.user.profilePictureUrl ?? null,
                  )
                }
              >
                <Avatar className="h-10 w-10">
                  <AvatarImage
                    src={chat.members.find((member) => member.userId !== currentUserId)?.user.profilePictureUrl ?? undefined}
                  />
                  <AvatarFallback>{displayName.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
              </button>
              <button className="min-w-0 flex-1 text-left" onClick={() => void handleOpenSettings()}>
                <div className="truncate text-sm font-semibold">{displayName}</div>
                <div className="truncate text-xs text-muted-foreground">{presenceLabel}</div>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full" onClick={() => void handleStartCall("VIDEO")} disabled={!videoCallsEnabled}>
                <Video className="h-5 w-5" />
              </Button>
              <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full" onClick={() => void handleStartCall("VOICE")} disabled={!voiceCallsEnabled}>
                <Phone className="h-5 w-5" />
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full">
                    <Menu className="h-5 w-5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => setMediaOpen(true)}>Media, Links and Docs</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setSearchOpen((open) => !open)}>Search</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => void handleOpenSettings()}>Settings</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        )}
      </header>

      {connectionNotice && !settingsOpen && (
        <div className="shrink-0 border-b bg-muted/40 px-4 py-2 text-center text-xs text-muted-foreground">
          {connectionNotice}
        </div>
      )}

      {settingsOpen ? (
        <ChatSettingsScreen
          chat={chat}
          currentUserId={currentUserId}
          presenceLabel={presenceLabel}
          disappearingLabel={getDisappearingLabel(disappearingHours)}
          actionKey={settingsActionId}
          onOpenContact={() => void handleOpenContact()}
          onOpenDisappearing={() => setDisappearingOpen(true)}
          onAddMembers={() => void handleAddMembers()}
          onPromoteMember={(userId) => void handlePromoteMember(userId)}
          onRemoveMember={(userId) => void handleRemoveMemberFromSettings(userId)}
          onClearChat={() => void handleClearChat()}
          onDeleteChatLocal={() => void handleDeleteChatLocal()}
          onLeaveGroup={() => void handleLeaveGroup()}
          onDeleteGroup={() => void handleDeleteGroup()}
        />
      ) : (
        <>
      {searchOpen && (
        <div className="shrink-0 border-b bg-card/90 px-3 py-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search in conversation" className="pl-9" />
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSearchOpen(false)}>
              Close
            </Button>
          </div>
          {searchQuery.trim() && (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {matchedMessages.slice(0, 6).map((message) => (
                <button
                  key={message.id}
                  className="rounded-full border px-3 py-1 text-xs text-muted-foreground hover:border-primary hover:text-foreground"
                  onClick={() => jumpToMessage(message.id)}
                >
                  {message.content?.slice(0, 28) || message.type}
                </button>
              ))}
              {matchedMessages.length === 0 && <div className="text-xs text-muted-foreground">No matches in the loaded messages.</div>}
            </div>
          )}
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <div className={cn("absolute inset-0", buildWallpaperClasses(wallpaper))} />

        <div
          ref={listRef}
          onScroll={handleScroll}
          className="relative z-10 flex h-full min-h-0 flex-col overflow-y-auto overscroll-y-contain px-3 py-4"
        >
          {loadingMessages && messages.length === 0 && (
            <div className="mb-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Spinner />
              Syncing messages...
            </div>
          )}

          {loadingMore && (
            <div className="mb-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Spinner />
              Loading older messages...
            </div>
          )}

          {messages.map((message, index) => {
            const previousMessage = messages[index - 1] ?? null;
            const nextMessage = messages[index + 1] ?? null;
            const startsDay = !previousMessage || !isSameDay(new Date(previousMessage.createdAt), new Date(message.createdAt));

            return (
              <div key={message.id}>
                {startsDay && (
                  <div className="my-3 flex justify-center">
                    <div className="rounded-full bg-card/80 px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-sm backdrop-blur">
                      {formatDayLabel(message.createdAt)}
                    </div>
                  </div>
                )}

                {initialUnreadMessageId === message.id && (
                  <div className="my-3 flex items-center gap-2">
                    <div className="h-px flex-1 bg-border/80" />
                    <div className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                      Unread messages
                    </div>
                    <div className="h-px flex-1 bg-border/80" />
                  </div>
                )}

                <ChatMessageItem
                  message={message}
                  previousMessage={previousMessage}
                  nextMessage={nextMessage}
                  currentUserId={currentUserId}
                  searchQuery={searchQuery}
                  onJumpToMessage={jumpToMessage}
                  onOpenMedia={(mediaUrl) => setViewerMediaUrl(mediaUrl)}
                  onOpenActions={setActionMessage}
                  onToggleReaction={(messageId, emoji) => void handleReaction(messageId, emoji)}
                  onMarkVoiceMessagePlayed={(messageId, playbackRate) => handleMarkVoiceMessagePlayed(messageId, playbackRate)}
                  onRetryAttachment={retryPendingAttachment}
                  registerMessageRef={(messageId, node) => {
                    messageRefs.current[messageId] = node;
                  }}
                />
              </div>
            );
          })}

          <div ref={bottomRef} />
        </div>

        {showScrollButton && (
          <button
            className="absolute bottom-6 right-4 z-20 flex h-12 min-w-12 items-center justify-center rounded-full bg-card px-3 text-sm shadow-xl ring-1 ring-border"
            onClick={() => scrollToBottom()}
          >
            <ArrowDown className="h-4 w-4" />
            {newMessageCount > 0 && <span className="ml-2 text-xs font-semibold">{newMessageCount}</span>}
          </button>
        )}
      </div>

      <div className="shrink-0 border-t bg-card/95 px-3 py-2 backdrop-blur">
        {replyingTo && (
          <div className="mb-2 flex items-center justify-between rounded-2xl border bg-muted/50 px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="font-semibold">Replying to {replyingTo.sender.username}</div>
              <div className="truncate text-muted-foreground">{replyingTo.content ?? replyingTo.type}</div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setReplyingTo(null)}>
              Clear
            </Button>
          </div>
        )}

        {editingMessage && (
          <div className="mb-2 flex items-center justify-between rounded-2xl border bg-amber-500/10 px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="font-semibold text-amber-700 dark:text-amber-300">Editing message</div>
              <div className="truncate text-muted-foreground">{editingMessage.content ?? editingMessage.type}</div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingMessage(null);
                setDraft("");
              }}
            >
              Cancel
            </Button>
          </div>
        )}

        {uploadingLabel && (
          <div className="mb-2 rounded-2xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Sending...</span>
          </div>
        )}

        {(!textMessagesEnabled || !attachmentsEnabled || !voiceMessagesEnabled) && (
          <div className="mb-2 border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            Some sending tools are temporarily unavailable. Received messages and files remain accessible.
          </div>
        )}

        {disappearingHours > 0 && (
          <div className="mb-2 flex items-center justify-between rounded-2xl border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <span>New messages from this device disappear after {getDisappearingLabel(disappearingHours).toLowerCase()}.</span>
            <Button variant="ghost" size="sm" onClick={() => setDisappearingOpen(true)}>
              Change
            </Button>
          </div>
        )}

        {isRecordingAudio ? (
          <div className="relative">
            {!isRecordingLocked && (
              <div className="pointer-events-none absolute -top-14 right-6 z-10 flex flex-col items-center gap-2">
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-border/70 bg-card shadow-lg">
                  <Lock className="h-4 w-4 text-primary" />
                </div>
                <div className="rounded-full bg-card px-2 py-1 text-[11px] text-muted-foreground shadow-sm">
                  Slide up to lock
                </div>
              </div>
            )}

            <div className="rounded-[30px] border border-red-500/20 bg-background/95 px-4 py-3 shadow-sm">
              {!isRecordingLocked ? (
                <div className="flex items-center gap-3">
                  <div className="flex min-w-14 items-center gap-2 font-medium text-foreground">
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                    <span>{formatRecordingClock(recordingSeconds)}</span>
                  </div>

                  <div className="flex h-10 min-w-0 flex-1 items-end gap-1 overflow-hidden">
                    {recordingWaveform.map((value, index) => (
                      <span
                        key={`${index}-${value}`}
                        className={cn("w-1 rounded-full bg-red-500/75 transition-all", isRecordingPaused && "bg-red-500/35")}
                        style={{ height: `${Math.round(value * 26) + 8}px` }}
                      />
                    ))}
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Slide to cancel</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 rounded-full text-destructive hover:text-destructive"
                    onClick={() => handleFinishVoiceRecording("discard")}
                  >
                    <Trash2 className="h-5 w-5" />
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11 rounded-full"
                    onClick={toggleRecordingPause}
                  >
                    {isRecordingPaused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
                  </Button>

                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>{isRecordingPaused ? "Paused" : "Recording"}</span>
                      <span>{formatRecordingClock(recordingSeconds)}</span>
                    </div>
                    <div className="flex h-11 items-end gap-1 overflow-hidden">
                      {recordingWaveform.map((value, index) => (
                        <span
                          key={`${index}-${value}`}
                          className={cn("w-1.5 rounded-full bg-red-500/75 transition-all", isRecordingPaused && "bg-red-500/35")}
                          style={{ height: `${Math.round(value * 30) + 8}px` }}
                        />
                      ))}
                    </div>
                  </div>

                  <Button size="icon" className="h-11 w-11 rounded-full" onClick={() => handleFinishVoiceRecording("send")}>
                    <SendHorizontal className="h-5 w-5" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 rounded-full"
              onClick={() => setAttachmentOpen(true)}
              disabled={!attachmentsEnabled}
            >
              <Paperclip className="h-5 w-5" />
            </Button>

            {canSendNotsipTransfer && (
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-full border bg-background/90 px-3 shadow-sm"
                onClick={() => setSendMoneyOpen(true)}
              >
                <Wallet className="h-4 w-4" />
                <span className="ml-2 text-xs font-semibold uppercase tracking-[0.18em]">NB</span>
              </Button>
            )}

            <div className="flex-1 rounded-[28px] border bg-background/90 px-3 py-2 shadow-sm">
              <div className="flex items-end gap-2">
                <Textarea
                  ref={composerRef}
                  value={draft}
                  onChange={handleDraftChange}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void sendTextMessage();
                    }
                  }}
                  placeholder={textMessagesEnabled ? "Message" : "Messaging unavailable"}
                  disabled={!textMessagesEnabled}
                  rows={1}
                  className="min-h-[40px] max-h-32 resize-none border-0 bg-transparent px-0 py-1 shadow-none focus-visible:ring-0"
                />

                <div className="flex items-center gap-1 pb-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 rounded-full"
                    onClick={() => openNativeEmojiKeyboard(composerRef.current)}
                  >
                    <Smile className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </div>

            <Button
              size="icon"
              className="h-11 w-11 rounded-full touch-none select-none"
              onClick={(event) => {
                if (!draft.trim()) {
                  event.preventDefault();
                  if (ignoreVoiceButtonClickRef.current) {
                    ignoreVoiceButtonClickRef.current = false;
                    return;
                  }
                  if (!canUseInlineVoiceRecording()) {
                    voiceInputRef.current?.click();
                    return;
                  }
                  void handleStartLockedVoiceRecording();
                  return;
                }
                void sendTextMessage();
              }}
              onPointerDown={handleVoiceButtonPointerDown}
              onTouchStart={handleVoiceButtonTouchStart}
              onTouchMove={handleVoiceButtonTouchMove}
              onTouchEnd={handleVoiceButtonTouchEnd}
              onTouchCancel={handleVoiceButtonTouchCancel}
              disabled={draft.trim() ? !textMessagesEnabled : !voiceMessagesEnabled}
            >
              {draft.trim() ? <SendHorizontal className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </Button>
          </div>
        )}

        <input
          id="chat-camera-upload"
          name="chatCameraUpload"
          ref={cameraInputRef}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          className="hidden"
          disabled={!attachmentsEnabled}
          onChange={handleFileInput}
        />
        <input
          id="chat-gallery-upload"
          name="chatGalleryUpload"
          ref={galleryInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          disabled={!attachmentsEnabled}
          onChange={handleFileInput}
        />
        <input
          id="chat-audio-upload"
          name="chatAudioUpload"
          ref={audioInputRef}
          type="file"
          accept="audio/*"
          capture
          className="hidden"
          disabled={!attachmentsEnabled}
          onChange={handleFileInput}
        />
        <input
          id="chat-document-upload"
          name="chatDocumentUpload"
          ref={documentInputRef}
          type="file"
          accept=".pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,application/pdf,text/plain,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip,application/x-zip-compressed"
          className="hidden"
          disabled={!attachmentsEnabled}
          onChange={handleFileInput}
        />
        <input
          id="chat-voice-upload"
          name="chatVoiceUpload"
          ref={voiceInputRef}
          type="file"
          accept="audio/*"
          capture
          className="hidden"
          disabled={!voiceMessagesEnabled}
          onChange={handleVoiceFileInput}
        />
      </div>
        </>
      )}

      <Dialog open={sendMoneyOpen} onOpenChange={setSendMoneyOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send NotsipBooks</DialogTitle>
            <DialogDescription>
              {otherMember ? `Send NotsipBooks directly to @${otherMember.user.username}.` : "Money transfers are available in direct chats."}
            </DialogDescription>
          </DialogHeader>

          {!canSendNotsipTransfer ? (
            <div className="rounded-2xl border px-4 py-6 text-sm text-muted-foreground">
              Open a one-to-one conversation to send NotsipBooks.
            </div>
          ) : walletLoading && !walletData ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border px-4 py-8 text-sm text-muted-foreground">
              <Spinner />
              Loading your wallet...
            </div>
          ) : sendMoneyStep === "amount" ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-3xl border bg-muted/30 px-4 py-3">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={otherMember?.user.profilePictureUrl ?? undefined} />
                  <AvatarFallback>{otherMember?.user.username.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">@{otherMember?.user.username}</div>
                  <div className="text-xs text-muted-foreground">Choose how many NotsipBooks you want to send.</div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground" htmlFor="transfer-amount">
                  Amount
                </label>
                <Input
                  id="transfer-amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  placeholder="0.00"
                  value={transferAmount}
                  onChange={(event) => {
                    transferClientRequestIdRef.current = null;
                    setTransferAmount(event.target.value);
                  }}
                />
              </div>

              <Button className="w-full" onClick={() => handleAdvanceSendMoneyStep()}>
                Continue
              </Button>
            </div>
          ) : sendMoneyStep === "setup" ? (
            <div className="space-y-4">
              <div className="rounded-2xl border bg-muted/40 px-4 py-3 text-sm">
                <div className="font-medium">Create your 6-digit transfer PIN</div>
                <div className="mt-1 text-muted-foreground">
                  This PIN protects chat payments and wallet access and is different from your sign-in password.
                </div>
              </div>

              <div className="rounded-2xl border bg-background/70 px-4 py-3 text-sm">
                Sending <span className="font-semibold">{transferAmount || "0.00"} NB</span> to @{otherMember?.user.username}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">New PIN</div>
                <InputOTP
                  maxLength={6}
                  value={transferPinSetup}
                  onChange={(value) => setTransferPinSetup(value.replace(/\D/g, "").slice(0, 6))}
                  containerClassName="justify-center"
                >
                  <InputOTPGroup>
                    {Array.from({ length: 6 }).map((_, index) => (
                      <InputOTPSlot key={`setup-pin-${index}`} index={index} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Confirm PIN</div>
                <InputOTP
                  maxLength={6}
                  value={transferPinConfirm}
                  onChange={(value) => setTransferPinConfirm(value.replace(/\D/g, "").slice(0, 6))}
                  containerClassName="justify-center"
                >
                  <InputOTPGroup>
                    {Array.from({ length: 6 }).map((_, index) => (
                      <InputOTPSlot key={`confirm-pin-${index}`} index={index} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setSendMoneyStep("amount")} disabled={sendingTransfer}>
                  Back
                </Button>
                <Button className="flex-1" onClick={() => void handleCreateTransferPin()} disabled={sendingTransfer}>
                  {sendingTransfer ? "Saving PIN..." : "Continue"}
                </Button>
              </div>
            </div>
          ) : walletData ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-3xl border bg-muted/30 px-4 py-3">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={otherMember?.user.profilePictureUrl ?? undefined} />
                  <AvatarFallback>{otherMember?.user.username.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">@{otherMember?.user.username}</div>
                  <div className="text-xs text-muted-foreground">Confirm this transfer with your 6-digit PIN.</div>
                </div>
              </div>

              <div className="rounded-2xl border bg-background/70 px-4 py-3 text-sm">
                Sending <span className="font-semibold">{transferAmount || "0.00"} NB</span> to @{otherMember?.user.username}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">6-digit PIN</div>
                <InputOTP
                  maxLength={6}
                  value={transferPin}
                  onChange={(value) => setTransferPin(value.replace(/\D/g, "").slice(0, 6))}
                  containerClassName="justify-center"
                >
                  <InputOTPGroup>
                    {Array.from({ length: 6 }).map((_, index) => (
                      <InputOTPSlot key={`transfer-pin-${index}`} index={index} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>

              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setSendMoneyStep("amount")} disabled={sendingTransfer}>
                  Back
                </Button>
                <Button className="flex-1" onClick={() => void handleSendNotsipTransfer()} disabled={sendingTransfer}>
                  {sendingTransfer ? "Sending..." : "Send NotsipBooks"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border px-4 py-6 text-sm text-muted-foreground">
              Your wallet is not ready yet. Please try again in a moment.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={attachmentOpen} onOpenChange={setAttachmentOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add to chat</DialogTitle>
            <DialogDescription>Attach media, a document, or a quick shared item.</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" className="h-24 flex-col gap-2" onClick={() => documentInputRef.current?.click()} disabled={!attachmentsEnabled}>
              <FileText className="h-5 w-5" />
              Document
            </Button>
            <Button variant="outline" className="h-24 flex-col gap-2" onClick={() => cameraInputRef.current?.click()} disabled={!attachmentsEnabled}>
              <Film className="h-5 w-5" />
              Camera
            </Button>
            <Button variant="outline" className="h-24 flex-col gap-2" onClick={() => galleryInputRef.current?.click()} disabled={!attachmentsEnabled}>
              <ImageIcon className="h-5 w-5" />
              Gallery
            </Button>
            <Button variant="outline" className="h-24 flex-col gap-2" onClick={() => audioInputRef.current?.click()} disabled={!attachmentsEnabled}>
              <Mic className="h-5 w-5" />
              Audio
            </Button>
            <Button
              variant="outline"
              className="h-24 flex-col gap-2"
              onClick={() => void handleSendGifAttachment()}
              disabled={!attachmentsEnabled}
            >
              <Smile className="h-5 w-5" />
              GIF
            </Button>
            <Button
              variant="outline"
              className="h-24 flex-col gap-2"
              onClick={() => void handleSendLocationAttachment()}
              disabled={!attachmentsEnabled}
            >
              <MapPin className="h-5 w-5" />
              Location
            </Button>
            <Button
              variant="outline"
              className="h-24 flex-col gap-2"
              onClick={() => void handleSendContactAttachment()}
              disabled={!attachmentsEnabled}
            >
              <Phone className="h-5 w-5" />
              Contact
            </Button>
            <Button
              variant="outline"
              className="h-24 flex-col gap-2"
              onClick={() => void handleSendPollAttachment()}
              disabled={!attachmentsEnabled}
            >
              <Info className="h-5 w-5" />
              Poll
            </Button>
            <Button
              variant="outline"
              className="h-24 flex-col gap-2"
              onClick={() => void handleSendStickerAttachment()}
              disabled={!attachmentsEnabled}
            >
              <Sticker className="h-5 w-5" />
              Sticker
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(viewerMediaUrl)}
        onOpenChange={(open) => {
          if (!open) {
            setViewerMediaUrl(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Shared media</DialogTitle>
            <DialogDescription>
              {viewerMediaUrl ? "Previewing the selected attachment." : "Media preview"}
            </DialogDescription>
          </DialogHeader>

          {viewerMediaUrl && (
            <div className="space-y-4">
              {(() => {
                const selectedMedia = mediaEntries.find((entry) => entry.mediaUrl === viewerMediaUrl) ?? null;
                if (selectedMedia?.type === "VIDEO") {
                  return <video src={resolvedViewerMediaUrl ?? undefined} className="max-h-[70vh] w-full rounded-2xl bg-black" controls autoPlay />;
                }

                if (selectedMedia?.type === "AUDIO") {
                  return <audio src={resolvedViewerMediaUrl ?? undefined} controls className="w-full" />;
                }

                return <img src={resolvedViewerMediaUrl ?? undefined} alt="Shared media" className="max-h-[70vh] w-full rounded-2xl object-contain" />;
              })()}

              <div className="rounded-2xl border bg-muted/40 p-4 text-sm">
                <div className="font-medium">{mediaEntries.find((entry) => entry.mediaUrl === viewerMediaUrl)?.content ?? "Attachment"}</div>
                <div className="mt-1 text-muted-foreground">
                  {format(
                    new Date(mediaEntries.find((entry) => entry.mediaUrl === viewerMediaUrl)?.createdAt ?? new Date()),
                    "PPP p",
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(profilePreviewUrl)}
        onOpenChange={(open) => {
          if (!open) {
            setProfilePreviewUrl(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto bg-black/95 p-2 sm:max-w-xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Profile photo</DialogTitle>
            <DialogDescription>Expanded profile picture preview.</DialogDescription>
          </DialogHeader>
          {resolvedProfilePreviewUrl ? (
            <img src={resolvedProfilePreviewUrl} alt="Profile photo" className="max-h-[82vh] w-full rounded-2xl object-contain" />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={disappearingOpen} onOpenChange={setDisappearingOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Disappearing messages</DialogTitle>
            <DialogDescription>Choose how long new messages from this device stay in this chat.</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {DISAPPEARING_OPTIONS.map((option) => (
              <button
                key={option.value}
                className={cn(
                  "w-full rounded-2xl border px-4 py-3 text-left transition-colors",
                  disappearingHours === option.value ? "border-primary bg-primary/5" : "hover:bg-muted/40",
                )}
                onClick={() => {
                  setDisappearingHours(option.value);
                  setDisappearingOpen(false);
                  toast(`Disappearing messages: ${getDisappearingLabel(option.value)}.`);
                }}
              >
                <div className="font-medium">{option.label}</div>
                <div className="mt-1 text-xs text-muted-foreground">{option.description}</div>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={mediaOpen} onOpenChange={setMediaOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Media, Links and Docs</DialogTitle>
            <DialogDescription>Shared content in this conversation.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <section>
              <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                <Film className="h-4 w-4" />
                Media
              </div>
              <div className="grid grid-cols-3 gap-2">
                {mediaEntries.slice(0, 12).map((entry) => (
                  <button
                    key={entry.id}
                    className="overflow-hidden rounded-2xl border bg-muted/40"
                    onClick={() => setViewerMediaUrl(entry.mediaUrl)}
                  >
                    {entry.type === "VIDEO" ? (
                      <video src={entry.mediaUrl ? resolveMediaAccessUrl(entry.mediaUrl) : ""} className="h-24 w-full object-cover" />
                    ) : (
                      <img src={entry.mediaUrl ? resolveMediaAccessUrl(entry.mediaUrl) : ""} alt={entry.content ?? "Media"} className="h-24 w-full object-cover" />
                    )}
                  </button>
                ))}
                {mediaEntries.length === 0 && <div className="col-span-3 text-sm text-muted-foreground">No media yet.</div>}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                <Search className="h-4 w-4" />
                Links
              </div>
              <div className="space-y-2">
                {linkEntries.slice(0, 8).map((entry) => (
                  <a
                    key={`${entry.messageId}-${entry.value}`}
                    href={entry.value}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-2xl border px-3 py-2 text-sm text-primary hover:bg-muted/40"
                  >
                    {entry.value}
                  </a>
                ))}
                {linkEntries.length === 0 && <div className="text-sm text-muted-foreground">No shared links yet.</div>}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                <FileText className="h-4 w-4" />
                Documents
              </div>
              <div className="space-y-2">
                {documentEntries.map((entry) => (
                  <a
                    key={entry.id}
                    href={entry.mediaUrl ? resolveMediaAccessUrl(entry.mediaUrl) : "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 rounded-2xl border px-3 py-3 text-sm hover:bg-muted/40"
                  >
                    <FileText className="h-4 w-4 text-primary" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{String(entry.metadata.filename ?? "Document")}</div>
                      <div className="text-xs text-muted-foreground">{format(new Date(entry.createdAt), "PPP p")}</div>
                    </div>
                  </a>
                ))}
                {documentEntries.length === 0 && <div className="text-sm text-muted-foreground">No shared documents yet.</div>}
              </div>
            </section>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(actionMessage)}
        onOpenChange={(open) => {
          if (!open) {
            setActionMessage(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Message actions</DialogTitle>
            <DialogDescription>Reply, react, inspect, or manage this message.</DialogDescription>
          </DialogHeader>

          {actionMessage && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Button
                  variant="ghost"
                  className="w-full justify-start gap-2"
                  onClick={() => {
                    setReplyingTo(actionMessage);
                    setEditingMessage(null);
                    setActionMessage(null);
                  }}
                >
                  <Reply className="h-4 w-4" />
                  Reply
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-start gap-2"
                  onClick={() => {
                    setReactionMessage(actionMessage);
                    setReactionInput("");
                    setActionMessage(null);
                  }}
                >
                  <Smile className="h-4 w-4" />
                  React
                </Button>
                <Button variant="ghost" className="w-full justify-start gap-2" onClick={() => void handleCopyMessage(actionMessage)}>
                  <Copy className="h-4 w-4" />
                  Copy
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-start gap-2"
                  onClick={() => void handleToggleStar(actionMessage)}
                >
                  <Star className={cn("h-4 w-4", actionMessage.starredByViewer && "fill-current")} />
                  {actionMessage.starredByViewer ? "Unstar" : "Star"}
                </Button>
                {!actionMessageIsTransfer && (
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-2"
                    onClick={() => void handleOpenForwardDialog(actionMessage)}
                  >
                    <Forward className="h-4 w-4" />
                    Forward
                  </Button>
                )}
                {actionMessage.senderId === currentUserId && actionMessage.type === "TEXT" && !actionMessage.isDeleted && !actionMessageIsTransfer && (
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-2"
                    onClick={() => {
                      setEditingMessage(actionMessage);
                      setReplyingTo(null);
                      setDraft(actionMessage.content ?? "");
                      setActionMessage(null);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                    Edit
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="w-full justify-start gap-2"
                  onClick={() => {
                    setMessageInfo(actionMessage);
                    setActionMessage(null);
                  }}
                >
                  <Info className="h-4 w-4" />
                  Info
                </Button>
                {!actionMessageIsTransfer && (
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-2"
                    onClick={() => void handleDeleteForMe(actionMessage)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete for me
                  </Button>
                )}
                {actionMessage.senderId === currentUserId && !actionMessageIsTransfer && (
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-2 text-destructive hover:text-destructive"
                    onClick={() => void handleDeleteForEveryone(actionMessage)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete for everyone
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reactionMessage)}
        onOpenChange={(open) => {
          if (!open) {
            setReactionMessage(null);
            setReactionInput("");
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>React with emoji</DialogTitle>
            <DialogDescription>Open your device emoji keyboard and send any emoji reaction.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Input
              ref={reactionInputRef}
              value={reactionInput}
              onChange={(event) => setReactionInput(event.target.value)}
              placeholder="Type or paste an emoji"
              maxLength={16}
              autoFocus
            />
            <Button variant="outline" className="w-full" onClick={() => openNativeEmojiKeyboard(reactionInputRef.current)}>
              Open emoji keyboard
            </Button>
            <Button className="w-full" onClick={() => void handleReactFromInput()} disabled={!reactionInput.trim()}>
              Send reaction
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(forwardMessage)}
        onOpenChange={(open) => {
          if (!open) {
            setForwardMessage(null);
          }
        }}
      >
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Forward message</DialogTitle>
            <DialogDescription>Select a conversation to receive this forwarded message.</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            {loadingForwardTargets && (
              <div className="flex items-center gap-2 rounded-2xl border px-3 py-3 text-sm text-muted-foreground">
                <Spinner />
                Loading conversations...
              </div>
            )}
            {!loadingForwardTargets &&
              forwardTargets.map((target) => (
                <button
                  key={target.id}
                  className="w-full rounded-2xl border px-3 py-3 text-left hover:bg-muted/40"
                  onClick={() => void handleForwardToChat(target.id)}
                >
                  <div className="font-medium">{target.name}</div>
                  <div className="mt-1 truncate text-xs text-muted-foreground">
                    {target.preview.senderLabel ? `${target.preview.senderLabel}: ${target.preview.text}` : target.preview.text}
                  </div>
                </button>
              ))}
            {!loadingForwardTargets && forwardTargets.length === 0 && (
              <div className="rounded-2xl border px-3 py-3 text-sm text-muted-foreground">
                No other conversations available for forwarding.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(messageInfo)}
        onOpenChange={(open) => {
          if (!open) {
            setMessageInfo(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Message info</DialogTitle>
            <DialogDescription>Delivery, reactions, and read state for this message.</DialogDescription>
          </DialogHeader>

          {messageInfo && (
            <div className="space-y-4 text-sm">
              <div className="rounded-2xl border bg-muted/40 p-4">
                <div className="font-medium">{messageInfo.content ?? messageInfo.type}</div>
                <div className="mt-1 text-xs text-muted-foreground">Sent by @{messageInfo.sender.username}</div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Sent</div>
                  <div className="mt-1 font-medium">{format(new Date(messageInfo.createdAt), "PPP p")}</div>
                </div>
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Status</div>
                  <div className="mt-1 font-medium">
                    {messageInfo.clientStatus === "sending"
                      ? "Sending"
                      : messageInfo.deliveryStatus === "read"
                        ? "Read"
                        : messageInfo.deliveryStatus === "delivered"
                          ? "Delivered"
                          : "Sent"}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Starred</div>
                  <div className="mt-1 font-medium">{messageInfo.starredByViewer ? "Saved" : "Not saved"}</div>
                </div>
                <div className="rounded-2xl border p-3">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Forwarded</div>
                  <div className="mt-1 font-medium">
                    {messageInfo.metadata.forwarded ? `${messageInfo.forwardedCount > 5 ? "Many times" : "Yes"}` : "No"}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border p-4">
                <div className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Read by</div>
                <div className="space-y-2">
                  {messageInfo.reads.map((read) => (
                    <div key={`${read.userId}-${read.readAt}`} className="flex items-center justify-between">
                      <span className="text-foreground">{read.userId === currentUserId ? "You" : `@${read.user.username}`}</span>
                      <span className="text-xs text-muted-foreground">{format(new Date(read.readAt), "p")}</span>
                    </div>
                  ))}
                  {messageInfo.reads.length === 0 && <div className="text-muted-foreground">Not read yet.</div>}
                </div>
              </div>

              <div className="rounded-2xl border p-4">
                <div className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Reactions</div>
                <div className="flex flex-wrap gap-2">
                  {messageInfo.reactions.map((reaction) => (
                    <div key={reaction.id} className="rounded-full bg-muted px-3 py-1 text-xs">
                      {reaction.emoji} @{reaction.user.username}
                    </div>
                  ))}
                  {messageInfo.reactions.length === 0 && <div className="text-muted-foreground">No reactions yet.</div>}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

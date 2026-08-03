"use client";

import { type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  Check,
  CheckCheck,
  Clapperboard,
  CircleSlash2,
  Clock3,
  FileText,
  Forward,
  MapPin,
  Mic,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  RefreshCw,
  ShieldCheck,
  Star,
  UserMinus,
  UserPlus,
  Video,
  Wallet,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMediaAccessUrl } from "@/lib/api/use-media-access-url";
import { cn } from "@/lib/utils";
import { ChatMessage, formatDurationLabel, formatMessageTime, getGroupedState } from "./chat-room-types";
import { VoiceMessageBubble } from "./voice-message-bubble";
import { useAppShell } from "@/components/providers/app-shell-provider";

const SEARCH_HIGHLIGHT_CLASS = "bg-primary/15 text-foreground";

function highlightMatch(content: string, query: string) {
  if (!query.trim()) {
    return content;
  }

  const index = content.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) {
    return content;
  }

  const before = content.slice(0, index);
  const match = content.slice(index, index + query.length);
  const after = content.slice(index + query.length);

  return (
    <>
      {before}
      <mark className={SEARCH_HIGHLIGHT_CLASS}>{match}</mark>
      {after}
    </>
  );
}

function renderTextContent(content: string, query: string) {
  const parts = content.split(/(https?:\/\/\S+)/g);

  return parts.map((part, index) => {
    if (!part) {
      return null;
    }

    if (/^https?:\/\/\S+$/i.test(part)) {
      return (
        <a
          key={`${part}-${index}`}
          href={part}
          target="_blank"
          rel="noreferrer"
          className="break-all text-current underline decoration-current/40 underline-offset-4"
        >
          {part}
        </a>
      );
    }

    return <span key={`${part}-${index}`}>{highlightMatch(part, query)}</span>;
  });
}

function getForwardedLabel(message: ChatMessage) {
  if (!message.metadata.forwarded) {
    return null;
  }

  return message.forwardedCount > 5 ? "Forwarded many times" : "Forwarded";
}

function getSystemEvent(message: ChatMessage): { icon: ReactNode; title: string; subtitle: string | null } {
  const eventType = typeof message.metadata.eventType === "string" ? message.metadata.eventType : null;

  if (eventType === "call") {
    const callType = typeof message.metadata.callType === "string" ? message.metadata.callType.toLowerCase() : "voice";
    const callStatus = typeof message.metadata.callStatus === "string" ? message.metadata.callStatus.toLowerCase() : "";
    const direction = typeof message.metadata.direction === "string" ? message.metadata.direction.toLowerCase() : "";
    const duration = formatDurationLabel(
      typeof message.metadata.durationSeconds === "number" ? message.metadata.durationSeconds : null,
    );

    if (callStatus === "missed") {
      return {
        icon: <PhoneMissed className="h-4 w-4 text-destructive" />,
        title: `Missed ${callType} call`,
        subtitle: null,
      };
    }

    if (callType === "video") {
      return {
        icon: <Video className="h-4 w-4 text-primary" />,
        title: direction === "incoming" ? "Incoming video call" : "Outgoing video call",
        subtitle: duration ? `Duration ${duration}` : null,
      };
    }

    return {
      icon: direction === "incoming" ? <PhoneIncoming className="h-4 w-4 text-primary" /> : <PhoneCall className="h-4 w-4 text-primary" />,
      title: direction === "incoming" ? "Incoming voice call" : "Outgoing voice call",
      subtitle: duration ? `Duration ${duration}` : null,
    };
  }

  if (eventType === "member_added") {
    return {
      icon: <UserPlus className="h-4 w-4 text-primary" />,
      title: message.content ?? "Member added",
      subtitle: null,
    };
  }

  if (eventType === "member_left") {
    return {
      icon: <UserMinus className="h-4 w-4 text-muted-foreground" />,
      title: message.content ?? "Member left",
      subtitle: null,
    };
  }

  if (eventType === "group_created") {
    return {
      icon: <ShieldCheck className="h-4 w-4 text-primary" />,
      title: message.content ?? "Group created",
      subtitle: "System update",
    };
  }

  return {
    icon: <ShieldCheck className="h-4 w-4 text-muted-foreground" />,
    title: message.content ?? "System message",
    subtitle: null,
  };
}

function getTransferDirectionLabel(message: ChatMessage, currentUserId: string) {
  const senderUsername = typeof message.metadata.senderUsername === "string" ? message.metadata.senderUsername : message.sender.username;
  const recipientUsername =
    typeof message.metadata.recipientUsername === "string" ? message.metadata.recipientUsername : "recipient";

  return message.senderId === currentUserId ? `To @${recipientUsername}` : `From @${senderUsername}`;
}

function getSharedFeedPayload(message: ChatMessage) {
  const sharedPostId = typeof message.metadata.sharedPostId === "string" ? message.metadata.sharedPostId : null;
  const sharedReelId = typeof message.metadata.sharedReelId === "string" ? message.metadata.sharedReelId : null;
  if (!sharedPostId && !sharedReelId) {
    return null;
  }

  const kind = sharedReelId ? "reel" : "post";
  return {
    kind,
    id: sharedReelId ?? sharedPostId!,
    authorUsername:
      typeof message.metadata.sharedReelAuthorUsername === "string"
        ? message.metadata.sharedReelAuthorUsername
        : typeof message.metadata.sharedPostAuthorUsername === "string"
          ? message.metadata.sharedPostAuthorUsername
          : "creator",
    caption:
      typeof message.metadata.sharedReelCaption === "string"
        ? message.metadata.sharedReelCaption
        : typeof message.metadata.sharedPostCaption === "string"
          ? message.metadata.sharedPostCaption
          : null,
    mediaType:
      typeof message.metadata.sharedReelMediaType === "string"
        ? "VIDEO"
        : typeof message.metadata.sharedPostMediaType === "string"
          ? message.metadata.sharedPostMediaType
          : kind === "reel"
            ? "VIDEO"
            : "TEXT",
    mediaUrl:
      typeof message.metadata.sharedReelVideoUrl === "string"
        ? message.metadata.sharedReelVideoUrl
        : typeof message.metadata.sharedPostMediaUrl === "string"
          ? message.metadata.sharedPostMediaUrl
          : null,
    thumbnailUrl:
      typeof message.metadata.sharedReelThumbnailUrl === "string"
        ? message.metadata.sharedReelThumbnailUrl
        : typeof message.metadata.sharedPostThumbnailUrl === "string"
          ? message.metadata.sharedPostThumbnailUrl
          : null,
  };
}

export function ChatMessageItem({
  message,
  previousMessage,
  nextMessage,
  currentUserId,
  searchQuery,
  onJumpToMessage,
  onOpenMedia,
  onOpenActions,
  onToggleReaction,
  registerMessageRef,
  onMarkVoiceMessagePlayed,
  onRetryAttachment,
}: {
  message: ChatMessage;
  previousMessage: ChatMessage | null;
  nextMessage: ChatMessage | null;
  currentUserId: string;
  searchQuery: string;
  onJumpToMessage: (messageId: string) => void;
  onOpenMedia: (mediaUrl: string) => void;
  onOpenActions: (message: ChatMessage) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onMarkVoiceMessagePlayed: (messageId: string, playbackRate: number) => Promise<void> | void;
  onRetryAttachment: (messageId: string) => void;
  registerMessageRef: (messageId: string, node: HTMLDivElement | null) => void;
}) {
  const { focusPost, focusReel } = useAppShell();
  const isOwn = message.senderId === currentUserId;
  const forwardedLabel = getForwardedLabel(message);
  const sharedFeed = getSharedFeedPayload(message);
  const resolvedSenderAvatarUrl = useMediaAccessUrl(message.sender.profilePictureUrl);
  const resolvedMessageMediaUrl = useMediaAccessUrl(message.mediaUrl);
  const resolvedSharedMediaUrl = useMediaAccessUrl(sharedFeed?.mediaUrl);
  const resolvedSharedThumbnailUrl = useMediaAccessUrl(sharedFeed?.thumbnailUrl);
  const rawStatusPreviewUrl =
    typeof message.metadata.statusPreviewUrl === "string"
      ? message.metadata.statusPreviewUrl
      : null;
  const resolvedStatusPreviewUrl = useMediaAccessUrl(rawStatusPreviewUrl);
  const { groupedWithPrevious, groupedWithNext } = getGroupedState(previousMessage, nextMessage, message);
  const callViewerDirection =
    typeof message.metadata.callerId === "string" && message.metadata.callerId === currentUserId
      ? "outgoing"
      : typeof message.metadata.receiverId === "string" && message.metadata.receiverId === currentUserId
        ? "incoming"
        : typeof message.metadata.direction === "string"
          ? String(message.metadata.direction).toLowerCase()
          : "";
  const reactionGroups = Object.values(
    message.reactions.reduce<Record<string, { emoji: string; count: number; reacted: boolean }>>((acc, reaction) => {
      const existing = acc[reaction.emoji] ?? {
        emoji: reaction.emoji,
        count: 0,
        reacted: false,
      };
      existing.count += 1;
      existing.reacted ||= reaction.userId === currentUserId;
      acc[reaction.emoji] = existing;
      return acc;
    }, {}),
  );

  const bubbleTone = isOwn
    ? "bg-primary text-primary-foreground"
    : "border border-border/80 bg-card text-card-foreground";
  const nextAutoPlayMessageId =
    !isOwn && nextMessage?.type === "AUDIO" && nextMessage.senderId !== currentUserId ? nextMessage.id : null;
  const failedAttachmentLabel =
    message.type === "AUDIO" && message.metadata.voiceMessage
      ? "Couldn't send the voice message. Tap to retry."
      : "Couldn't send this attachment. Tap to retry.";

  const statusIcon =
    message.clientStatus === "sending" ? (
      <Clock3 className="h-3.5 w-3.5" />
    ) : message.clientStatus === "queued" ? (
      <Clock3 className="h-3.5 w-3.5 opacity-75" />
    ) : message.clientStatus === "failed" ? (
      <CircleSlash2 className="h-3.5 w-3.5 text-destructive" />
    ) : message.deliveryStatus === "read" ? (
      <CheckCheck className="h-3.5 w-3.5 text-sky-500" />
    ) : message.deliveryStatus === "delivered" ? (
      <CheckCheck className="h-3.5 w-3.5 opacity-75" />
    ) : (
      <Check className="h-3.5 w-3.5 opacity-75" />
    );

  function handlePointerStart(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse") {
      return;
    }

    const timer = window.setTimeout(() => {
      onOpenActions(message);
    }, 450);

    function clear() {
      clearTimeout(timer);
      window.removeEventListener("pointerup", clear);
      window.removeEventListener("pointercancel", clear);
    }

    window.addEventListener("pointerup", clear);
    window.addEventListener("pointercancel", clear);
  }

  if (message.type === "SYSTEM") {
    const event = (() => {
      const eventType = typeof message.metadata.eventType === "string" ? message.metadata.eventType : null;
      if (eventType !== "call") {
        return getSystemEvent(message);
      }

      const callType = typeof message.metadata.callType === "string" ? message.metadata.callType.toLowerCase() : "voice";
      const callStatus = typeof message.metadata.callStatus === "string" ? message.metadata.callStatus.toLowerCase() : "";
      const duration = formatDurationLabel(
        typeof message.metadata.durationSeconds === "number" ? message.metadata.durationSeconds : null,
      );

      if (callStatus === "missed") {
        return {
          icon: <PhoneMissed className="h-4 w-4 text-destructive" />,
          title: callViewerDirection === "outgoing" ? `Unanswered ${callType} call` : `Missed ${callType} call`,
          subtitle: null,
        };
      }

      if (callStatus === "rejected") {
        return {
          icon: <PhoneMissed className="h-4 w-4 text-destructive" />,
          title: `${callType[0]?.toUpperCase() ?? "V"}${callType.slice(1)} call declined`,
          subtitle: null,
        };
      }

      if (callStatus === "cancelled") {
        return {
          icon: <PhoneMissed className="h-4 w-4 text-muted-foreground" />,
          title: `${callType[0]?.toUpperCase() ?? "V"}${callType.slice(1)} call cancelled`,
          subtitle: null,
        };
      }

      if (callType === "video") {
        return {
          icon: <Video className="h-4 w-4 text-primary" />,
          title: callViewerDirection === "incoming" ? "Incoming video call" : "Outgoing video call",
          subtitle: duration ? `Duration ${duration}` : null,
        };
      }

      return {
        icon:
          callViewerDirection === "incoming"
            ? <PhoneIncoming className="h-4 w-4 text-primary" />
            : <PhoneCall className="h-4 w-4 text-primary" />,
        title: callViewerDirection === "incoming" ? "Incoming voice call" : "Outgoing voice call",
        subtitle: duration ? `Duration ${duration}` : null,
      };
    })();

    return (
      <div
        ref={(node) => registerMessageRef(message.id, node)}
        className="my-3 flex justify-center"
        onContextMenu={(event) => {
          event.preventDefault();
          onOpenActions(message);
        }}
        onPointerDown={handlePointerStart}
      >
        <div className="max-w-[84%] rounded-2xl border border-border/70 bg-card/85 px-4 py-3 text-center shadow-sm backdrop-blur">
          <div className="flex items-center justify-center gap-2 text-sm font-medium text-foreground">
            {event.icon}
            <span>{event.title}</span>
          </div>
          {event.subtitle && <div className="mt-1 text-xs text-muted-foreground">{event.subtitle}</div>}
          <div className="mt-2 text-[11px] text-muted-foreground">{formatMessageTime(message.createdAt)}</div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={(node) => registerMessageRef(message.id, node)}
      className={cn("group mb-1 flex", isOwn ? "justify-end" : "justify-start")}
      onContextMenu={(event) => {
        event.preventDefault();
        onOpenActions(message);
      }}
      onPointerDown={handlePointerStart}
    >
      <div className={cn("flex items-end gap-2", isOwn && "flex-row-reverse")}>
        {!isOwn && !groupedWithNext ? (
          <Avatar className="mb-1 h-8 w-8">
            <AvatarImage src={resolvedSenderAvatarUrl ?? undefined} />
            <AvatarFallback>{message.sender.username.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
        ) : (
          <div className="w-8" />
        )}

        <div className={cn("relative max-w-[76%]", (message.type === "IMAGE" || message.type === "VIDEO") && "max-w-[78%]")}>
          <div
            className={cn(
              "rounded-3xl px-3 py-2 shadow-sm",
              bubbleTone,
              groupedWithPrevious ? "mt-0.5" : "mt-2",
              isOwn ? "rounded-br-md" : "rounded-bl-md",
            )}
          >
            {forwardedLabel && (
              <div
                className={cn(
                  "mb-2 flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide",
                  isOwn ? "text-primary-foreground/75" : "text-muted-foreground",
                )}
              >
                <Forward className="h-3 w-3" />
                {forwardedLabel}
              </div>
            )}

            {message.replyTo && (
              <button
                className={cn(
                  "mb-2 flex w-full items-start gap-2 rounded-2xl border px-3 py-2 text-left text-xs",
                  isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                )}
                onClick={() => onJumpToMessage(message.replyTo!.id)}
              >
                <div className="mt-0.5 h-8 w-1 rounded-full bg-primary/70" />
                <div className="min-w-0">
                  <div className="font-semibold">{message.replyTo.sender.username}</div>
                  <div className="truncate opacity-80">{message.replyTo.content ?? "Attachment"}</div>
                </div>
              </button>
            )}

            {message.isDeleted ? (
              <div className="text-sm italic opacity-75">This message was deleted.</div>
            ) : message.type === "TEXT" ? (
              <div className="space-y-2">
                {sharedFeed && (
                  <button
                    className={cn(
                      "group/shared w-full overflow-hidden rounded-2xl border text-left transition hover:scale-[1.01]",
                      isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                    )}
                    onClick={() => {
                      if (sharedFeed.kind === "reel") {
                        focusReel(sharedFeed.id);
                      } else {
                        focusPost(sharedFeed.id);
                      }
                    }}
                  >
                    <div className="flex gap-3 p-2">
                      <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-black/15">
                        {resolvedSharedThumbnailUrl || resolvedSharedMediaUrl ? (
                          sharedFeed.mediaType === "VIDEO" ? (
                            <video
                              src={resolvedSharedMediaUrl ?? resolvedSharedThumbnailUrl ?? undefined}
                              poster={resolvedSharedThumbnailUrl ?? undefined}
                              className="h-full w-full object-cover"
                              muted
                              playsInline
                            />
                          ) : (
                            <img
                              src={resolvedSharedThumbnailUrl ?? resolvedSharedMediaUrl ?? ""}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          )
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-slate-700 text-white">
                            <Clapperboard className="h-6 w-6" />
                          </div>
                        )}
                        {sharedFeed.kind === "reel" && (
                          <div className="absolute inset-x-1 bottom-1 rounded-full bg-black/60 px-1.5 py-0.5 text-center text-[9px] font-semibold text-white">
                            REEL
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 py-1">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] opacity-70">
                          Shared {sharedFeed.kind}
                        </div>
                        <div className="mt-1 truncate text-sm font-semibold">@{sharedFeed.authorUsername}</div>
                        <div className="mt-1 line-clamp-2 text-xs opacity-80">
                          {sharedFeed.caption || (sharedFeed.kind === "reel" ? "Open reel in Feed" : "Open post in Feed")}
                        </div>
                        <div className="mt-2 text-[11px] font-medium opacity-70">Tap to open in NotsipBook</div>
                      </div>
                    </div>
                  </button>
                )}
                {!sharedFeed && message.metadata.displayType === "location" && (
                  <a
                    href={String(message.metadata.mapUrl || "#")}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border px-3 py-3 text-sm",
                      isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                    )}
                  >
                    <div className="rounded-full bg-primary/15 p-2 text-primary">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="font-semibold">{message.content}</div>
                      <div className="text-xs opacity-80">Shared location</div>
                    </div>
                  </a>
                )}
                {!sharedFeed && message.metadata.displayType === "contact" && (
                  <div
                    className={cn(
                      "rounded-2xl border px-3 py-3 text-sm",
                      isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                    )}
                  >
                    <div className="font-semibold">{message.content}</div>
                    <div className="text-xs opacity-80">{String(message.metadata.value ?? "")}</div>
                  </div>
                )}
                {!sharedFeed && message.metadata.displayType === "status_reply" && (
                  <div
                    className={cn(
                      "rounded-2xl border px-3 py-3 text-sm",
                      isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                    )}
                  >
                    <div className="mb-2 text-xs font-medium uppercase tracking-wide opacity-75">
                      Replied to @{String(message.metadata.statusUsername ?? "status")}
                    </div>
                    {resolvedStatusPreviewUrl && (
                      <button
                        className="mb-2 overflow-hidden rounded-2xl"
                        onClick={() => onOpenMedia(resolvedStatusPreviewUrl)}
                      >
                        {/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(resolvedStatusPreviewUrl) ? (
                          <video src={resolvedStatusPreviewUrl} className="max-h-48 w-full object-cover" muted />
                        ) : (
                          <img
                            src={resolvedStatusPreviewUrl}
                            alt="Status preview"
                            className="max-h-48 w-full object-cover"
                          />
                        )}
                      </button>
                    )}
                    <div>{message.content}</div>
                  </div>
                )}
                {!sharedFeed && message.metadata.displayType === "notsip_transfer" ? (
                  <div
                    className={cn(
                      "rounded-2xl border px-3 py-3 text-sm",
                      isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                    )}
                  >
                    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] opacity-80">
                      <Wallet className="h-4 w-4" />
                      NotsipBooks
                    </div>
                    <div className="mt-3 text-2xl font-semibold leading-none">
                      {typeof message.metadata.amountNotsip === "string" ? message.metadata.amountNotsip : "0.00"} NB
                    </div>
                    <div className="mt-2 text-xs opacity-80">{getTransferDirectionLabel(message, currentUserId)}</div>
                    {typeof message.metadata.senderUsername === "string" || typeof message.metadata.recipientUsername === "string" ? (
                      <div className="mt-1 text-[11px] opacity-75">
                        {message.senderId === currentUserId
                          ? `Recipient: @${String(message.metadata.recipientUsername ?? "unknown")}`
                          : `Sender: @${String(message.metadata.senderUsername ?? "unknown")}`}
                      </div>
                    ) : null}
                    {typeof message.metadata.transferReference === "string" && (
                      <div
                        className={cn(
                          "mt-3 rounded-xl px-3 py-2 text-[11px]",
                          isOwn ? "bg-primary-foreground/10 text-primary-foreground/85" : "bg-background/75 text-muted-foreground",
                        )}
                      >
                        FT Id {message.metadata.transferReference} - Fee 0.00 NB
                      </div>
                    )}
                  </div>
                ) : !sharedFeed && message.metadata.displayType === "poll" ? (
                  <div
                    className={cn(
                      "rounded-2xl border px-3 py-3 text-sm",
                      isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                    )}
                  >
                    <div className="mb-2 font-semibold">{message.content}</div>
                    <div className="space-y-2">
                      {Array.isArray(message.metadata.options) &&
                        message.metadata.options.map((option) => (
                          <div key={String(option)} className="rounded-full bg-background/70 px-3 py-2 text-xs text-foreground">
                            {String(option)}
                          </div>
                        ))}
                    </div>
                  </div>
                ) : !sharedFeed && message.metadata.displayType === "sticker" ? (
                  <div className="text-5xl leading-none">{message.content ?? "Sticker"}</div>
                ) : !sharedFeed && !message.metadata.displayType ? (
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-6">
                    {renderTextContent(message.content ?? "", searchQuery)}
                  </p>
                ) : null}
              </div>
            ) : message.type === "IMAGE" ? (
              <div className="space-y-2">
                <button className="overflow-hidden rounded-2xl" onClick={() => resolvedMessageMediaUrl && onOpenMedia(resolvedMessageMediaUrl)}>
                  <img src={resolvedMessageMediaUrl ?? ""} alt={message.content ?? "Shared image"} className="max-h-80 w-full object-cover" />
                </button>
                {message.content && <p className="text-sm leading-6">{message.content}</p>}
              </div>
            ) : message.type === "VIDEO" ? (
              <div className="space-y-2">
                <button className="overflow-hidden rounded-2xl" onClick={() => resolvedMessageMediaUrl && onOpenMedia(resolvedMessageMediaUrl)}>
                  <video src={resolvedMessageMediaUrl ?? ""} className="max-h-80 w-full rounded-2xl object-cover" controls />
                </button>
                {message.content && <p className="text-sm leading-6">{message.content}</p>}
              </div>
            ) : message.type === "AUDIO" ? (
              <div className="space-y-2">
                <VoiceMessageBubble
                  message={message}
                  isOwn={isOwn}
                  nextAutoPlayMessageId={nextAutoPlayMessageId}
                  onMarkPlayed={onMarkVoiceMessagePlayed}
                />
                {message.content && <p className="text-sm leading-6">{message.content}</p>}
              </div>
            ) : message.type === "DOCUMENT" ? (
              <a
                href={resolvedMessageMediaUrl ?? "#"}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "flex items-center gap-3 rounded-2xl border px-3 py-3 text-sm",
                  isOwn ? "border-primary-foreground/20 bg-primary-foreground/10" : "border-border/80 bg-muted/60",
                )}
              >
                <div className="rounded-full bg-primary/15 p-2 text-primary">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-semibold">{String(message.metadata.filename ?? "Document")}</div>
                  <div className="text-xs opacity-80">{message.content ?? "Tap to open"}</div>
                </div>
              </a>
            ) : (
              <div className="flex items-center gap-2 rounded-full bg-muted px-3 py-2 text-xs text-muted-foreground">
                <Mic className="h-3.5 w-3.5" />
                {message.content ?? "Audio message"}
              </div>
            )}

            {message.clientStatus === "failed" && message.mediaUrl && message.id.startsWith("temp-") && (
              <button
                type="button"
                className={cn(
                  "mt-2 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-medium",
                  isOwn
                    ? "bg-primary-foreground/10 text-primary-foreground"
                    : "bg-destructive/10 text-destructive",
                )}
                onClick={() => onRetryAttachment(message.id)}
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                <span>{failedAttachmentLabel}</span>
              </button>
            )}

            <div
              className={cn(
                "mt-2 flex items-center gap-1 text-[11px]",
                isOwn ? "justify-end text-primary-foreground/80" : "justify-end text-muted-foreground",
              )}
            >
              {message.starredByViewer && <Star className="h-3.5 w-3.5 fill-current" />}
              {message.editedAt && <span>edited</span>}
              {message.expiresAt && <span>disappears</span>}
              <span>{formatMessageTime(message.createdAt)}</span>
              {isOwn && statusIcon}
            </div>
          </div>

          {reactionGroups.length > 0 && (
            <div className={cn("mt-1 flex flex-wrap gap-1", isOwn ? "justify-end" : "justify-start")}>
              {reactionGroups.map((reaction) => (
                <button
                  key={reaction.emoji}
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-xs shadow-sm",
                    reaction.reacted ? "border-primary bg-primary/10 text-primary" : "border-border bg-card/90 text-muted-foreground",
                  )}
                  onClick={() => onToggleReaction(message.id, reaction.emoji)}
                >
                  {reaction.emoji} {reaction.count}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

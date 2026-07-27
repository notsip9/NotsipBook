"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from "lucide-react";
import { io, type Socket } from "socket.io-client";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/auth-provider";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChatMessage } from "@/components/chats/chat-room-types";
import { apiFetch, getStoredAccessToken, refreshApiSession } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { normalizeResponsePayload } from "@/lib/api/normalize-response";
import {
  getSocketUrl,
  invalidateRuntimeConfig,
  isEmbeddedTokenAuthEnabled,
  resolveRuntimeConfig,
  resolveSocketUrl,
} from "@/lib/api/runtime";
import {
  clearPendingNativeIncomingCall,
  readPendingNativeIncomingCall,
  syncNativeBackgroundCallRuntime,
} from "@/lib/native/background-calls";
import {
  syncRealtimeCallCaches,
  syncRealtimeChatActivityCaches,
  syncRealtimeChatDeletedIntoCaches,
  syncRealtimeChatListDeliveredIntoCaches,
  syncRealtimeChatListMessageIntoCaches,
  syncRealtimeChatListReadIntoCaches,
  syncRealtimeDeliveredIntoCaches,
  syncRealtimeFriendGraphInvalidated,
  syncRealtimeMediaProcessedIntoCaches,
  syncRealtimeMessageIntoCaches,
  syncRealtimeNotificationIntoCaches,
  syncRealtimePostDeletedIntoCaches,
  syncRealtimePresenceIntoCaches,
  syncRealtimeReadIntoCaches,
  syncRealtimeReelDeletedIntoCaches,
  syncRealtimeUpdateDeletedIntoCaches,
  syncRealtimeUpdatePublishedIntoCaches,
} from "@/lib/realtime/cache-sync";
import { traceRealtimeLifecycle } from "@/lib/realtime/diagnostics";

type CallType = "VOICE" | "VIDEO";

type IncomingCallPayload = {
  callId: string;
  callerId?: string;
  callerUsername?: string;
  chatId?: string | null;
  callType?: CallType;
  ringtoneUrl?: string;
  wakeScreen?: boolean;
  offer?: RTCSessionDescriptionInit | null;
};

type ActiveCallState = {
  callId: string;
  chatId: string | null;
  callType: CallType;
  peerUserId: string;
  peerUsername: string;
  startedAt: string;
  connectedAt: string | null;
  phase: "calling" | "connecting" | "connected";
  localAudioEnabled: boolean;
  localVideoEnabled: boolean;
};

type StartCallInput = {
  receiverId: string;
  receiverUsername: string;
  chatId?: string | null;
  callType: CallType;
};

type RequestedCallMedia = {
  stream: MediaStream;
  localAudioEnabled: boolean;
  localVideoEnabled: boolean;
};

type RealtimeContextValue = {
  socket: Socket | null;
  connected: boolean;
  startCall: (input: StartCallInput) => Promise<void>;
  activeCall: ActiveCallState | null;
  endActiveCall: () => Promise<void>;
  toggleLocalAudio: () => void;
  toggleLocalVideo: () => void;
};

const CALL_TIMEOUT_MS = 35_000;
const PRESENCE_HEARTBEAT_MS = 25_000;
const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
  },
];
const SOCKET_TRANSPORTS = (process.env.NEXT_PUBLIC_SOCKET_TRANSPORTS ?? "websocket,polling")
  .split(",")
  .map((value) => value.trim())
  .filter((value): value is "polling" | "websocket" => value === "polling" || value === "websocket");
const PREFERRED_SOCKET_TRANSPORTS: Array<"polling" | "websocket"> =
  SOCKET_TRANSPORTS.includes("polling") && SOCKET_TRANSPORTS.includes("websocket")
    ? ["polling", "websocket"]
    : SOCKET_TRANSPORTS.length > 0
      ? SOCKET_TRANSPORTS
      : ["polling", "websocket"];
const TOAST_NOTIFICATION_TYPES = new Set(["FRIEND_REQUEST", "FRIEND_ACCEPTED", "FRIEND_REJECTED", "SYSTEM"]);

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

function formatCallDuration(connectedAt: string | null, now: number) {
  if (!connectedAt) {
    return "Connecting…";
  }

  const elapsed = Math.max(0, Math.floor((now - new Date(connectedAt).getTime()) / 1000));
  const minutes = Math.floor(elapsed / 60);
  const seconds = elapsed % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function describeCallPhase(activeCall: ActiveCallState, now: number) {
  if (activeCall.phase === "calling") {
    return activeCall.callType === "VIDEO" ? "Calling video…" : "Calling voice…";
  }

  if (activeCall.phase === "connecting") {
    return activeCall.callType === "VIDEO" ? "Connecting video…" : "Connecting voice…";
  }

  return formatCallDuration(activeCall.connectedAt, now);
}

function stopTracks(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function mergeMediaTracks(...streams: Array<MediaStream | null>) {
  return new MediaStream(
    streams
      .filter((stream): stream is MediaStream => Boolean(stream))
      .flatMap((stream) => stream.getTracks()),
  );
}

function buildPreferredVideoConstraints(): MediaTrackConstraints {
  return {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    aspectRatio: { ideal: 16 / 9 },
    facingMode: { ideal: "user" },
  };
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

function syncMediaElementStream(element: HTMLMediaElement | null, stream: MediaStream | null) {
  if (!element) {
    return;
  }

  if (element.srcObject !== stream) {
    element.srcObject = stream;
  }

  if (!stream) {
    element.pause();
    return;
  }

  const resumePlayback = () => {
    void element.play().catch((error) => {
      traceRealtimeLifecycle("media_element:play_blocked", {
        tagName: element.tagName.toLowerCase(),
        message: error instanceof Error ? error.message : String(error),
      });
    });
  };

  if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    resumePlayback();
    return;
  }

  const handleLoaded = () => {
    resumePlayback();
    element.removeEventListener("loadedmetadata", handleLoaded);
    element.removeEventListener("canplay", handleLoaded);
  };

  element.addEventListener("loadedmetadata", handleLoaded, { once: true });
  element.addEventListener("canplay", handleLoaded, { once: true });
}

function cloneStreamByKind(stream: MediaStream | null, kind: "audio" | "video") {
  const tracks = kind === "audio" ? stream?.getAudioTracks() : stream?.getVideoTracks();
  return tracks?.length ? new MediaStream(tracks) : null;
}

function describeTracks(stream: MediaStream | null) {
  return {
    audio: stream?.getAudioTracks().map((track) => ({
      id: track.id,
      enabled: track.enabled,
      muted: track.muted,
      readyState: track.readyState,
      label: track.label,
    })) ?? [],
    video: stream?.getVideoTracks().map((track) => ({
      id: track.id,
      enabled: track.enabled,
      muted: track.muted,
      readyState: track.readyState,
      label: track.label,
    })) ?? [],
  };
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { authenticated, runtimeConfig, user, sessionResolved, applySession } = useAuth();
  const { activeChatId } = useAppShell();
  const [socketBaseUrl, setSocketBaseUrl] = useState<string | undefined>(() => getSocketUrl());
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [incomingCall, setIncomingCall] = useState<IncomingCallPayload | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [callClock, setCallClock] = useState(() => Date.now());
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const incomingCallRef = useRef<IncomingCallPayload | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  const activeChatIdRef = useRef<string | null>(activeChatId);
  const socketRef = useRef<Socket | null>(null);
  const socketOriginRef = useRef<string | null>(socketBaseUrl ? socketBaseUrl.replace(/\/$/, "") : null);
  const runtimeConfigRef = useRef(runtimeConfig);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<any>(null);
  const ringtoneCleanupRef = useRef<(() => void) | null>(null);
  const systemNotificationRef = useRef<Notification | null>(null);
  const incomingTimeoutRef = useRef<number | null>(null);
  const pendingIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const pendingAcceptRef = useRef(false);
  const callStartInFlightRef = useRef(false);
  const socketRefreshInFlightRef = useRef(false);
  const socketRecoveryInFlightRef = useRef(false);
  const lastSocketRecoveryAtRef = useRef(0);
  const missedPresenceAckCountRef = useRef(0);
  const recentNotificationIdsRef = useRef<Map<string, number>>(new Map());
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const bindRemoteAudioRef = useCallback((element: HTMLAudioElement | null) => {
    remoteAudioRef.current = element;
    syncMediaElementStream(element, cloneStreamByKind(remoteStream, "audio"));
  }, [remoteStream]);
  const bindRemoteVideoRef = useCallback((element: HTMLVideoElement | null) => {
    remoteVideoRef.current = element;
    syncMediaElementStream(element, cloneStreamByKind(remoteStream, "video"));
  }, [remoteStream]);
  const bindLocalVideoRef = useCallback((element: HTMLVideoElement | null) => {
    localVideoRef.current = element;
    syncMediaElementStream(element, localStream);
  }, [localStream]);
  const rtcConfiguration = useMemo<RTCConfiguration>(
    () => ({
      iceServers: runtimeConfig.webrtcIceServers.length > 0 ? runtimeConfig.webrtcIceServers : DEFAULT_ICE_SERVERS,
    }),
    [runtimeConfig.webrtcIceServers],
  );

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    runtimeConfigRef.current = runtimeConfig;
  }, [runtimeConfig]);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  useEffect(() => {
    remoteStreamRef.current = remoteStream;
  }, [remoteStream]);

  const reconnectRealtime = useCallback(
    async (options: { forceRedetect?: boolean } = {}) => {
      if (!authenticated || !sessionResolved) {
        return null;
      }

      if (options.forceRedetect) {
        invalidateRuntimeConfig();
      }

      const currentSocket = socketRef.current;
      if (currentSocket?.connected && !options.forceRedetect) {
        return currentSocket;
      }

      try {
        if (currentSocket) {
          if (isEmbeddedTokenAuthEnabled()) {
            currentSocket.auth = {
              token: getStoredAccessToken(),
            };
          }

          if (!options.forceRedetect && socketOriginRef.current) {
            currentSocket.connect();
            return currentSocket;
          }
        }

        const nextSocketUrl = await resolveSocketUrl();
        setSocketBaseUrl((current) => (current === nextSocketUrl ? current : nextSocketUrl));

        if (currentSocket) {
          if (socketOriginRef.current === nextSocketUrl.replace(/\/$/, "")) {
            currentSocket.connect();
            return currentSocket;
          }
          currentSocket.disconnect();
          return null;
        }

        return currentSocket;
      } catch {
        currentSocket?.connect();
        return currentSocket;
      }
    },
    [authenticated, sessionResolved],
  );

  const waitForSocketReady = useCallback(
    async (timeoutMs = 4500) => {
      const existingSocket = socketRef.current;
      if (existingSocket?.connected) {
        return existingSocket;
      }

      let candidateSocket = (await reconnectRealtime({
        forceRedetect: !existingSocket,
      })) ?? socketRef.current;

      if (!candidateSocket) {
        await new Promise((resolve) => window.setTimeout(resolve, 200));
        candidateSocket = socketRef.current;
      }

      if (!candidateSocket) {
        throw new Error("Connection unavailable right now. Calls need a live connection.");
      }

      if (candidateSocket.connected) {
        return candidateSocket;
      }

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        let timeoutId: number | null = null;

        const cleanup = () => {
          candidateSocket.off("connect", handleConnect);
          candidateSocket.off("connect_error", handleError);
          if (timeoutId !== null) {
            window.clearTimeout(timeoutId);
          }
        };

        const finish = (callback: () => void) => {
          if (settled) {
            return;
          }

          settled = true;
          cleanup();
          callback();
        };

        const handleConnect = () => {
          finish(resolve);
        };

        const handleError = () => {
          // Let temporary transport hiccups keep retrying until the timeout window expires.
        };

        candidateSocket.on("connect", handleConnect);
        candidateSocket.on("connect_error", handleError);
        candidateSocket.connect();
        timeoutId = window.setTimeout(() => {
          finish(() => reject(new Error("Connection unavailable right now. Calls need a live connection.")));
        }, timeoutMs);
      });

      return candidateSocket;
    },
    [reconnectRealtime],
  );

  useEffect(() => {
    if (!activeCall || activeCall.phase !== "connected") {
      return;
    }

    const interval = window.setInterval(() => {
      setCallClock(Date.now());
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activeCall]);

  const stopAttentionSignals = useCallback(() => {
    ringtoneCleanupRef.current?.();
    ringtoneCleanupRef.current = null;
    systemNotificationRef.current?.close();
    systemNotificationRef.current = null;

    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }

    safeVibrate(0);

    if (incomingTimeoutRef.current) {
      window.clearTimeout(incomingTimeoutRef.current);
      incomingTimeoutRef.current = null;
    }
  }, []);

  const markCallConnected = useCallback((callId: string) => {
    stopAttentionSignals();
    setActiveCall((current) =>
      current && current.callId === callId
        ? { ...current, phase: "connected", connectedAt: current.connectedAt ?? new Date().toISOString() }
        : current,
    );
  }, [stopAttentionSignals]);

  const markCallConnecting = useCallback((callId: string) => {
    setActiveCall((current) =>
      current && current.callId === callId && current.phase !== "connected" && !current.connectedAt
        ? { ...current, phase: "connecting" }
        : current,
    );
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (!("wakeLock" in navigator)) {
      return;
    }

    try {
      wakeLockRef.current = await (navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<any> };
      }).wakeLock?.request("screen");
    } catch {
      wakeLockRef.current = null;
    }
  }, []);

  const playRingtone = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }

    const AudioContextImpl =
      window.AudioContext ??
      (window as Window & {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;

    if (!AudioContextImpl) {
      return;
    }

    const context = new AudioContextImpl();
    let active = true;

    const ring = () => {
      if (!active) {
        return;
      }

      const now = context.currentTime;
      const gain = context.createGain();
      gain.connect(context.destination);
      gain.gain.setValueAtTime(0.0001, now);

      const first = context.createOscillator();
      first.type = "sine";
      first.frequency.setValueAtTime(740, now);
      first.connect(gain);
      first.start(now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      first.stop(now + 0.45);

      const second = context.createOscillator();
      second.type = "sine";
      second.frequency.setValueAtTime(622, now + 0.55);
      second.connect(gain);
      second.start(now + 0.55);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.62);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      second.stop(now + 1);
    };

    void context.resume().then(ring).catch(() => undefined);
    const interval = window.setInterval(ring, 2400);

    ringtoneCleanupRef.current = () => {
      active = false;
      window.clearInterval(interval);
      void context.close().catch(() => undefined);
    };
  }, []);

  const requestCallMedia = useCallback(async (callType: CallType): Promise<RequestedCallMedia> => {
    if (!window.isSecureContext) {
      throw new Error("Calls require HTTPS so the browser can grant microphone and camera access.");
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support live audio/video capture.");
    }

    if (callType === "VOICE") {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      traceRealtimeLifecycle("call:media_acquired", {
        callType,
        tracks: describeTracks(stream),
      });

      return {
        stream,
        localAudioEnabled: stream.getAudioTracks().length > 0,
        localVideoEnabled: false,
      };
    }

    let audioStream: MediaStream | null = null;
    let videoStream: MediaStream | null = null;

    try {
      audioStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
    } catch {
      audioStream = null;
    }

    try {
      videoStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: buildPreferredVideoConstraints(),
      });
    } catch {
      try {
        videoStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: true,
        });
      } catch {
        videoStream = null;
      }
    }

    if (audioStream && videoStream) {
      const stream = mergeMediaTracks(audioStream, videoStream);
      traceRealtimeLifecycle("call:media_acquired", {
        callType,
        tracks: describeTracks(stream),
      });

      return {
        stream,
        localAudioEnabled: stream.getAudioTracks().length > 0,
        localVideoEnabled: stream.getVideoTracks().length > 0,
      };
    }

    if (videoStream) {
      const stream = mergeMediaTracks(videoStream);
      traceRealtimeLifecycle("call:media_acquired", {
        callType,
        tracks: describeTracks(stream),
      });
      toast.info("Microphone access is unavailable right now. The call will continue with video only until audio becomes available.");

      return {
        stream,
        localAudioEnabled: false,
        localVideoEnabled: true,
      };
    }

    if (audioStream) {
      traceRealtimeLifecycle("call:media_acquired", {
        callType,
        tracks: describeTracks(audioStream),
      });
      toast.info("Camera access is unavailable right now. The call will continue with audio until video becomes available.");

      return {
        stream: audioStream,
        localAudioEnabled: true,
        localVideoEnabled: false,
      };
    }

    throw new Error("This browser could not access the microphone or camera for the call.");
  }, []);

  const destroyPeerConnection = useCallback(() => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.ontrack = null;
      peerConnectionRef.current.onicecandidate = null;
      peerConnectionRef.current.onconnectionstatechange = null;
      peerConnectionRef.current.oniceconnectionstatechange = null;
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
  }, []);

  const clearActiveMedia = useCallback(() => {
    stopTracks(localStreamRef.current);
    stopTracks(remoteStreamRef.current);
    setLocalStream(null);
    setRemoteStream(null);
  }, []);

  const resetCallSurface = useCallback(() => {
    destroyPeerConnection();
    clearActiveMedia();
    pendingIceCandidatesRef.current.clear();
    pendingAcceptRef.current = false;
    activeCallRef.current = null;
    setActiveCall(null);
    setCallClock(Date.now());
    stopAttentionSignals();
  }, [clearActiveMedia, destroyPeerConnection, stopAttentionSignals]);

  const queueIceCandidate = useCallback((callId: string, candidate: RTCIceCandidateInit) => {
    const queue = pendingIceCandidatesRef.current.get(callId) ?? [];
    queue.push(candidate);
    pendingIceCandidatesRef.current.set(callId, queue);
  }, []);

  const flushPendingIceCandidates = useCallback(async (callId: string, peerConnection: RTCPeerConnection) => {
    const queued = pendingIceCandidatesRef.current.get(callId);
    if (!queued?.length) {
      return;
    }

    pendingIceCandidatesRef.current.delete(callId);
    for (const candidate of queued) {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
    }
  }, []);

  const createPeerConnection = useCallback((callId: string, peerUserId: string) => {
    const peerConnection = new RTCPeerConnection(rtcConfiguration);
    traceRealtimeLifecycle("call:pc_created", {
      callId,
      peerUserId,
      iceServers: rtcConfiguration.iceServers?.length ?? 0,
    });

    peerConnection.onicecandidate = (event) => {
      if (!event.candidate || !socketRef.current) {
        return;
      }

      traceRealtimeLifecycle("call:ice_send", {
        callId,
        peerUserId,
        candidateType: event.candidate.type ?? null,
        protocol: event.candidate.protocol ?? null,
      });
      socketRef.current.emit("call_ice_candidate", {
        targetUserId: peerUserId,
        callId,
        candidate: event.candidate.toJSON(),
      });
    };

    peerConnection.ontrack = (event) => {
      traceRealtimeLifecycle("call:remote_track", {
        callId,
        peerUserId,
        kind: event.track.kind,
        id: event.track.id,
        muted: event.track.muted,
        readyState: event.track.readyState,
        streamCount: event.streams.length,
      });
      if (event.track.readyState === "live") {
        markCallConnected(callId);
      }
      event.track.onunmute = () => {
        traceRealtimeLifecycle("call:remote_track_unmute", {
          callId,
          kind: event.track.kind,
          id: event.track.id,
        });
        markCallConnected(callId);
      };
      event.track.onmute = () => {
        traceRealtimeLifecycle("call:remote_track_mute", {
          callId,
          kind: event.track.kind,
          id: event.track.id,
        });
      };

      setRemoteStream((current) => {
        const nextStream = event.streams[0];
        if (nextStream) {
          if (!current) {
            return nextStream;
          }

          const mergedStream = new MediaStream(current.getTracks());
          nextStream.getTracks().forEach((track) => {
            if (!mergedStream.getTracks().some((existingTrack) => existingTrack.id === track.id)) {
              mergedStream.addTrack(track);
            }
          });
          return mergedStream;
        }

        if (!current) {
          return new MediaStream([event.track]);
        }

        if (current.getTracks().some((track) => track.id === event.track.id)) {
          return current;
        }

        const mergedStream = new MediaStream(current.getTracks());
        mergedStream.addTrack(event.track);
        return mergedStream;
      });
    };

    peerConnection.onconnectionstatechange = () => {
      const nextState = peerConnection.connectionState;
      traceRealtimeLifecycle("call:pc_state", {
        callId,
        state: nextState,
      });
      if (nextState === "connected") {
        markCallConnected(callId);
        return;
      }

      if (nextState === "connecting") {
        markCallConnecting(callId);
        return;
      }

      if (nextState === "disconnected") {
        markCallConnecting(callId);
        return;
      }

      if (nextState === "failed") {
        toast.error("The call connection failed.");
      }
    };

    peerConnection.oniceconnectionstatechange = () => {
      const nextState = peerConnection.iceConnectionState;
      traceRealtimeLifecycle("call:ice_state", {
        callId,
        state: nextState,
      });
      if (nextState === "connected" || nextState === "completed") {
        markCallConnected(callId);
        return;
      }

      if (nextState === "checking") {
        markCallConnecting(callId);
      }
    };

    peerConnectionRef.current = peerConnection;
    return peerConnection;
  }, [markCallConnected, markCallConnecting, rtcConfiguration]);

  const attachTracksToPeerConnection = useCallback((peerConnection: RTCPeerConnection, stream: MediaStream) => {
    stream.getTracks().forEach((track) => {
      traceRealtimeLifecycle("call:local_track", {
        kind: track.kind,
        id: track.id,
        enabled: track.enabled,
        muted: track.muted,
        readyState: track.readyState,
      });
      peerConnection.addTrack(track, stream);
    });
  }, []);

  const patchCallStatus = useCallback(
    async (callId: string, status: "COMPLETED" | "REJECTED" | "CANCELLED" | "MISSED", metadata?: Record<string, unknown>) => {
      await apiFetch(`/calls/${callId}`, {
        method: "PATCH",
        body: {
          status,
          endedAt: new Date().toISOString(),
          metadata,
        },
      });
    },
    [],
  );

  const announceIncomingCall = useCallback(
    async (payload: IncomingCallPayload) => {
      if ("Notification" in window && Notification.permission === "default") {
        void Notification.requestPermission().catch(() => undefined);
      }

      if ("Notification" in window && Notification.permission === "granted") {
        systemNotificationRef.current?.close();
        systemNotificationRef.current = new Notification("Incoming NotsipBook call", {
          body:
            payload.callType === "VIDEO"
              ? `Video call from ${payload.callerUsername ?? "someone"}`
              : `Voice call from ${payload.callerUsername ?? "someone"}`,
          tag: payload.callId,
          silent: false,
        });
      }

      safeVibrate([300, 150, 300, 150, 400]);

      if (payload.wakeScreen) {
        await requestWakeLock();
      }

      playRingtone();

      incomingTimeoutRef.current = window.setTimeout(() => {
        if (!incomingCallRef.current || incomingCallRef.current.callId !== payload.callId || !payload.callerId) {
          return;
        }

        void patchCallStatus(payload.callId, "MISSED", {
          missedAt: new Date().toISOString(),
        }).catch(() => undefined);
        socketRef.current?.emit("call_hangup", {
          targetUserId: payload.callerId,
          callId: payload.callId,
          reason: "missed",
        });
        stopAttentionSignals();
        setIncomingCall(null);
        toast("Missed call.");
      }, CALL_TIMEOUT_MS);
    },
    [patchCallStatus, playRingtone, requestWakeLock, stopAttentionSignals],
  );

  const mergeIncomingCall = useCallback(
    (payload: IncomingCallPayload) => {
      setIncomingCall((current) => {
      if (current?.callId === payload.callId) {
        return {
          ...current,
          ...payload,
          offer: payload.offer ?? current.offer ?? null,
          };
        }

        void announceIncomingCall(payload);
        return {
          ...payload,
          offer: payload.offer ?? null,
        };
      });
    },
    [announceIncomingCall],
  );

  const startCall = useCallback(
    async ({ receiverId, receiverUsername, chatId = null, callType }: StartCallInput) => {
      if (callStartInFlightRef.current) {
        return;
      }

      callStartInFlightRef.current = true;
      try {
        const readySocket = await waitForSocketReady();

        if (activeCallRef.current || incomingCallRef.current) {
          throw new Error("Finish the current call before starting a new one.");
        }

        const startedAt = new Date().toISOString();
        const media = await requestCallMedia(callType);
        let callId: string | null = null;

        try {
          const payload = await apiFetch<{ call: { id: string } }>("/calls/log", {
            method: "POST",
            body: {
              receiverId,
              ...(chatId ? { chatId } : {}),
              callType,
              status: "ONGOING",
              startedAt,
              metadata: {
                origin: "realtime-provider",
              },
            },
          });
          callId = payload.call.id;

          const nextActiveCall: ActiveCallState = {
            callId,
            chatId,
            callType,
            peerUserId: receiverId,
            peerUsername: receiverUsername,
            startedAt,
            connectedAt: null,
            phase: "calling",
            localAudioEnabled: media.localAudioEnabled,
            localVideoEnabled: media.localVideoEnabled,
          };
          activeCallRef.current = nextActiveCall;
          setLocalStream(null);
          setRemoteStream(null);
          setActiveCall(nextActiveCall);
          await requestWakeLock();

          const peerConnection = createPeerConnection(payload.call.id, receiverId);
          attachTracksToPeerConnection(peerConnection, media.stream);
          setLocalStream(media.stream);
          setRemoteStream(null);
          setActiveCall((current) =>
            current && current.callId === payload.call.id
              ? {
                  ...current,
                  localAudioEnabled: media.localAudioEnabled,
                  localVideoEnabled: media.localVideoEnabled,
                }
              : current,
          );

          const offer = await peerConnection.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: callType === "VIDEO",
          });
          await peerConnection.setLocalDescription(offer);
          await flushPendingIceCandidates(payload.call.id, peerConnection);

          readySocket.emit("call_offer", {
            targetUserId: receiverId,
            callId: payload.call.id,
            ...(chatId ? { chatId } : {}),
            callType,
            offer,
          });
        } catch (error) {
          stopTracks(media.stream);
          if (callId) {
            await patchCallStatus(callId, "CANCELLED", {
              cancelledAt: new Date().toISOString(),
              setupFailed: true,
              setupError: error instanceof Error ? error.message : "Unknown setup error",
            }).catch(() => undefined);
            readySocket.emit("call_hangup", {
              targetUserId: receiverId,
              callId,
              reason: "cancelled",
            });
          }
          resetCallSurface();
          throw error;
        }
      } finally {
        callStartInFlightRef.current = false;
      }
    },
    [attachTracksToPeerConnection, createPeerConnection, flushPendingIceCandidates, patchCallStatus, requestCallMedia, requestWakeLock, resetCallSurface, waitForSocketReady],
  );

  const acceptIncomingCall = useCallback(async () => {
    const pendingCall = incomingCallRef.current;
    if (!pendingCall?.callerId) {
      toast.error("The incoming call is not ready yet.");
      return;
    }

    if (!pendingCall.offer) {
      pendingAcceptRef.current = true;
      toast.info("Preparing the call…");
      return;
    }

    pendingAcceptRef.current = false;

    try {
      const readySocket = await waitForSocketReady();
      const callType = pendingCall.callType ?? "VOICE";
      const media = await requestCallMedia(callType);
      try {
        setActiveCall({
          callId: pendingCall.callId,
          chatId: pendingCall.chatId ?? null,
          callType,
          peerUserId: pendingCall.callerId,
          peerUsername: pendingCall.callerUsername ?? "NotsipBook user",
          startedAt: new Date().toISOString(),
          connectedAt: null,
          phase: "connecting",
          localAudioEnabled: media.localAudioEnabled,
          localVideoEnabled: media.localVideoEnabled,
        });
        const peerConnection = createPeerConnection(pendingCall.callId, pendingCall.callerId);
        attachTracksToPeerConnection(peerConnection, media.stream);
        setLocalStream(media.stream);
        setRemoteStream(null);
        await requestWakeLock();

        await peerConnection.setRemoteDescription(new RTCSessionDescription(pendingCall.offer));
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        await flushPendingIceCandidates(pendingCall.callId, peerConnection);

        readySocket.emit("call_answer", {
          targetUserId: pendingCall.callerId,
          callId: pendingCall.callId,
          answer,
        });

        await apiFetch(`/calls/${pendingCall.callId}`, {
          method: "PATCH",
          body: {
            metadata: {
              acceptedAt: new Date().toISOString(),
            },
          },
        }).catch(() => undefined);

        stopAttentionSignals();
        await clearPendingNativeIncomingCall(pendingCall.callId);
        setIncomingCall(null);
      } catch (error) {
        stopTracks(media.stream);
        destroyPeerConnection();
        setActiveCall(null);
        throw error;
      }
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to answer the call."));
    }
  }, [attachTracksToPeerConnection, createPeerConnection, destroyPeerConnection, flushPendingIceCandidates, requestCallMedia, requestWakeLock, stopAttentionSignals, waitForSocketReady]);

  const declineIncomingCall = useCallback(async () => {
    const pendingCall = incomingCallRef.current;
    if (!pendingCall) {
      return;
    }

    try {
      if (pendingCall.callerId) {
        socketRef.current?.emit("call_hangup", {
          targetUserId: pendingCall.callerId,
          callId: pendingCall.callId,
          reason: "rejected",
        });
      }

      await patchCallStatus(pendingCall.callId, "REJECTED", {
        declinedAt: new Date().toISOString(),
      });
      await clearPendingNativeIncomingCall(pendingCall.callId);
    } catch {
      // keep the UI responsive even if persistence fails
    } finally {
      pendingAcceptRef.current = false;
      stopAttentionSignals();
      await clearPendingNativeIncomingCall(pendingCall.callId);
      setIncomingCall(null);
    }
  }, [patchCallStatus, stopAttentionSignals]);

  const endActiveCall = useCallback(async () => {
    const currentCall = activeCallRef.current;
    if (!currentCall) {
      return;
    }

    const endedAt = new Date().toISOString();
    const wasConnected = currentCall.phase === "connected" || Boolean(currentCall.connectedAt);
    const status = wasConnected ? "COMPLETED" : "CANCELLED";

    try {
      socketRef.current?.emit("call_hangup", {
        targetUserId: currentCall.peerUserId,
        callId: currentCall.callId,
        reason: wasConnected ? "ended" : "cancelled",
      });

      await patchCallStatus(currentCall.callId, status, {
        endedBy: "local",
        connectedAt: currentCall.connectedAt,
        endedAt,
      });
      await clearPendingNativeIncomingCall(currentCall.callId);
    } catch {
      // local teardown still happens
    } finally {
      resetCallSurface();
    }
  }, [patchCallStatus, resetCallSurface]);

  const toggleLocalAudio = useCallback(() => {
    const stream = localStream;
    if (!stream) {
      return;
    }

    const enabled = stream.getAudioTracks().some((track) => track.enabled);
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !enabled;
    });
    traceRealtimeLifecycle("call:local_audio_toggle", {
      callId: activeCallRef.current?.callId ?? null,
      enabled: !enabled,
      tracks: describeTracks(stream),
    });
    setActiveCall((current) => (current ? { ...current, localAudioEnabled: !enabled } : current));
  }, [localStream]);

  const toggleLocalVideo = useCallback(() => {
    const stream = localStream;
    if (!stream) {
      return;
    }

    const enabled = stream.getVideoTracks().some((track) => track.enabled);
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !enabled;
    });
    traceRealtimeLifecycle("call:local_video_toggle", {
      callId: activeCallRef.current?.callId ?? null,
      enabled: !enabled,
      tracks: describeTracks(stream),
    });
    setActiveCall((current) => (current ? { ...current, localVideoEnabled: !enabled } : current));
  }, [localStream]);

  const handleNotification = useCallback((payload: {
    id?: string;
    type?: string;
    isRead?: boolean;
    createdAt?: string;
    data?: Record<string, string | null>;
    actor?: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
    } | null;
  }) => {
    let duplicateNotification = false;
    if (payload.id) {
      const now = Date.now();
      recentNotificationIdsRef.current.forEach((seenAt, notificationId) => {
        if (now - seenAt > 5 * 60_000) {
          recentNotificationIdsRef.current.delete(notificationId);
        }
      });
      duplicateNotification = recentNotificationIdsRef.current.has(payload.id);
      recentNotificationIdsRef.current.set(payload.id, now);
      traceRealtimeLifecycle(duplicateNotification ? "notification:duplicate" : "notification:receive", {
        notificationId: payload.id,
        type: payload.type ?? null,
      });
    }

    if (payload.id && payload.type && payload.createdAt) {
      syncRealtimeNotificationIntoCaches({
        id: payload.id,
        type: payload.type,
        isRead: Boolean(payload.isRead),
        createdAt: payload.createdAt,
        data: payload.data ?? {},
        actor: payload.actor ?? null,
      });
    }

    if (duplicateNotification || !payload.type || !TOAST_NOTIFICATION_TYPES.has(payload.type)) {
      return;
    }

    const systemTitle = typeof payload.data?.title === "string" ? payload.data.title : null;
    const systemMessage = typeof payload.data?.message === "string" ? payload.data.message : null;
    const label =
      payload.type === "SYSTEM" && systemTitle
        ? systemMessage ?? systemTitle
        : payload.type
            ?.toLowerCase()
            .split("_")
            .map((part) => part[0]?.toUpperCase() + part.slice(1))
            .join(" ") ?? "Update";
    toast(label);
  }, []);

  const handleCallUpdate = useCallback(
    (payload: { callId: string; status: string }) => {
      if (incomingCallRef.current?.callId === payload.callId && payload.status !== "ONGOING") {
        stopAttentionSignals();
        setIncomingCall(null);
        void clearPendingNativeIncomingCall(payload.callId);
      }

      if (activeCallRef.current?.callId !== payload.callId) {
        if (payload.status === "REJECTED") {
          toast("Call declined.");
        }
        return;
      }

      if (payload.status === "REJECTED") {
        toast("Call declined.");
        void clearPendingNativeIncomingCall(payload.callId);
        resetCallSurface();
        return;
      }

      if (payload.status === "MISSED") {
        toast("Missed call.");
        void clearPendingNativeIncomingCall(payload.callId);
        resetCallSurface();
        return;
      }

      if (["COMPLETED", "CANCELLED"].includes(payload.status)) {
        toast("Call finished.");
        void clearPendingNativeIncomingCall(payload.callId);
        resetCallSurface();
      }
    },
    [resetCallSurface, stopAttentionSignals],
  );

  const hydratePendingNativeCall = useCallback(async () => {
    const pendingNativeCall = await readPendingNativeIncomingCall();
    if (!pendingNativeCall?.callId) {
      return;
    }

    if (pendingNativeCall.autoAnswerRequested) {
      pendingAcceptRef.current = true;
    }

    mergeIncomingCall({
      callId: pendingNativeCall.callId,
      callerId: pendingNativeCall.callerId,
      callerUsername: pendingNativeCall.callerUsername,
      chatId: pendingNativeCall.chatId ?? null,
      callType: pendingNativeCall.callType,
      ringtoneUrl: pendingNativeCall.ringtoneUrl,
      wakeScreen: pendingNativeCall.wakeScreen,
      offer: pendingNativeCall.offer ?? null,
    });
  }, [mergeIncomingCall]);

  useEffect(() => {
    const audioStream = cloneStreamByKind(remoteStream, "audio");
    traceRealtimeLifecycle("call:remote_audio_attach", {
      callId: activeCall?.callId ?? null,
      trackCount: audioStream?.getAudioTracks().length ?? 0,
    });
    syncMediaElementStream(remoteAudioRef.current, audioStream);
  }, [activeCall?.callId, remoteStream]);

  useEffect(() => {
    if (!pendingAcceptRef.current || !incomingCall?.offer) {
      return;
    }

    pendingAcceptRef.current = false;
    void acceptIncomingCall();
  }, [acceptIncomingCall, incomingCall?.callId, incomingCall?.offer]);

  useEffect(() => {
    const videoStream = cloneStreamByKind(remoteStream, "video");
    traceRealtimeLifecycle("call:remote_video_attach", {
      callId: activeCall?.callId ?? null,
      trackCount: videoStream?.getVideoTracks().length ?? 0,
    });
    syncMediaElementStream(remoteVideoRef.current, videoStream);
  }, [activeCall?.callId, remoteStream]);

  useEffect(() => {
    syncMediaElementStream(localVideoRef.current, localStream);
  }, [activeCall?.callId, localStream]);

  useEffect(() => {
    if (!authenticated || !isEmbeddedTokenAuthEnabled() || !user?.id || !user.username) {
      void syncNativeBackgroundCallRuntime(null);
      return;
    }

    const accessToken = getStoredAccessToken();
    if (!accessToken) {
      return;
    }

    let cancelled = false;

    void resolveRuntimeConfig()
      .then((runtime) => {
        if (cancelled) {
          return;
        }

        return syncNativeBackgroundCallRuntime({
          backendOrigin: runtime.origin,
          accessToken,
          userId: user.id,
          username: user.username,
        });
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [authenticated, user?.id, user?.username]);

  useEffect(() => {
    if (!authenticated) {
      return;
    }

    void hydratePendingNativeCall();

    if (typeof window === "undefined") {
      return;
    }

    const handleFocus = () => {
      void hydratePendingNativeCall();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void hydratePendingNativeCall();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [authenticated, hydratePendingNativeCall]);

  useEffect(() => {
    let cancelled = false;

    if (!authenticated) {
      setSocketBaseUrl(getSocketUrl());
      return () => {
        cancelled = true;
      };
    }

    void resolveSocketUrl()
      .then((nextSocketUrl) => {
        if (!cancelled) {
          setSocketBaseUrl(nextSocketUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSocketBaseUrl(getSocketUrl());
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authenticated]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleOnline = () => {
      void reconnectRealtime({ forceRedetect: true });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !socketRef.current?.connected) {
        void reconnectRealtime();
      }
    };

    const handleFocus = () => {
      if (!socketRef.current?.connected) {
        void reconnectRealtime();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [reconnectRealtime]);

  useEffect(() => {
    if (!authenticated || !sessionResolved) {
      stopAttentionSignals();
      resetCallSurface();
      setIncomingCall(null);
      setSocket(null);
      setConnected(false);
      return;
    }

    if (!socketBaseUrl) {
      return;
    }

    const nextSocket = io(socketBaseUrl, {
      path: "/socket.io",
      withCredentials: !isEmbeddedTokenAuthEnabled(),
      autoConnect: true,
      transports: PREFERRED_SOCKET_TRANSPORTS,
      upgrade: PREFERRED_SOCKET_TRANSPORTS.includes("websocket"),
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
      timeout: 8000,
      auth: isEmbeddedTokenAuthEnabled()
        ? {
            token: getStoredAccessToken(),
          }
        : undefined,
    });

    socketOriginRef.current = socketBaseUrl.replace(/\/$/, "");
    setConnected(false);
    setSocket(nextSocket);

    nextSocket.on("connect", () => {
      socketRecoveryInFlightRef.current = false;
      lastSocketRecoveryAtRef.current = 0;
      missedPresenceAckCountRef.current = 0;
      traceRealtimeLifecycle("socket:connect", {
        socketId: nextSocket.id ?? null,
        transport: nextSocket.io.engine.transport.name,
      });
      setConnected(true);
      void hydratePendingNativeCall();
    });

    nextSocket.on("disconnect", (reason) => {
      traceRealtimeLifecycle("socket:disconnect", {
        socketId: nextSocket.id ?? null,
        reason,
      });
      setConnected(false);
    });

    nextSocket.on("connect_error", (err) => {
      setConnected(false);
      traceRealtimeLifecycle("socket:connect_error", {
        socketId: nextSocket.id ?? null,
        message: err instanceof Error ? err.message : String(err),
      });
      const errorMessage =
        err instanceof Error
          ? err.message.toLowerCase()
          : String((err as { message?: string } | null | undefined)?.message ?? err).toLowerCase();
      const unauthorizedSocket = errorMessage.includes("unauthorized");

      if (!unauthorizedSocket) {
        const now = Date.now();
        if (socketRecoveryInFlightRef.current || now - lastSocketRecoveryAtRef.current < 1500) {
          return;
        }

        lastSocketRecoveryAtRef.current = now;
        socketRecoveryInFlightRef.current = true;
        invalidateRuntimeConfig();
        void resolveSocketUrl()
          .then((nextSocketUrl) => {
            if (isEmbeddedTokenAuthEnabled()) {
              nextSocket.auth = {
                token: getStoredAccessToken(),
              };
            }

            if (nextSocketUrl !== socketBaseUrl) {
              setSocketBaseUrl(nextSocketUrl);
              return;
            }

            if (!nextSocket.connected) {
              nextSocket.connect();
            }
          })
          .catch(() => {
            if (isEmbeddedTokenAuthEnabled()) {
              nextSocket.auth = {
                token: getStoredAccessToken(),
              };
            }

            if (!nextSocket.connected) {
              nextSocket.connect();
            }
          })
          .finally(() => {
            socketRecoveryInFlightRef.current = false;
          });
        return;
      }

      if (socketRefreshInFlightRef.current) {
        return;
      }

      socketRefreshInFlightRef.current = true;
      void refreshApiSession()
        .then((refreshed) => {
          if (isEmbeddedTokenAuthEnabled()) {
            nextSocket.auth = {
              token: getStoredAccessToken(),
            };
          }
          if (refreshed && !nextSocket.connected) {
            nextSocket.connect();
            return;
          }

          if (unauthorizedSocket) {
            applySession({
              user: null,
              stats: null,
              runtimeConfig: runtimeConfigRef.current,
            });
            nextSocket.disconnect();
            return;
          }

          if (!nextSocket.connected) {
            invalidateRuntimeConfig();
            void resolveSocketUrl()
              .then((nextSocketUrl) => {
                if (nextSocketUrl !== socketBaseUrl) {
                  setSocketBaseUrl(nextSocketUrl);
                  return;
                }

                nextSocket.connect();
              })
              .catch(() => {
                nextSocket.connect();
              });
          }
        })
        .finally(() => {
          socketRefreshInFlightRef.current = false;
        });
    });

    const handleReconnectAttempt = (attempt: number) => {
      traceRealtimeLifecycle("socket:reconnect_attempt", {
        attempt,
        socketId: nextSocket.id ?? null,
      });
    };
    const handleReconnect = (attempt: number) => {
      traceRealtimeLifecycle("socket:reconnect", {
        attempt,
        socketId: nextSocket.id ?? null,
      });
    };
    const handleReconnectFailed = () => {
      traceRealtimeLifecycle("socket:reconnect_failed", {
        socketId: nextSocket.id ?? null,
      });
    };

    nextSocket.io.on("reconnect_attempt", handleReconnectAttempt);
    nextSocket.io.on("reconnect", handleReconnect);
    nextSocket.io.on("reconnect_failed", handleReconnectFailed);

    const handleCallingSystem = (payload: IncomingCallPayload) => {
      syncRealtimeCallCaches();
      mergeIncomingCall(payload);
      toast.info(
        payload.callType === "VIDEO"
          ? `Incoming video call from ${payload.callerUsername ?? "someone"}`
          : `Incoming voice call from ${payload.callerUsername ?? "someone"}`,
      );
    };

    nextSocket.on("call_offer", (payload: IncomingCallPayload & { offer: RTCSessionDescriptionInit }) => {
      mergeIncomingCall(payload);
    });

    nextSocket.on("call_answer", async (payload: { callId: string; answer: RTCSessionDescriptionInit }) => {
      if (!peerConnectionRef.current || activeCallRef.current?.callId !== payload.callId) {
        return;
      }

      traceRealtimeLifecycle("call:answer_receive", {
        callId: payload.callId,
      });
      await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(payload.answer));
      await flushPendingIceCandidates(payload.callId, peerConnectionRef.current);
      markCallConnecting(payload.callId);
    });

    nextSocket.on("call_ice_candidate", async (payload: { callId: string; candidate: RTCIceCandidateInit }) => {
      traceRealtimeLifecycle("call:ice_receive", {
        callId: payload.callId,
        hasPeerConnection: Boolean(peerConnectionRef.current),
      });
      if (!peerConnectionRef.current) {
        queueIceCandidate(payload.callId, payload.candidate);
        return;
      }

      const callMatches =
        activeCallRef.current?.callId === payload.callId || incomingCallRef.current?.callId === payload.callId;

      if (!callMatches) {
        queueIceCandidate(payload.callId, payload.candidate);
        return;
      }

      await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {
        queueIceCandidate(payload.callId, payload.candidate);
      });
    });

    nextSocket.on("call_hangup", (payload: { callId: string; reason?: string }) => {
      if (incomingCallRef.current?.callId === payload.callId) {
        stopAttentionSignals();
        setIncomingCall(null);
        void clearPendingNativeIncomingCall(payload.callId);
        toast(payload.reason === "missed" ? "Missed call." : "Caller ended the call.");
        return;
      }

      if (activeCallRef.current?.callId !== payload.callId) {
        return;
      }

      void clearPendingNativeIncomingCall(payload.callId);
      toast(payload.reason === "rejected" ? "Call declined." : "Call ended.");
      resetCallSurface();
    });

    const handleCallingSystemUpdate = (payload: { callId: string; status: string }) => {
      syncRealtimeCallCaches();
      handleCallUpdate(payload);
    };
    const handleMessageReceive = (payload: ChatMessage) => {
      const normalizedPayload = normalizeResponsePayload(payload);
      const { alreadyKnown } = syncRealtimeMessageIntoCaches(normalizedPayload);
      if (user?.id) {
        syncRealtimeChatListMessageIntoCaches(normalizedPayload, user.id, activeChatIdRef.current, "incoming", {
          alreadyKnown,
        });
      }
    };
    const handleMessageSend = (payload: ChatMessage) => {
      const normalizedPayload = normalizeResponsePayload(payload);
      const { alreadyKnown } = syncRealtimeMessageIntoCaches(normalizedPayload);
      if (user?.id) {
        syncRealtimeChatListMessageIntoCaches(normalizedPayload, user.id, activeChatIdRef.current, "outgoing", {
          alreadyKnown,
        });
      }
    };
    const handleMessageReaction = (payload: ChatMessage) => {
      const normalizedPayload = normalizeResponsePayload(payload);
      const { alreadyKnown } = syncRealtimeMessageIntoCaches(normalizedPayload);
      if (user?.id) {
        syncRealtimeChatListMessageIntoCaches(normalizedPayload, user.id, activeChatIdRef.current, "reaction", {
          alreadyKnown,
        });
      }
    };
    const handleMessageUpdate = (payload: ChatMessage) => {
      const normalizedPayload = normalizeResponsePayload(payload);
      const { alreadyKnown } = syncRealtimeMessageIntoCaches(normalizedPayload);
      if (user?.id) {
        syncRealtimeChatListMessageIntoCaches(normalizedPayload, user.id, activeChatIdRef.current, "reaction", {
          alreadyKnown,
        });
      }
    };
    const handleMessagePlayed = (payload: ChatMessage) => {
      const normalizedPayload = normalizeResponsePayload(payload);
      const { alreadyKnown } = syncRealtimeMessageIntoCaches(normalizedPayload);
      if (user?.id) {
        syncRealtimeChatListMessageIntoCaches(normalizedPayload, user.id, activeChatIdRef.current, "reaction", {
          alreadyKnown,
        });
      }
    };
    const handleMessageDelivered = (payload: { chatId: string; messageId: string; userIds?: string[] }) => {
      if (!user?.id) {
        return;
      }

      syncRealtimeDeliveredIntoCaches(payload.chatId, payload, user.id);
      syncRealtimeChatListDeliveredIntoCaches(payload.chatId, payload, user.id);
    };
    const handleMessageRead = (payload: { chatId: string; messageId: string; userId: string; readAt: string }) => {
      if (!user?.id) {
        return;
      }

      syncRealtimeChatListReadIntoCaches(payload.chatId, payload, user.id);
      syncRealtimeReadIntoCaches(
        payload.chatId,
        payload,
        user.id,
        (userId) => ({
          id: userId,
          username: userId === user.id ? user.username : "NotsipBook user",
          profilePictureUrl: userId === user.id ? user.profilePictureUrl : null,
        }),
      );
    };
    const handleNotificationReceive = (payload: unknown) => {
      handleNotification(normalizeResponsePayload(payload) as Parameters<typeof handleNotification>[0]);
    };
    const handleFriendsUpdated = (payload: unknown) => {
      syncRealtimeFriendGraphInvalidated(normalizeResponsePayload(payload) as Parameters<typeof syncRealtimeFriendGraphInvalidated>[0]);
    };
    const handleUserOnline = ({ userId }: { userId: string }) => {
      syncRealtimePresenceIntoCaches({ userId, online: true });
    };
    const handleUserOffline = ({ userId, lastActive }: { userId: string; lastActive?: string | null }) => {
      syncRealtimePresenceIntoCaches({ userId, online: false, lastActive });
    };
    const handlePresenceState = (payload: { users?: Array<{ userId: string; online: boolean; lastActive?: string | null }> }) => {
      payload.users?.forEach(syncRealtimePresenceIntoCaches);
    };
    const handleUpdatePublished = (payload: Record<string, any>) => {
      syncRealtimeUpdatePublishedIntoCaches(payload);
    };
    const handleUpdateDeleted = (payload: { updateId: string }) => {
      syncRealtimeUpdateDeletedIntoCaches(payload.updateId);
    };
    const handlePostDeleted = (payload: { postId: string }) => {
      syncRealtimePostDeletedIntoCaches(payload.postId);
    };
    const handleReelDeleted = (payload: { reelId: string }) => {
      syncRealtimeReelDeletedIntoCaches(payload.reelId);
    };
    const handleMediaProcessed = () => {
      syncRealtimeMediaProcessedIntoCaches();
    };
    const handleChatDeleted = (payload: { chatId: string }) => {
      syncRealtimeChatDeletedIntoCaches(payload.chatId);
    };
    const handleChatActivity = () => {
      syncRealtimeChatActivityCaches();
    };

    nextSocket.on("calling_system", handleCallingSystem);
    nextSocket.on("calling_system_update", handleCallingSystemUpdate);
    nextSocket.on("message_receive", handleMessageReceive);
    nextSocket.on("message_send", handleMessageSend);
    nextSocket.on("message_reaction", handleMessageReaction);
    nextSocket.on("message_update", handleMessageUpdate);
    nextSocket.on("message_played", handleMessagePlayed);
    nextSocket.on("message_delivered", handleMessageDelivered);
    nextSocket.on("message_read", handleMessageRead);
    nextSocket.on("notification_receive", handleNotificationReceive);
    nextSocket.on("friends_updated", handleFriendsUpdated);
    nextSocket.on("user_online", handleUserOnline);
    nextSocket.on("user_offline", handleUserOffline);
    nextSocket.on("presence_state", handlePresenceState);
    nextSocket.on("update_published", handleUpdatePublished);
    nextSocket.on("update_deleted", handleUpdateDeleted);
    nextSocket.on("post_deleted", handlePostDeleted);
    nextSocket.on("reel_deleted", handleReelDeleted);
    nextSocket.on("media_processed", handleMediaProcessed);
    nextSocket.on("chat_deleted", handleChatDeleted);
    nextSocket.on("chat_activity", handleChatActivity);

    return () => {
      nextSocket.off("calling_system", handleCallingSystem);
      nextSocket.off("calling_system_update", handleCallingSystemUpdate);
      nextSocket.off("message_receive", handleMessageReceive);
      nextSocket.off("message_send", handleMessageSend);
      nextSocket.off("message_reaction", handleMessageReaction);
      nextSocket.off("message_update", handleMessageUpdate);
      nextSocket.off("message_played", handleMessagePlayed);
      nextSocket.off("message_delivered", handleMessageDelivered);
      nextSocket.off("message_read", handleMessageRead);
      nextSocket.off("notification_receive", handleNotificationReceive);
      nextSocket.off("friends_updated", handleFriendsUpdated);
      nextSocket.off("user_online", handleUserOnline);
      nextSocket.off("user_offline", handleUserOffline);
      nextSocket.off("presence_state", handlePresenceState);
      nextSocket.off("update_published", handleUpdatePublished);
      nextSocket.off("update_deleted", handleUpdateDeleted);
      nextSocket.off("post_deleted", handlePostDeleted);
      nextSocket.off("reel_deleted", handleReelDeleted);
      nextSocket.off("media_processed", handleMediaProcessed);
      nextSocket.off("chat_deleted", handleChatDeleted);
      nextSocket.off("chat_activity", handleChatActivity);
      nextSocket.io.off("reconnect_attempt", handleReconnectAttempt);
      nextSocket.io.off("reconnect", handleReconnect);
      nextSocket.io.off("reconnect_failed", handleReconnectFailed);
      nextSocket.disconnect();
      stopAttentionSignals();
      resetCallSurface();
      setIncomingCall(null);
      setSocket((current) => (current === nextSocket ? null : current));
      if (socketOriginRef.current === socketBaseUrl.replace(/\/$/, "")) {
        socketOriginRef.current = null;
      }
      setConnected(false);
    };
  }, [
    authenticated,
    applySession,
    flushPendingIceCandidates,
    handleCallUpdate,
    hydratePendingNativeCall,
    handleNotification,
    markCallConnecting,
    mergeIncomingCall,
    queueIceCandidate,
    resetCallSurface,
    sessionResolved,
    socketBaseUrl,
    stopAttentionSignals,
    user?.id,
    user?.profilePictureUrl,
    user?.username,
  ]);

  useEffect(() => {
    if (!socket || !connected) {
      return;
    }

    const beat = () => {
      const sentAt = new Date().toISOString();
      socket.timeout(8_000).emit(
        "presence_ping",
        {
          at: sentAt,
        },
        (error: Error | null, ack?: { ok?: boolean; online?: boolean }) => {
          if (!error && ack?.ok) {
            missedPresenceAckCountRef.current = 0;
            traceRealtimeLifecycle("presence:ack", {
              socketId: socket.id ?? null,
              sentAt,
            });
            return;
          }

          missedPresenceAckCountRef.current += 1;
          traceRealtimeLifecycle("presence:ack_missed", {
            socketId: socket.id ?? null,
            missed: missedPresenceAckCountRef.current,
            sentAt,
            error: error instanceof Error ? error.message : error ? String(error) : null,
          });

          if (missedPresenceAckCountRef.current >= 2 && typeof document !== "undefined" && !document.hidden) {
            socket.disconnect();
            socket.connect();
          }
        },
      );
    };

    beat();
    const interval = window.setInterval(beat, PRESENCE_HEARTBEAT_MS);
    const handleResume = () => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }

      beat();
    };

    window.addEventListener("focus", handleResume);
    window.addEventListener("online", handleResume);
    document.addEventListener("visibilitychange", handleResume);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("online", handleResume);
      document.removeEventListener("visibilitychange", handleResume);
    };
  }, [connected, socket]);

  useEffect(() => {
    return () => {
      stopAttentionSignals();
      resetCallSurface();
    };
  }, [resetCallSurface, stopAttentionSignals]);

  const value = useMemo(
    () => ({
      socket,
      connected,
      startCall,
      activeCall,
      endActiveCall,
      toggleLocalAudio,
      toggleLocalVideo,
    }),
    [activeCall, connected, endActiveCall, socket, startCall, toggleLocalAudio, toggleLocalVideo],
  );

  return (
    <RealtimeContext.Provider value={value}>
      {children}
      <audio ref={bindRemoteAudioRef} autoPlay playsInline className="hidden" />

      <Dialog
        open={Boolean(incomingCall)}
        onOpenChange={(open) => {
          if (!open) {
            void declineIncomingCall();
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="h-[100dvh] w-screen max-w-none rounded-none border-0 bg-background/96 p-0 sm:max-w-none"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Incoming call</DialogTitle>
            <DialogDescription>Answer or decline the incoming NotsipBook call.</DialogDescription>
          </DialogHeader>
          {incomingCall && (
            <div className="flex h-full flex-col items-center justify-between px-6 py-10 text-center">
              <div className="pt-8">
                <div className="text-sm uppercase tracking-[0.32em] text-muted-foreground">Incoming call</div>
                <div className="mt-4 text-3xl font-semibold">
                  {incomingCall.callerUsername ? `@${incomingCall.callerUsername}` : "NotsipBook user"}
                </div>
                <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm text-primary">
                  {incomingCall.callType === "VIDEO" ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                  {incomingCall.callType === "VIDEO" ? "Video call" : "Voice call"}
                </div>
                <div className="mt-6 text-sm text-muted-foreground">
                  NotsipBook is requesting the permissions needed to ring, notify, and keep the screen awake for the call.
                </div>
              </div>

              <div className="grid w-full max-w-sm grid-cols-2 gap-3 pb-6">
                <Button variant="destructive" className="h-14 gap-2 rounded-full" onClick={() => void declineIncomingCall()}>
                  <PhoneOff className="h-5 w-5" />
                  Decline
                </Button>
                <Button className="h-14 gap-2 rounded-full" onClick={() => void acceptIncomingCall()}>
                  {incomingCall.callType === "VIDEO" ? <Video className="h-5 w-5" /> : <Phone className="h-5 w-5" />}
                  Answer
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(activeCall)}
        onOpenChange={(open) => {
          if (!open) {
            void endActiveCall();
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="h-[100dvh] w-screen max-w-none rounded-none border-0 bg-black p-0 text-white sm:max-w-none"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Active call</DialogTitle>
            <DialogDescription>Manage your current NotsipBook call.</DialogDescription>
          </DialogHeader>

          {activeCall && (
            <div className="relative flex h-full flex-col overflow-hidden">
              {activeCall.callType === "VIDEO" ? (
                <div className="absolute inset-0 bg-black">
                  {remoteStream ? (
                    <video ref={bindRemoteVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-white/70">
                      Waiting for {activeCall.peerUsername}&apos;s video…
                    </div>
                  )}
                </div>
              ) : (
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.28),transparent_28%),linear-gradient(180deg,rgba(3,7,18,1),rgba(15,23,42,0.94))]" />
              )}

              <div className="relative z-10 flex h-full flex-col justify-between px-6 py-8">
                <div className="text-center">
                  <div className="text-sm uppercase tracking-[0.32em] text-white/60">
                    {activeCall.callType === "VIDEO" ? "Video call" : "Voice call"}
                  </div>
                  <div className="mt-4 text-3xl font-semibold">@{activeCall.peerUsername}</div>
                  <div className="mt-3 text-sm text-white/70">{describeCallPhase(activeCall, callClock)}</div>
                </div>

                {activeCall.callType === "VOICE" && (
                  <div className="flex flex-1 items-center justify-center">
                    <div className="flex h-36 w-36 items-center justify-center rounded-full border border-white/10 bg-white/10 text-5xl font-semibold">
                      {activeCall.peerUsername.slice(0, 2).toUpperCase()}
                    </div>
                  </div>
                )}

                {activeCall.callType === "VIDEO" && (
                  <div className="pointer-events-none absolute right-4 top-4 z-20 overflow-hidden rounded-3xl border border-white/10 bg-black/60 shadow-xl">
                    <div className="flex h-40 w-28 items-center justify-center bg-black/80">
                      {localStream ? (
                        <video ref={bindLocalVideoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
                      ) : (
                        <span className="px-3 text-center text-xs text-white/60">Camera preview</span>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
                  <Button
                    variant="secondary"
                    className="h-14 rounded-full bg-white/10 text-white hover:bg-white/20"
                    onClick={toggleLocalAudio}
                  >
                    {activeCall.localAudioEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                  </Button>
                  {activeCall.callType === "VIDEO" ? (
                    <Button
                      variant="secondary"
                      className="h-14 rounded-full bg-white/10 text-white hover:bg-white/20"
                      onClick={toggleLocalVideo}
                    >
                      {activeCall.localVideoEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
                    </Button>
                  ) : (
                    <div />
                  )}
                  <Button variant="destructive" className="h-14 rounded-full" onClick={() => void endActiveCall()}>
                    <PhoneOff className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const value = useContext(RealtimeContext);
  if (!value) {
    throw new Error("useRealtime must be used within RealtimeProvider.");
  }

  return value;
}

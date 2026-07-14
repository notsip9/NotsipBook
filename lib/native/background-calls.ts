"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";

export type NativePendingIncomingCall = {
  callId: string;
  callerId?: string;
  callerUsername?: string;
  chatId?: string | null;
  callType?: "VOICE" | "VIDEO";
  ringtoneUrl?: string;
  wakeScreen?: boolean;
  offer?: RTCSessionDescriptionInit | null;
  autoAnswerRequested?: boolean;
  receivedAt?: number;
};

type BackgroundCallsPlugin = {
  configure(options: {
    backendOrigin: string;
    accessToken: string;
    userId: string;
    username: string;
  }): Promise<{ configured: boolean }>;
  stop(): Promise<void>;
  getPendingCall(): Promise<{ payloadJson?: string }>;
  clearPendingCall(options?: { callId?: string }): Promise<void>;
  getStatus(): Promise<{
    hasSession: boolean;
    hasPendingCall: boolean;
    appVisible: boolean;
  }>;
};

const BackgroundCalls = registerPlugin<BackgroundCallsPlugin>("BackgroundCalls");

function canUseNativeBackgroundCalls() {
  return Capacitor.isNativePlatform();
}

export async function syncNativeBackgroundCallRuntime(
  input:
    | {
        backendOrigin: string;
        accessToken: string;
        userId: string;
        username: string;
      }
    | null,
) {
  if (!canUseNativeBackgroundCalls()) {
    return;
  }

  if (!input) {
    await BackgroundCalls.stop().catch(() => undefined);
    return;
  }

  await BackgroundCalls.configure(input).catch(() => undefined);
}

export async function readPendingNativeIncomingCall() {
  if (!canUseNativeBackgroundCalls()) {
    return null;
  }

  const payload = await BackgroundCalls.getPendingCall().catch(() => null);
  if (!payload?.payloadJson) {
    return null;
  }

  try {
    return JSON.parse(payload.payloadJson) as NativePendingIncomingCall;
  } catch {
    return null;
  }
}

export async function clearPendingNativeIncomingCall(callId?: string) {
  if (!canUseNativeBackgroundCalls()) {
    return;
  }

  await BackgroundCalls.clearPendingCall(callId ? { callId } : {}).catch(() => undefined);
}

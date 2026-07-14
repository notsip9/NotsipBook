"use client";

type RealtimeTraceEntry = {
  at: string;
  event: string;
  data?: Record<string, unknown>;
};

const MAX_TRACE_ENTRIES = 250;

function shouldTraceRealtime() {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem("nb:realtime-debug") === "1";
  } catch {
    return false;
  }
}

export function traceRealtimeLifecycle(event: string, data: Record<string, unknown> = {}) {
  if (typeof window === "undefined") {
    return;
  }

  const target = window as Window & {
    __NB_REALTIME_LOGS__?: RealtimeTraceEntry[];
  };
  const entry = {
    at: new Date().toISOString(),
    event,
    data,
  } satisfies RealtimeTraceEntry;

  target.__NB_REALTIME_LOGS__ = [...(target.__NB_REALTIME_LOGS__ ?? []), entry].slice(-MAX_TRACE_ENTRIES);

  if (shouldTraceRealtime()) {
    console.debug("[notsip:realtime]", event, data);
  }
}

import { randomUUID } from "node:crypto";
import { io, type Socket } from "socket.io-client";

const baseUrl = process.env.QA_BASE_URL ?? "https://notsip";
process.env.NODE_TLS_REJECT_UNAUTHORIZED = process.env.NODE_TLS_REJECT_UNAUTHORIZED ?? "0";

type AuthContext = {
  cookie?: string;
  accessToken?: string;
};

type RuntimeConfig = {
  webrtcIceServers: Array<{ urls: string | string[] }>;
  mediaAccess: {
    token: string;
    expiresAt: string | null;
  } | null;
};

type SessionResponse = {
  authenticated: boolean;
  user: { id: string; email: string } | null;
  runtime: RuntimeConfig;
};

type LoginResponse = {
  user: { id: string; email: string; username: string };
  accessToken: string;
  refreshToken?: string;
  runtime: RuntimeConfig;
};

type ChatListResponse = {
  items: Array<{
    id: string;
    type: "PRIVATE" | "GROUP" | "COMMUNITY";
    members: Array<{
      userId: string;
    }>;
  }>;
};

type FriendListItem = {
  id: string;
};

type TimingRow = {
  label: string;
  durationMs: number;
};

function resolveQaUrl(input: string) {
  return new URL(input, baseUrl).toString();
}

function requireSetCookieHeader(response: Response) {
  const cookieHeader = response.headers.get("set-cookie");
  if (!cookieHeader) {
    throw new Error("Expected auth cookies to be set, but no Set-Cookie header was returned.");
  }

  return cookieHeader
    .split(/,(?=\s*nb_[^=]+=)/)
    .map((entry) => entry.split(";", 1)[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

async function requestJson<T>(path: string, init: RequestInit = {}, auth: AuthContext = {}) {
  const startedAt = Date.now();
  const headers = new Headers(init.headers);

  if (auth.cookie) {
    headers.set("Cookie", auth.cookie);
  }

  if (auth.accessToken) {
    headers.set("Authorization", `Bearer ${auth.accessToken}`);
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}: ${payload?.message ?? "Unknown error"}`);
  }

  return {
    response,
    payload: payload as T,
    durationMs: Date.now() - startedAt,
  };
}

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForSocketEvent<T>(
  socket: Socket,
  eventName: string,
  predicate: (payload: T) => boolean = () => true,
  timeoutMs = 10_000,
) {
  return await new Promise<T>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      socket.off(eventName, handleEvent);
      reject(new Error(`Timed out waiting for socket event "${eventName}".`));
    }, timeoutMs);

    const handleEvent = (payload: T) => {
      if (!predicate(payload)) {
        return;
      }

      clearTimeout(timeoutId);
      socket.off(eventName, handleEvent);
      resolve(payload);
    };

    socket.on(eventName, handleEvent);
  });
}

async function connectSocket(accessToken: string, mode: "foreground" | "background_calls" = "foreground") {
  return await new Promise<Socket>((resolve, reject) => {
    const socket = io(baseUrl, {
      path: "/socket.io",
      transports: ["polling", "websocket"],
      withCredentials: false,
      rejectUnauthorized: process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ? false : undefined,
      auth: {
        token: accessToken,
        mode,
      },
      timeout: 8_000,
    });

    const handleConnect = () => {
      socket.off("connect_error", handleError);
      resolve(socket);
    };

    const handleError = (error: Error) => {
      socket.off("connect", handleConnect);
      reject(error);
    };

    socket.once("connect", handleConnect);
    socket.once("connect_error", handleError);
  });
}

async function uploadSmokeMedia(accessToken: string) {
  const form = new FormData();
  const imageBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5gF80AAAAASUVORK5CYII=",
    "base64",
  );
  form.append("purpose", "UPDATE");
  form.append("file", new Blob([imageBytes], { type: "image/png" }), "smoke.png");

  const response = await fetch(`${baseUrl}/api/v1/media/upload`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`/media/upload failed with ${response.status}: ${payload?.message ?? "Unknown error"}`);
  }

  return payload as { media: { publicUrl: string } };
}

function logTimingRows(rows: TimingRow[]) {
  rows.forEach((row) => {
    console.log(`${row.label}: ${row.durationMs}ms`);
  });
}

async function main() {
  const timings: TimingRow[] = [];
  console.log(`Running QA smoke checks against ${baseUrl}`);

  const anonymousSession = await requestJson<SessionResponse>("/api/v1/auth/session");
  timings.push({ label: "anonymous_session", durationMs: anonymousSession.durationMs });
  if (anonymousSession.payload.authenticated) {
    throw new Error("Expected anonymous session bootstrap to report authenticated=false.");
  }

  const demoCookieLogin = await requestJson<{ user: { email: string } }>(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        identifier: "demo@notsip.book",
        password: "NotsipBook123!",
      }),
    },
  );
  timings.push({ label: "demo_cookie_login", durationMs: demoCookieLogin.durationMs });
  const demoCookie = requireSetCookieHeader(demoCookieLogin.response);

  const session = await requestJson<SessionResponse>("/api/v1/auth/session", {}, { cookie: demoCookie });
  timings.push({ label: "demo_session", durationMs: session.durationMs });
  if (!session.payload.authenticated || session.payload.user?.email !== "demo@notsip.book") {
    throw new Error("Expected authenticated session for demo@notsip.book.");
  }
  if (!Array.isArray(session.payload.runtime.webrtcIceServers) || session.payload.runtime.webrtcIceServers.length === 0) {
    throw new Error("Expected runtime WebRTC ICE server config to be present.");
  }

  const demoTokenLogin = await requestJson<LoginResponse>(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        identifier: "demo@notsip.book",
        password: "NotsipBook123!",
        tokenTransport: "json",
      }),
    },
  );
  timings.push({ label: "demo_token_login", durationMs: demoTokenLogin.durationMs });

  const sarahTokenLogin = await requestJson<LoginResponse>(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        identifier: "sarah@notsip.book",
        password: "NotsipBook123!",
        tokenTransport: "json",
      }),
    },
  );
  timings.push({ label: "sarah_token_login", durationMs: sarahTokenLogin.durationMs });

  if (!demoTokenLogin.payload.runtime.mediaAccess?.token) {
    throw new Error("Expected media access token for authenticated runtime config.");
  }

  const feed = await requestJson<{ items: Array<{ id: string }> }>("/api/v1/posts/feed", {}, { cookie: demoCookie });
  timings.push({ label: "posts_feed", durationMs: feed.durationMs });
  if (feed.payload.items.length === 0) {
    throw new Error("Expected at least one seeded post in the QA feed.");
  }

  const chats = await requestJson<ChatListResponse>("/api/v1/chats?limit=20", {}, { cookie: demoCookie });
  timings.push({ label: "chats_list", durationMs: chats.durationMs });
  if (chats.payload.items.length === 0) {
    throw new Error("Expected at least one seeded chat in the QA dataset.");
  }

  const friends = await requestJson<{ items: FriendListItem[] }>("/api/v1/friends/list", {}, { cookie: demoCookie });
  timings.push({ label: "friends_list", durationMs: friends.durationMs });
  const firstFriend = friends.payload.items[0];
  if (!firstFriend) {
    throw new Error("Expected at least one friend in the QA dataset.");
  }

  const directChat = chats.payload.items.find(
    (chat) => chat.type === "PRIVATE" && chat.members.some((member) => member.userId === sarahTokenLogin.payload.user.id),
  );
  if (!directChat) {
    throw new Error("Expected a seeded direct chat between demo and sarah.");
  }

  const demoSocket = await connectSocket(demoTokenLogin.payload.accessToken);
  const sarahOnlinePromise = waitForSocketEvent<{ userId: string }>(
    demoSocket,
    "user_online",
    (payload) => payload.userId === sarahTokenLogin.payload.user.id,
    12_000,
  );
  const sarahSocket = await connectSocket(sarahTokenLogin.payload.accessToken);
  await sarahOnlinePromise;

  demoSocket.emit("join_chat", { chatId: directChat.id });
  sarahSocket.emit("join_chat", { chatId: directChat.id });
  await wait(400);

  const typingStartPromise = waitForSocketEvent<{ chatId: string; userId: string }>(
    sarahSocket,
    "typing_start",
    (payload) => payload.chatId === directChat.id && payload.userId === demoTokenLogin.payload.user.id,
  );
  demoSocket.emit("typing_start", { chatId: directChat.id });
  await typingStartPromise;

  const typingStopPromise = waitForSocketEvent<{ chatId: string; userId: string }>(
    sarahSocket,
    "typing_stop",
    (payload) => payload.chatId === directChat.id && payload.userId === demoTokenLogin.payload.user.id,
  );
  demoSocket.emit("typing_stop", { chatId: directChat.id });
  await typingStopPromise;

  const messageContent = `Smoke message ${randomUUID()}`;
  const messageSentPromise = waitForSocketEvent<{ id: string; content: string | null }>(
    demoSocket,
    "message_send",
    (payload) => payload.content === messageContent,
  );
  const messageReceivePromise = waitForSocketEvent<{ id: string; content: string | null }>(
    sarahSocket,
    "message_receive",
    (payload) => payload.content === messageContent,
  );
  const deliveredPromise = waitForSocketEvent<{ chatId: string; messageId: string; userIds?: string[] }>(
    demoSocket,
    "message_delivered",
    (payload) => payload.chatId === directChat.id && payload.userIds?.includes(sarahTokenLogin.payload.user.id) === true,
  );

  const createMessage = await requestJson<{ message: { id: string; content: string | null } }>(
    "/api/v1/messages",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        chatId: directChat.id,
        type: "TEXT",
        content: messageContent,
      }),
    },
    { accessToken: demoTokenLogin.payload.accessToken },
  );
  timings.push({ label: "message_create", durationMs: createMessage.durationMs });

  const sentPayload = await messageSentPromise;
  const receivedPayload = await messageReceivePromise;
  await deliveredPromise;
  if (sentPayload.id !== createMessage.payload.message.id || receivedPayload.id !== createMessage.payload.message.id) {
    throw new Error("Expected message socket payloads to match the created message.");
  }

  const readPromise = waitForSocketEvent<{ messageId: string; userId: string }>(
    demoSocket,
    "message_read",
    (payload) => payload.messageId === createMessage.payload.message.id && payload.userId === sarahTokenLogin.payload.user.id,
  );
  await requestJson(
    "/api/v1/messages/read-all",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        chatId: directChat.id,
      }),
    },
    { accessToken: sarahTokenLogin.payload.accessToken },
  );
  await readPromise;

  const callId = randomUUID();
  const offerPromise = waitForSocketEvent<{ callId: string; callerId?: string }>(
    sarahSocket,
    "call_offer",
    (payload) => payload.callId === callId && payload.callerId === demoTokenLogin.payload.user.id,
  );
  demoSocket.emit("call_offer", {
    targetUserId: sarahTokenLogin.payload.user.id,
    callId,
    chatId: directChat.id,
    callType: "VOICE",
    offer: {
      type: "offer",
      sdp: "v=0",
    },
  });
  await offerPromise;

  const answerPromise = waitForSocketEvent<{ callId: string; responderId?: string }>(
    demoSocket,
    "call_answer",
    (payload) => payload.callId === callId && payload.responderId === sarahTokenLogin.payload.user.id,
  );
  sarahSocket.emit("call_answer", {
    targetUserId: demoTokenLogin.payload.user.id,
    callId,
    answer: {
      type: "answer",
      sdp: "v=0",
    },
  });
  await answerPromise;

  const icePromise = waitForSocketEvent<{ callId: string; senderId?: string }>(
    sarahSocket,
    "call_ice_candidate",
    (payload) => payload.callId === callId && payload.senderId === demoTokenLogin.payload.user.id,
  );
  demoSocket.emit("call_ice_candidate", {
    targetUserId: sarahTokenLogin.payload.user.id,
    callId,
    candidate: {
      candidate: "candidate:1 1 udp 2122260223 127.0.0.1 3478 typ host",
      sdpMid: "0",
      sdpMLineIndex: 0,
    },
  });
  await icePromise;

  const hangupPromise = waitForSocketEvent<{ callId: string; senderId?: string }>(
    sarahSocket,
    "call_hangup",
    (payload) => payload.callId === callId && payload.senderId === demoTokenLogin.payload.user.id,
  );
  demoSocket.emit("call_hangup", {
    targetUserId: sarahTokenLogin.payload.user.id,
    callId,
    reason: "smoke-complete",
  });
  await hangupPromise;

  const uploadedMedia = await uploadSmokeMedia(demoTokenLogin.payload.accessToken);
  const mediaUrl = resolveQaUrl(uploadedMedia.media.publicUrl);
  const anonymousMediaResponse = await fetch(mediaUrl);
  if (![401, 403].includes(anonymousMediaResponse.status)) {
    throw new Error(`Expected protected media to reject anonymous access, got ${anonymousMediaResponse.status}.`);
  }

  const mediaDelimiter = mediaUrl.includes("?") ? "&" : "?";
  const protectedMediaResponse = await fetch(
    `${mediaUrl}${mediaDelimiter}nb_media_token=${encodeURIComponent(demoTokenLogin.payload.runtime.mediaAccess.token)}`,
  );
  if (!protectedMediaResponse.ok) {
    throw new Error(`Expected protected media to load with media token, got ${protectedMediaResponse.status}.`);
  }

  const statusCaption = `Smoke status ${randomUUID()}`;
  const updatePublishedPromise = waitForSocketEvent<{ caption: string | null; user: { id: string } }>(
    sarahSocket,
    "update_published",
    (payload) => payload.caption === statusCaption && payload.user.id === demoTokenLogin.payload.user.id,
  );
  await requestJson(
    "/api/v1/updates",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mediaUrl,
        caption: statusCaption,
        visibility: "FRIENDS_ONLY",
      }),
    },
    { accessToken: demoTokenLogin.payload.accessToken },
  );
  await updatePublishedPromise;

  const offlinePromise = waitForSocketEvent<{ userId: string }>(
    demoSocket,
    "user_offline",
    (payload) => payload.userId === sarahTokenLogin.payload.user.id,
    15_000,
  );
  sarahSocket.disconnect();
  await offlinePromise;
  demoSocket.disconnect();

  logTimingRows(timings);
  console.log("QA smoke checks passed.");
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

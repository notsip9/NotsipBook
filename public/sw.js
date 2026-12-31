const APP_SHELL_CACHE = "notsipbook-shell-v3";
const STATIC_CACHE = "notsipbook-static-v3";
const ACTIVE_CACHES = new Set([APP_SHELL_CACHE, STATIC_CACHE]);
const OFFLINE_DB_NAME = "notsipbook-offline";
const OFFLINE_DB_VERSION = 3;
const OUTBOX_STORE = "outbox";
const APP_SHELL_URL = "/";
const CORE_ASSETS = [
  APP_SHELL_URL,
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-maskable.svg",
  "/icon-light-32x32.png",
  "/icon-dark-32x32.png",
  "/apple-icon.png",
];

function isProtectedRuntimeRequest(url) {
  return (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/storage/") ||
    url.pathname.startsWith("/socket.io/")
  );
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    CORE_ASSETS.includes(url.pathname)
  );
}

async function cacheCoreAssets() {
  const cache = await caches.open(APP_SHELL_CACHE);
  await Promise.allSettled(
    CORE_ASSETS.map(async (asset) => {
      const response = await fetch(asset, { cache: "reload" });
      if (response.ok) {
        await cache.put(asset, response);
      }
    }),
  );
}

function openOfflineDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    request.addEventListener("upgradeneeded", () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(OUTBOX_STORE)) {
        const outbox = database.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
        outbox.createIndex("userId", "userId", { unique: false });
        outbox.createIndex("createdAt", "createdAt", { unique: false });
      }

      for (const storeName of [
        "apiResources",
        "chatSnapshots",
        "chatOutboxes",
        "chatActions",
        "localQueues",
        "mediaCache",
      ]) {
        if (!database.objectStoreNames.contains(storeName)) {
          const store = database.createObjectStore(storeName, { keyPath: "key" });
          store.createIndex("scope", "scope", { unique: false });
          store.createIndex("savedAt", "savedAt", { unique: false });
        }
      }
    });
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener(
      "error",
      () => reject(request.error || new Error("Offline database unavailable.")),
      { once: true },
    );
  });
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener(
      "error",
      () => reject(request.error || new Error("Offline database request failed.")),
      { once: true },
    );
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", resolve, { once: true });
    transaction.addEventListener(
      "abort",
      () => reject(transaction.error || new Error("Offline database transaction aborted.")),
      { once: true },
    );
    transaction.addEventListener(
      "error",
      () => reject(transaction.error || new Error("Offline database transaction failed.")),
      { once: true },
    );
  });
}

async function getAuthenticatedUserId() {
  let response = await fetch("/api/v1/auth/session", {
    method: "GET",
    cache: "no-store",
    credentials: "include",
  });
  if (response.status === 401) {
    await fetch("/api/v1/auth/refresh", {
      method: "POST",
      cache: "no-store",
      credentials: "include",
    }).catch(() => null);
    response = await fetch("/api/v1/auth/session", {
      method: "GET",
      cache: "no-store",
      credentials: "include",
    });
  }
  if (!response.ok) {
    return null;
  }

  const payload = await response.json().catch(() => null);
  return payload?.authenticated && typeof payload.user?.id === "string"
    ? payload.user.id
    : null;
}

async function readUserOutbox(database, userId) {
  const transaction = database.transaction(OUTBOX_STORE, "readonly");
  const records = await requestResult(
    transaction.objectStore(OUTBOX_STORE).index("userId").getAll(userId),
  );
  await transactionDone(transaction);
  return records.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

async function deleteOutboxRecord(database, id) {
  const transaction = database.transaction(OUTBOX_STORE, "readwrite");
  transaction.objectStore(OUTBOX_STORE).delete(id);
  await transactionDone(transaction);
}

async function sendQueuedRecord(record) {
  if (record.kind === "CHAT_TEXT") {
    return fetch("/api/v1/messages", {
      method: "POST",
      cache: "no-store",
      credentials: "include",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        chatId: record.payload.chatId,
        clientRequestId: record.payload.tempId,
        type: "TEXT",
        content: record.payload.content,
        replyToId: record.payload.replyToId || undefined,
        expiresAt: record.payload.expiresAt || undefined,
      }),
    });
  }

  if (record.kind === "CHAT_REACTION" && typeof record.payload.active === "boolean") {
    return fetch(`/api/v1/messages/${encodeURIComponent(record.payload.messageId)}/react`, {
      method: "POST",
      cache: "no-store",
      credentials: "include",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        emoji: record.payload.emoji,
        active: record.payload.active,
      }),
    });
  }

  return null;
}

async function flushHeadlessOutbox() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return;
  }

  const database = await openOfflineDatabase();
  try {
    const records = await readUserOutbox(database, userId);
    for (const record of records) {
      const response = await sendQueuedRecord(record);
      if (!response) {
        continue;
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status >= 500) {
          return;
        }
        continue;
      }
      await deleteOutboxRecord(database, record.id);
    }
  } finally {
    database.close();
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      cacheCoreAssets(),
      self.skipWaiting(),
    ]),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      ),
      self.clients.claim(),
    ]),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isProtectedRuntimeRequest(url)) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(APP_SHELL_CACHE);
            await cache.put(request, response.clone());
            await cache.put(APP_SHELL_URL, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached ?? caches.match(APP_SHELL_URL);
        }),
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) {
          return cached;
        }

        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(STATIC_CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      }),
    );
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag !== "notsipbook-offline-outbox") {
    return;
  }

  event.waitUntil(
    flushHeadlessOutbox()
      .catch(() => undefined)
      .then(() =>
        self.clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        }),
      )
      .then((clients) => {
        clients.forEach((client) => {
          client.postMessage({
            type: "NB_FLUSH_OFFLINE_OUTBOX",
          });
        });
      }),
  );
});

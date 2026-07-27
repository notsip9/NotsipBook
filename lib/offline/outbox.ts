"use client";

const OFFLINE_DB_NAME = "notsipbook-offline";
const OFFLINE_DB_VERSION = 1;
const OUTBOX_STORE = "outbox";
const OUTBOX_SYNC_TAG = "notsipbook-offline-outbox";
const OUTBOX_CHANGED_EVENT = "nb:offline-outbox-changed";
export const OFFLINE_CHAT_MESSAGE_SENT_EVENT = "nb:offline-chat-message-sent";
export const OFFLINE_CHAT_REACTION_SENT_EVENT = "nb:offline-chat-reaction-sent";

export type OfflineStoredFile = {
  blob: Blob;
  name: string;
  type: string;
  lastModified: number;
};

export type OfflineUploadedMedia = {
  fileIndex: number;
  id: string;
  url: string;
  type: "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT";
};

type OfflineOutboxBase<K extends string, P> = {
  id: string;
  kind: K;
  userId: string;
  payload: P;
  files: OfflineStoredFile[];
  uploadedMedia: OfflineUploadedMedia[];
  createdAt: string;
  attempts: number;
  lastError: string | null;
};

export type OfflineChatAttachmentRecord = OfflineOutboxBase<
  "CHAT_ATTACHMENT",
  {
    tempId: string;
    chatId: string;
    messageType: "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT";
    caption: string | null;
    replyToId: string | null;
    expiresAt: string | null;
    metadata: Record<string, unknown>;
  }
>;

export type OfflineChatTextRecord = OfflineOutboxBase<
  "CHAT_TEXT",
  {
    tempId: string;
    chatId: string;
    content: string;
    replyToId: string | null;
    expiresAt: string | null;
  }
>;

export type OfflinePostRecord = OfflineOutboxBase<
  "POST",
  {
    caption: string;
    visibility: "PUBLIC" | "FRIENDS_ONLY" | "PRIVATE";
    adjustments: {
      brightness: number;
      contrast: number;
      saturation: number;
      sepia: number;
      rotation: number;
      aspect: "original" | "square" | "portrait" | "landscape";
    };
  }
>;

export type OfflineStatusRecord = OfflineOutboxBase<
  "STATUS",
  {
    caption: string | null;
    visibility: "PUBLIC" | "FRIENDS_ONLY" | "PRIVATE";
    adjustments: OfflinePostRecord["payload"]["adjustments"];
  }
>;

export type OfflineChatReactionRecord = OfflineOutboxBase<
  "CHAT_REACTION",
  {
    messageId: string;
    emoji: string;
  }
>;

export type OfflineOutboxRecord =
  | OfflineChatAttachmentRecord
  | OfflineChatTextRecord
  | OfflinePostRecord
  | OfflineStatusRecord
  | OfflineChatReactionRecord;

let databasePromise: Promise<IDBDatabase> | null = null;

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener("error", () => reject(request.error ?? new Error("Offline storage request failed.")), {
      once: true,
    });
  });
}

function transactionToPromise(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve(), { once: true });
    transaction.addEventListener("abort", () => reject(transaction.error ?? new Error("Offline storage transaction was aborted.")), {
      once: true,
    });
    transaction.addEventListener("error", () => reject(transaction.error ?? new Error("Offline storage transaction failed.")), {
      once: true,
    });
  });
}

function openOfflineDatabase() {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(new Error("Offline storage is unavailable in this browser."));
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
      request.addEventListener("upgradeneeded", () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(OUTBOX_STORE)) {
          const store = database.createObjectStore(OUTBOX_STORE, { keyPath: "id" });
          store.createIndex("userId", "userId", { unique: false });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      });
      request.addEventListener("success", () => {
        const database = request.result;
        database.addEventListener("versionchange", () => {
          database.close();
          databasePromise = null;
        });
        resolve(database);
      }, { once: true });
      request.addEventListener("error", () => {
        databasePromise = null;
        reject(request.error ?? new Error("Offline storage could not be opened."));
      }, { once: true });
    });
  }

  return databasePromise;
}

function emitOutboxChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OUTBOX_CHANGED_EVENT));
  }
}

async function requestBackgroundSync() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }

  const registration = await navigator.serviceWorker.ready.catch(() => null);
  const syncManager = (
    registration as (ServiceWorkerRegistration & {
      sync?: {
        register: (tag: string) => Promise<void>;
      };
    }) | null
  )?.sync;
  await syncManager?.register(OUTBOX_SYNC_TAG).catch(() => undefined);
}

export function createOfflineOutboxId(prefix: string) {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${id}`;
}

export function storeOfflineFile(file: File): OfflineStoredFile {
  return {
    blob: file,
    name: file.name,
    type: file.type,
    lastModified: file.lastModified,
  };
}

export function restoreOfflineFile(file: OfflineStoredFile) {
  return new File([file.blob], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  });
}

export async function saveOfflineOutboxRecord(record: OfflineOutboxRecord) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readwrite");
  transaction.objectStore(OUTBOX_STORE).put(record);
  await transactionToPromise(transaction);
  emitOutboxChanged();
  await requestBackgroundSync();
}

export async function readOfflineOutboxRecords(userId: string) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readonly");
  const records = await requestToPromise(
    transaction.objectStore(OUTBOX_STORE).index("userId").getAll(userId),
  ) as OfflineOutboxRecord[];
  await transactionToPromise(transaction);
  return records.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

export async function removeOfflineOutboxRecord(id: string) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(OUTBOX_STORE, "readwrite");
  transaction.objectStore(OUTBOX_STORE).delete(id);
  await transactionToPromise(transaction);
  emitOutboxChanged();
}

export async function clearOfflineOutboxForUser(userId: string) {
  const records = await readOfflineOutboxRecords(userId);
  await Promise.all(records.map((record) => removeOfflineOutboxRecord(record.id)));
}

export function subscribeToOfflineOutbox(listener: () => void) {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  window.addEventListener(OUTBOX_CHANGED_EVENT, listener);
  return () => window.removeEventListener(OUTBOX_CHANGED_EVENT, listener);
}

export const OFFLINE_OUTBOX_SYNC_TAG = OUTBOX_SYNC_TAG;

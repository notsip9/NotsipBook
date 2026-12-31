"use client";

export const OFFLINE_DB_NAME = "notsipbook-offline";
export const OFFLINE_DB_VERSION = 3;
export const OFFLINE_STORES = {
  outbox: "outbox",
  apiResources: "apiResources",
  chatSnapshots: "chatSnapshots",
  chatOutboxes: "chatOutboxes",
  chatActions: "chatActions",
  localQueues: "localQueues",
  mediaCache: "mediaCache",
} as const;

export type OfflineStoreName = (typeof OFFLINE_STORES)[keyof typeof OFFLINE_STORES];

let databasePromise: Promise<IDBDatabase> | null = null;

export function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result), { once: true });
    request.addEventListener(
      "error",
      () => reject(request.error ?? new Error("Offline storage request failed.")),
      { once: true },
    );
  });
}

export function transactionToPromise(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve(), { once: true });
    transaction.addEventListener(
      "abort",
      () => reject(transaction.error ?? new Error("Offline storage transaction was aborted.")),
      { once: true },
    );
    transaction.addEventListener(
      "error",
      () => reject(transaction.error ?? new Error("Offline storage transaction failed.")),
      { once: true },
    );
  });
}

function ensureScopedStore(database: IDBDatabase, name: OfflineStoreName) {
  if (database.objectStoreNames.contains(name)) {
    return;
  }

  const store = database.createObjectStore(name, { keyPath: "key" });
  store.createIndex("scope", "scope", { unique: false });
  store.createIndex("savedAt", "savedAt", { unique: false });
}

export function openOfflineDatabase() {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(new Error("Offline storage is unavailable in this browser."));
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
      request.addEventListener("upgradeneeded", () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(OFFLINE_STORES.outbox)) {
          const store = database.createObjectStore(OFFLINE_STORES.outbox, { keyPath: "id" });
          store.createIndex("userId", "userId", { unique: false });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }

        ensureScopedStore(database, OFFLINE_STORES.apiResources);
        ensureScopedStore(database, OFFLINE_STORES.chatSnapshots);
        ensureScopedStore(database, OFFLINE_STORES.chatOutboxes);
        ensureScopedStore(database, OFFLINE_STORES.chatActions);
        ensureScopedStore(database, OFFLINE_STORES.localQueues);
        ensureScopedStore(database, OFFLINE_STORES.mediaCache);
      });
      request.addEventListener(
        "success",
        () => {
          const database = request.result;
          database.addEventListener("versionchange", () => {
            database.close();
            databasePromise = null;
          });
          resolve(database);
        },
        { once: true },
      );
      request.addEventListener(
        "error",
        () => {
          databasePromise = null;
          reject(request.error ?? new Error("Offline storage could not be opened."));
        },
        { once: true },
      );
    });
  }

  return databasePromise;
}

export async function offlineStoreGet<T>(storeName: OfflineStoreName, key: string) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readonly");
  const value = await requestToPromise(transaction.objectStore(storeName).get(key));
  await transactionToPromise(transaction);
  return (value as T | undefined) ?? null;
}

export async function offlineStoreGetAll<T>(storeName: OfflineStoreName) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readonly");
  const values = await requestToPromise(transaction.objectStore(storeName).getAll());
  await transactionToPromise(transaction);
  return values as T[];
}

export async function offlineStoreGetAllByIndex<T>(
  storeName: OfflineStoreName,
  indexName: string,
  value: IDBValidKey,
) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readonly");
  const values = await requestToPromise(
    transaction.objectStore(storeName).index(indexName).getAll(value),
  );
  await transactionToPromise(transaction);
  return values as T[];
}

export async function offlineStorePut(storeName: OfflineStoreName, value: unknown) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readwrite");
  transaction.objectStore(storeName).put(value);
  await transactionToPromise(transaction);
}

export async function offlineStoreDelete(storeName: OfflineStoreName, key: IDBValidKey) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readwrite");
  transaction.objectStore(storeName).delete(key);
  await transactionToPromise(transaction);
}

export async function offlineStoreDeleteByIndex(
  storeName: OfflineStoreName,
  indexName: string,
  value: IDBValidKey,
) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readwrite");
  const index = transaction.objectStore(storeName).index(indexName);
  const keys = await requestToPromise(index.getAllKeys(value));
  const store = transaction.objectStore(storeName);
  keys.forEach((key) => store.delete(key));
  await transactionToPromise(transaction);
}

export async function offlineStoreClear(storeName: OfflineStoreName) {
  const database = await openOfflineDatabase();
  const transaction = database.transaction(storeName, "readwrite");
  transaction.objectStore(storeName).clear();
  await transactionToPromise(transaction);
}

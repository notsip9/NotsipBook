"use client";

import {
  OFFLINE_STORES,
  offlineStoreClear,
  offlineStoreDelete,
  offlineStoreGetAllByIndex,
  offlineStorePut,
} from "./database";
import { OFFLINE_OUTBOX_SYNC_TAG } from "./outbox";

const LEGACY_QUEUE_KEYS = {
  friendActions: "nb:friend-actions:v1",
  feedLikes: "nb:feed-like-actions:v1",
} as const;

type LocalQueueName = keyof typeof LEGACY_QUEUE_KEYS;

type PersistedLocalQueue = {
  key: string;
  scope: string;
  name: LocalQueueName;
  savedAt: number;
  value: unknown[];
};

const queueMemory = new Map<LocalQueueName, unknown[]>();
const hydrationPromises = new Map<string, Promise<void>>();
let queueScope = "anonymous";

function getQueueKey(scope: string, name: LocalQueueName) {
  return `${encodeURIComponent(scope)}:${name}`;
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
  await syncManager?.register(OFFLINE_OUTBOX_SYNC_TAG).catch(() => undefined);
}

function migrateLegacyQueues(scope: string) {
  if (typeof window === "undefined") {
    return [] as PersistedLocalQueue[];
  }

  const records: PersistedLocalQueue[] = [];
  for (const [name, legacyKey] of Object.entries(LEGACY_QUEUE_KEYS) as Array<
    [LocalQueueName, string]
  >) {
    try {
      const raw = window.localStorage.getItem(legacyKey);
      if (raw) {
        const value = JSON.parse(raw) as unknown;
        if (Array.isArray(value)) {
          records.push({
            key: getQueueKey(scope, name),
            scope,
            name,
            savedAt: Date.now(),
            value,
          });
        }
      }
    } catch {
      // Invalid legacy queues are discarded.
    }
    window.localStorage.removeItem(legacyKey);
  }
  return records;
}

function hydrateScope(scope: string) {
  const existing = hydrationPromises.get(scope);
  if (existing) {
    return existing;
  }

  const hydration = (async () => {
    const migrated = migrateLegacyQueues(scope);
    await Promise.all(
      migrated.map((record) =>
        offlineStorePut(OFFLINE_STORES.localQueues, record).catch(() => undefined),
      ),
    );
    const records = await offlineStoreGetAllByIndex<PersistedLocalQueue>(
      OFFLINE_STORES.localQueues,
      "scope",
      scope,
    ).catch(() => migrated);
    if (queueScope !== scope) {
      return;
    }
    records.forEach((record) => queueMemory.set(record.name, record.value));
  })().finally(() => {
    hydrationPromises.delete(scope);
  });

  hydrationPromises.set(scope, hydration);
  return hydration;
}

export function setOfflineLocalQueueScope(scope: string | null) {
  const nextScope = scope ?? "anonymous";
  if (nextScope !== queueScope) {
    queueScope = nextScope;
    queueMemory.clear();
  }
  void hydrateScope(nextScope);
}

export function hydrateOfflineLocalQueues() {
  return hydrateScope(queueScope);
}

export function readOfflineLocalQueue<T>(name: LocalQueueName) {
  return (queueMemory.get(name) as T[] | undefined) ?? [];
}

export function writeOfflineLocalQueue<T>(name: LocalQueueName, value: T[]) {
  queueMemory.set(name, value);
  const key = getQueueKey(queueScope, name);
  if (value.length === 0) {
    void offlineStoreDelete(OFFLINE_STORES.localQueues, key).catch(() => undefined);
    return;
  }

  void offlineStorePut(OFFLINE_STORES.localQueues, {
    key,
    scope: queueScope,
    name,
    savedAt: Date.now(),
    value,
  } satisfies PersistedLocalQueue).catch(() => undefined);
  void requestBackgroundSync();
}

export function clearOfflineLocalQueues() {
  queueMemory.clear();
  void offlineStoreClear(OFFLINE_STORES.localQueues).catch(() => undefined);
  if (typeof window !== "undefined") {
    Object.values(LEGACY_QUEUE_KEYS).forEach((key) => window.localStorage.removeItem(key));
  }
}

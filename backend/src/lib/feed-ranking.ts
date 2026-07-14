type FeedItemWithId = {
  id: string;
};

type RankedFeedEntry<T> = {
  item: T;
  authorId: string;
  score: number;
  isNetworkAuthor: boolean;
};

function hashSeed(value: string) {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }

  return Math.abs(hash);
}

export function getStableJitter(seed: string, max: number) {
  if (max <= 0) {
    return 0;
  }

  return hashSeed(seed) % (max + 1);
}

export function getRecencyScore(createdAt: Date, windows: Array<{ maxAgeHours: number; score: number }>, fallback = 0) {
  const ageHours = Math.max(0, (Date.now() - createdAt.getTime()) / (1000 * 60 * 60));

  for (const window of windows) {
    if (ageHours <= window.maxAgeHours) {
      return window.score;
    }
  }

  return fallback;
}

export function collectUniqueFeedItems<T extends FeedItemWithId>(...groups: T[][]) {
  const items = new Map<string, T>();

  for (const group of groups) {
    for (const item of group) {
      if (!items.has(item.id)) {
        items.set(item.id, item);
      }
    }
  }

  return Array.from(items.values());
}

function canUseAuthor<T extends { authorId: string }>(ordered: T[], authorId: string) {
  const lastAuthor = ordered[ordered.length - 1]?.authorId ?? null;
  const secondLastAuthor = ordered[ordered.length - 2]?.authorId ?? null;

  return !(lastAuthor && secondLastAuthor && lastAuthor === authorId && secondLastAuthor === authorId);
}

function takeNextCompatible<T extends { authorId: string }>(queue: T[], ordered: T[]) {
  if (queue.length === 0) {
    return null;
  }

  const compatibleIndex = queue.findIndex((item) => canUseAuthor(ordered, item.authorId));
  const nextIndex = compatibleIndex >= 0 ? compatibleIndex : 0;

  return queue.splice(nextIndex, 1)[0] ?? null;
}

export function rankAndMixFeed<T>(
  entries: RankedFeedEntry<T>[],
  options?: {
    networkBurst?: number;
  },
) {
  const networkBurst = options?.networkBurst ?? 4;
  const orderedByScore = [...entries].sort((left, right) => right.score - left.score);
  const networkQueue = orderedByScore.filter((entry) => entry.isNetworkAuthor);
  const exploreQueue = orderedByScore.filter((entry) => !entry.isNetworkAuthor);
  const mixed: RankedFeedEntry<T>[] = [];

  while (networkQueue.length > 0 || exploreQueue.length > 0) {
    let insertedNetwork = 0;

    while (insertedNetwork < networkBurst && networkQueue.length > 0) {
      const nextNetwork = takeNextCompatible(networkQueue, mixed);
      if (!nextNetwork) {
        break;
      }

      mixed.push(nextNetwork);
      insertedNetwork += 1;
    }

    if (exploreQueue.length > 0) {
      const nextExplore = takeNextCompatible(exploreQueue, mixed);
      if (nextExplore) {
        mixed.push(nextExplore);
      }
    }

    if (networkQueue.length === 0 && exploreQueue.length > 0) {
      const nextExplore = takeNextCompatible(exploreQueue, mixed);
      if (nextExplore) {
        mixed.push(nextExplore);
      }
    }

    if (exploreQueue.length === 0 && networkQueue.length > 0 && insertedNetwork === 0) {
      const nextNetwork = takeNextCompatible(networkQueue, mixed);
      if (nextNetwork) {
        mixed.push(nextNetwork);
      }
    }
  }

  return mixed.map((entry) => entry.item);
}

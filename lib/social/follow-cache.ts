import { mutateApiResourceCache } from "@/hooks/use-api-resource"

type FeedItemWithAuthor = {
  user: {
    id: string
  }
  viewerContext?: {
    isFollowingAuthor?: boolean
    isOwnAuthor?: boolean
  }
}

type FeedCollection<T> = {
  items: T[]
  meta?: unknown
}

const POST_FEED_CACHE_PATHS = ["/posts/feed", "/posts/feed?limit=12", "/posts/feed?limit=100"] as const;

function updateFeedCollectionFollowState<T extends FeedItemWithAuthor>(
  current: FeedCollection<T> | null,
  userId: string,
  isFollowing: boolean,
) {
  if (!current) {
    return current
  }

  return {
    ...current,
    items: current.items.map((item) =>
      item.user.id !== userId || !item.viewerContext || item.viewerContext.isOwnAuthor
        ? item
        : {
            ...item,
            viewerContext: {
              ...item.viewerContext,
              isFollowingAuthor: isFollowing,
            },
          },
    ),
  }
}

export function syncFollowStateAcrossFeedCaches(userId: string, isFollowing: boolean) {
  for (const path of POST_FEED_CACHE_PATHS) {
    mutateApiResourceCache<FeedCollection<FeedItemWithAuthor>>(path, (current) =>
      updateFeedCollectionFollowState(current, userId, isFollowing),
    )
  }
  mutateApiResourceCache<FeedCollection<FeedItemWithAuthor>>("/reels/feed", (current) =>
    updateFeedCollectionFollowState(current, userId, isFollowing),
  )
}

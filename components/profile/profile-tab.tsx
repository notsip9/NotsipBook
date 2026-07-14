"use client"

import { useDeferredValue, useState } from "react"
import { Search } from "lucide-react"
import { useActivity } from "@/components/providers/activity-provider"
import { useAppShell } from "@/components/providers/app-shell-provider"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Discover } from "./discover"
import { FollowersList } from "./followers-list"
import { FollowingList } from "./following-list"
import { FriendRequests } from "./friend-requests"
import { FriendsList } from "./friends-list"
import { ProfileManagementPanel } from "./profile-management-panel"
import { VerificationPanel } from "./verification-panel"

export function ProfileTab() {
  const { counts } = useActivity()
  const {
    profileSubTab,
    setProfileSubTab,
    friendsSubTab,
    setFriendsSubTab,
    followersSubTab,
    setFollowersSubTab,
  } = useAppShell()
  const searchScope =
    profileSubTab === "friends" ? `friends:${friendsSubTab}` : `followers:${followersSubTab}`
  const [searchState, setSearchState] = useState({
    scope: "friends:list",
    value: "",
  })
  const searchQuery = searchState.scope === searchScope ? searchState.value : ""
  const deferredSearchQuery = useDeferredValue(searchQuery)

  const searchPlaceholder =
    profileSubTab === "friends"
      ? friendsSubTab === "requests"
        ? "Search requests..."
        : friendsSubTab === "discover"
          ? "Search people..."
          : "Search friends..."
      : followersSubTab === "following"
        ? "Search following..."
        : "Search followers..."

  return (
    <div className="flex flex-1 overflow-y-auto bg-background/70">
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 p-4 lg:p-6">
        <div className="grid min-h-0 gap-5 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
          <div className="space-y-5">
            <div className="xl:sticky xl:top-[4.5rem] xl:self-start">
              <ProfileManagementPanel />
            </div>
            <VerificationPanel />
          </div>

          <Card className="min-h-[680px] gap-0 overflow-hidden py-0 shadow-md">
            <div className="border-b bg-card px-4 pt-4 sm:px-6">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProfileSubTab("friends")}
                  className={cn(
                    "relative rounded-t-xl px-4 py-3 text-sm font-medium transition-colors",
                    profileSubTab === "friends"
                      ? "bg-background text-primary shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Friends
                  {profileSubTab === "friends" && <div className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-primary" />}
                </button>
                <button
                  type="button"
                  onClick={() => setProfileSubTab("followers-following")}
                  className={cn(
                    "relative rounded-t-xl px-4 py-3 text-sm font-medium transition-colors",
                    profileSubTab === "followers-following"
                      ? "bg-background text-primary shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Followers & Following
                  {profileSubTab === "followers-following" && (
                    <div className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-primary" />
                  )}
                </button>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2 border-t border-dashed pt-3">
                {profileSubTab === "friends" ? (
                  <>
                    {[
                      { id: "list" as const, label: "Friends" },
                      { id: "requests" as const, label: "Requests" },
                      { id: "discover" as const, label: "Discover" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFriendsSubTab(tab.id)}
                        className={cn(
                          "rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] transition-colors",
                          friendsSubTab === tab.id
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted/50 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {tab.label}
                        {tab.id === "requests" && counts.friendRequests > 0 && (
                          <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            {counts.friendRequests > 99 ? "99+" : counts.friendRequests}
                          </span>
                        )}
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    {[
                      { id: "followers" as const, label: "Followers" },
                      { id: "following" as const, label: "Following" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFollowersSubTab(tab.id)}
                        className={cn(
                          "rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-[0.16em] transition-colors",
                          followersSubTab === tab.id
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted/50 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                    <div className="hidden md:block" />
                  </>
                )}
              </div>
            </div>

            <div className="border-b bg-background px-4 py-4 sm:px-6">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder={searchPlaceholder}
                  value={searchQuery}
                  onChange={(event) =>
                    setSearchState({
                      scope: searchScope,
                      value: event.target.value,
                    })
                  }
                  className="pl-9"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1">
              {profileSubTab === "friends" && friendsSubTab === "list" && (
                <FriendsList searchQuery={deferredSearchQuery} hideSearch />
              )}
              {profileSubTab === "friends" && friendsSubTab === "requests" && (
                <FriendRequests searchQuery={deferredSearchQuery} />
              )}
              {profileSubTab === "friends" && friendsSubTab === "discover" && (
                <Discover searchQuery={deferredSearchQuery} hideSearch />
              )}
              {profileSubTab === "followers-following" && followersSubTab === "followers" && (
                <FollowersList searchQuery={deferredSearchQuery} hideSearch />
              )}
              {profileSubTab === "followers-following" && followersSubTab === "following" && (
                <FollowingList searchQuery={deferredSearchQuery} hideSearch />
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

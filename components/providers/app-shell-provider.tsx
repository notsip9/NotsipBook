"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CLIENT_STATE_RESET_EVENT } from "@/lib/client-state";

export type MainTab = "chats" | "feed" | "profile";
export type ChatSubTab = "chats" | "updates" | "communities" | "calls";
export type FeedSubTab = "posts" | "reels" | "add";
export type ProfileSubTab = "friends" | "followers-following";
export type FriendsSubTab = "list" | "requests" | "discover";
export type FollowersSubTab = "followers" | "following";

type OpenChatInput = {
  chatId: string;
  messageId?: string | null;
};

type AppShellContextValue = {
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  chatsSubTab: ChatSubTab;
  setChatsSubTab: (tab: ChatSubTab) => void;
  feedSubTab: FeedSubTab;
  setFeedSubTab: (tab: FeedSubTab) => void;
  profileSubTab: ProfileSubTab;
  setProfileSubTab: (tab: ProfileSubTab) => void;
  friendsSubTab: FriendsSubTab;
  setFriendsSubTab: (tab: FriendsSubTab) => void;
  followersSubTab: FollowersSubTab;
  setFollowersSubTab: (tab: FollowersSubTab) => void;
  activeChatId: string | null;
  activeChatMessageId: string | null;
  openChat: (input: OpenChatInput) => void;
  closeChat: () => void;
  focusedPostId: string | null;
  focusPost: (postId: string) => void;
  clearFocusedPost: () => void;
  focusedReelId: string | null;
  focusReel: (reelId: string) => void;
  clearFocusedReel: () => void;
  focusedCommunityId: string | null;
  focusCommunity: (communityId: string) => void;
  clearFocusedCommunity: () => void;
  previewUserId: string | null;
  openUserPreview: (userId: string) => void;
  closeUserPreview: () => void;
  notificationsOpen: boolean;
  setNotificationsOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  walletOpen: boolean;
  setWalletOpen: (open: boolean) => void;
};

const AppShellContext = createContext<AppShellContextValue | null>(null);
const APP_SHELL_STATE_KEY = "nb:app-shell:v1";

type PersistedAppShellState = {
  activeTab: MainTab;
  chatsSubTab: ChatSubTab;
  feedSubTab: FeedSubTab;
  profileSubTab: ProfileSubTab;
  friendsSubTab: FriendsSubTab;
  followersSubTab: FollowersSubTab;
  activeChatId: string | null;
  activeChatMessageId: string | null;
  focusedPostId: string | null;
  focusedReelId: string | null;
  focusedCommunityId: string | null;
};

type HistoryAppShellState = PersistedAppShellState & {
  previewUserId: string | null;
  notificationsOpen: boolean;
  settingsOpen: boolean;
  walletOpen: boolean;
};

type HistoryPayload = {
  nbAppShell: true;
  shell: HistoryAppShellState;
};

const DEFAULT_APP_SHELL_STATE: PersistedAppShellState = {
  activeTab: "chats",
  chatsSubTab: "chats",
  feedSubTab: "posts",
  profileSubTab: "friends",
  friendsSubTab: "list",
  followersSubTab: "followers",
  activeChatId: null,
  activeChatMessageId: null,
  focusedPostId: null,
  focusedReelId: null,
  focusedCommunityId: null,
};

function readPersistedAppShellState() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(APP_SHELL_STATE_KEY);
    return raw ? (JSON.parse(raw) as PersistedAppShellState) : null;
  } catch {
    return null;
  }
}

export function AppShellProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<MainTab>(DEFAULT_APP_SHELL_STATE.activeTab);
  const [chatsSubTab, setChatsSubTab] = useState<ChatSubTab>(DEFAULT_APP_SHELL_STATE.chatsSubTab);
  const [feedSubTab, setFeedSubTab] = useState<FeedSubTab>(DEFAULT_APP_SHELL_STATE.feedSubTab);
  const [profileSubTab, setProfileSubTab] = useState<ProfileSubTab>(DEFAULT_APP_SHELL_STATE.profileSubTab);
  const [friendsSubTab, setFriendsSubTab] = useState<FriendsSubTab>(DEFAULT_APP_SHELL_STATE.friendsSubTab);
  const [followersSubTab, setFollowersSubTab] = useState<FollowersSubTab>(DEFAULT_APP_SHELL_STATE.followersSubTab);
  const [activeChatId, setActiveChatId] = useState<string | null>(DEFAULT_APP_SHELL_STATE.activeChatId);
  const [activeChatMessageId, setActiveChatMessageId] = useState<string | null>(DEFAULT_APP_SHELL_STATE.activeChatMessageId);
  const [focusedPostId, setFocusedPostId] = useState<string | null>(DEFAULT_APP_SHELL_STATE.focusedPostId);
  const [focusedReelId, setFocusedReelId] = useState<string | null>(DEFAULT_APP_SHELL_STATE.focusedReelId);
  const [focusedCommunityId, setFocusedCommunityId] = useState<string | null>(DEFAULT_APP_SHELL_STATE.focusedCommunityId);
  const [previewUserId, setPreviewUserId] = useState<string | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [shellHydrated, setShellHydrated] = useState(false);
  const historyHydratingRef = useRef(false);
  const previousHistoryStateRef = useRef<HistoryAppShellState | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.queueMicrotask(() => {
      if (cancelled) {
        return;
      }

      const initialState = readPersistedAppShellState();
      if (initialState) {
        setActiveTab(initialState.activeTab);
        setChatsSubTab(initialState.chatsSubTab);
        setFeedSubTab(initialState.feedSubTab);
        setProfileSubTab(initialState.profileSubTab);
        setFriendsSubTab(initialState.friendsSubTab);
        setFollowersSubTab(initialState.followersSubTab);
        setActiveChatId(initialState.activeChatId);
        setActiveChatMessageId(initialState.activeChatMessageId);
        setFocusedPostId(initialState.focusedPostId);
        setFocusedReelId(initialState.focusedReelId);
        setFocusedCommunityId(initialState.focusedCommunityId);
      }
      setShellHydrated(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const resetShellState = () => {
      setActiveTab(DEFAULT_APP_SHELL_STATE.activeTab);
      setChatsSubTab(DEFAULT_APP_SHELL_STATE.chatsSubTab);
      setFeedSubTab(DEFAULT_APP_SHELL_STATE.feedSubTab);
      setProfileSubTab(DEFAULT_APP_SHELL_STATE.profileSubTab);
      setFriendsSubTab(DEFAULT_APP_SHELL_STATE.friendsSubTab);
      setFollowersSubTab(DEFAULT_APP_SHELL_STATE.followersSubTab);
      setActiveChatId(null);
      setActiveChatMessageId(null);
      setFocusedPostId(null);
      setFocusedReelId(null);
      setFocusedCommunityId(null);
      setPreviewUserId(null);
      setNotificationsOpen(false);
      setSettingsOpen(false);
      setWalletOpen(false);
    };

    window.addEventListener(CLIENT_STATE_RESET_EVENT, resetShellState);
    return () => {
      window.removeEventListener(CLIENT_STATE_RESET_EVENT, resetShellState);
    };
  }, []);

  useEffect(() => {
    if (!shellHydrated || typeof window === "undefined") {
      return;
    }

    const applyFeedHash = () => {
      const postMatch = window.location.hash.match(/^#post-([0-9a-f-]{36})$/i);
      if (postMatch?.[1]) {
        setActiveTab("feed");
        setFeedSubTab("posts");
        setFocusedPostId(postMatch[1]);
        return;
      }

      const reelMatch = window.location.hash.match(/^#reel-([0-9a-f-]{36})$/i);
      if (reelMatch?.[1]) {
        setActiveTab("feed");
        setFeedSubTab("reels");
        setFocusedReelId(reelMatch[1]);
      }
    };

    applyFeedHash();
    window.addEventListener("hashchange", applyFeedHash);
    return () => {
      window.removeEventListener("hashchange", applyFeedHash);
    };
  }, [shellHydrated]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.setItem(
        APP_SHELL_STATE_KEY,
        JSON.stringify({
          activeTab,
          chatsSubTab,
          feedSubTab,
          profileSubTab,
          friendsSubTab,
          followersSubTab,
          activeChatId,
          activeChatMessageId,
          focusedPostId,
          focusedReelId,
          focusedCommunityId,
        } satisfies PersistedAppShellState),
      );
    } catch {
      // Ignore persistence failures and keep the shell interactive.
    }
  }, [
    activeChatId,
    activeChatMessageId,
    activeTab,
    chatsSubTab,
    feedSubTab,
    focusedCommunityId,
    focusedPostId,
    focusedReelId,
    followersSubTab,
    friendsSubTab,
    profileSubTab,
    shellHydrated,
  ]);

  const historyState = useMemo<HistoryAppShellState>(
    () => ({
      activeTab,
      chatsSubTab,
      feedSubTab,
      profileSubTab,
      friendsSubTab,
      followersSubTab,
      activeChatId,
      activeChatMessageId,
      focusedPostId,
      focusedReelId,
      focusedCommunityId,
      previewUserId,
      notificationsOpen,
      settingsOpen,
      walletOpen,
    }),
    [
      activeChatId,
      activeChatMessageId,
      activeTab,
      chatsSubTab,
      feedSubTab,
      focusedCommunityId,
      focusedPostId,
      focusedReelId,
      followersSubTab,
      friendsSubTab,
      notificationsOpen,
      previewUserId,
      profileSubTab,
      settingsOpen,
      walletOpen,
    ],
  );
  const currentHistoryStateRef = useRef(historyState);
  useEffect(() => {
    currentHistoryStateRef.current = historyState;
  }, [historyState]);

  useEffect(() => {
    if (!shellHydrated || typeof window === "undefined") {
      return;
    }

    const applyHistoryState = (nextState: HistoryAppShellState) => {
      historyHydratingRef.current = true;
      setActiveTab(nextState.activeTab);
      setChatsSubTab(nextState.chatsSubTab);
      setFeedSubTab(nextState.feedSubTab);
      setProfileSubTab(nextState.profileSubTab);
      setFriendsSubTab(nextState.friendsSubTab);
      setFollowersSubTab(nextState.followersSubTab);
      setActiveChatId(nextState.activeChatId);
      setActiveChatMessageId(nextState.activeChatMessageId);
      setFocusedPostId(nextState.focusedPostId);
      setFocusedReelId(nextState.focusedReelId);
      setFocusedCommunityId(nextState.focusedCommunityId);
      setPreviewUserId(nextState.previewUserId);
      setNotificationsOpen(nextState.notificationsOpen);
      setSettingsOpen(nextState.settingsOpen);
      setWalletOpen(nextState.walletOpen);
    };

    const initialPayload: HistoryPayload = {
      nbAppShell: true,
      shell: currentHistoryStateRef.current,
    };
    window.history.replaceState(initialPayload, "");
    previousHistoryStateRef.current = currentHistoryStateRef.current;

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as HistoryPayload | null;
      if (!state?.nbAppShell || !state.shell) {
        return;
      }

      previousHistoryStateRef.current = state.shell;
      applyHistoryState(state.shell);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [shellHydrated]);

  useEffect(() => {
    if (!shellHydrated || typeof window === "undefined") {
      return;
    }

    const previousState = previousHistoryStateRef.current;
    const nextPayload: HistoryPayload = {
      nbAppShell: true,
      shell: historyState,
    };

    if (historyHydratingRef.current) {
      historyHydratingRef.current = false;
      window.history.replaceState(nextPayload, "");
      previousHistoryStateRef.current = historyState;
      return;
    }

    if (!previousState) {
      window.history.replaceState(nextPayload, "");
      previousHistoryStateRef.current = historyState;
      return;
    }

    const shouldPushEntry =
      previousState.activeTab !== historyState.activeTab ||
      (historyState.activeTab === "chats" && previousState.chatsSubTab !== historyState.chatsSubTab) ||
      (historyState.activeTab === "feed" && previousState.feedSubTab !== historyState.feedSubTab) ||
      (historyState.activeTab === "profile" && previousState.profileSubTab !== historyState.profileSubTab) ||
      (
        historyState.activeTab === "profile" &&
        historyState.profileSubTab === "friends" &&
        previousState.friendsSubTab !== historyState.friendsSubTab
      ) ||
      (
        historyState.activeTab === "profile" &&
        historyState.profileSubTab === "followers-following" &&
        previousState.followersSubTab !== historyState.followersSubTab
      ) ||
      (!previousState.activeChatId && Boolean(historyState.activeChatId)) ||
      (!previousState.previewUserId && Boolean(historyState.previewUserId)) ||
      (!previousState.notificationsOpen && historyState.notificationsOpen) ||
      (!previousState.settingsOpen && historyState.settingsOpen) ||
      (!previousState.walletOpen && historyState.walletOpen) ||
      (!previousState.focusedPostId && Boolean(historyState.focusedPostId)) ||
      (!previousState.focusedReelId && Boolean(historyState.focusedReelId)) ||
      (!previousState.focusedCommunityId && Boolean(historyState.focusedCommunityId));

    if (shouldPushEntry) {
      window.history.pushState(nextPayload, "");
    } else {
      window.history.replaceState(nextPayload, "");
    }

    previousHistoryStateRef.current = historyState;
  }, [historyState, shellHydrated]);

  function openChat(input: OpenChatInput) {
    setActiveTab("chats");
    setChatsSubTab("chats");
    setActiveChatId(input.chatId);
    setActiveChatMessageId(input.messageId ?? null);
  }

  function closeChat() {
    setActiveChatId(null);
    setActiveChatMessageId(null);
  }

  function focusPost(postId: string) {
    setActiveTab("feed");
    setFeedSubTab("posts");
    setFocusedPostId(postId);
  }

  function clearFocusedPost() {
    setFocusedPostId(null);
  }

  function focusReel(reelId: string) {
    setActiveTab("feed");
    setFeedSubTab("reels");
    setFocusedReelId(reelId);
  }

  function clearFocusedReel() {
    setFocusedReelId(null);
  }

  function focusCommunity(communityId: string) {
    setActiveTab("chats");
    setChatsSubTab("communities");
    setFocusedCommunityId(communityId);
  }

  function clearFocusedCommunity() {
    setFocusedCommunityId(null);
  }

  function openUserPreview(userId: string) {
    setPreviewUserId(userId);
  }

  function closeUserPreview() {
    setPreviewUserId(null);
  }

  return (
    <AppShellContext.Provider
      value={{
        activeTab,
        setActiveTab,
        chatsSubTab,
        setChatsSubTab,
        feedSubTab,
        setFeedSubTab,
        profileSubTab,
        setProfileSubTab,
        friendsSubTab,
        setFriendsSubTab,
        followersSubTab,
        setFollowersSubTab,
        activeChatId,
        activeChatMessageId,
        openChat,
        closeChat,
        focusedPostId,
        focusPost,
        clearFocusedPost,
        focusedReelId,
        focusReel,
        clearFocusedReel,
        focusedCommunityId,
        focusCommunity,
        clearFocusedCommunity,
        previewUserId,
        openUserPreview,
        closeUserPreview,
        notificationsOpen,
        setNotificationsOpen,
        settingsOpen,
        setSettingsOpen,
        walletOpen,
        setWalletOpen,
      }}
    >
      {children}
    </AppShellContext.Provider>
  );
}

export function useAppShell() {
  const value = useContext(AppShellContext);
  if (!value) {
    throw new Error("useAppShell must be used within AppShellProvider.");
  }

  return value;
}

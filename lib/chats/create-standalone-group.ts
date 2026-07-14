"use client";

import { toast } from "sonner";
import { openPromptDialog } from "@/components/providers/interaction-provider";
import { apiFetch } from "@/lib/api/client";

type FriendDirectoryItem = {
  id: string;
  username: string;
};

export async function createStandaloneGroupFlow() {
  const name = (
    await openPromptDialog({
      title: "Create a group",
      description: "Choose a name for this standalone group chat.",
      placeholder: "Group name",
      confirmLabel: "Continue",
    })
  )?.trim();
  if (!name) {
    return null;
  }

  const membersInput = await openPromptDialog({
    title: "Add group members",
    description: "Enter friend usernames, separated by commas.",
    placeholder: "alice, bob",
    confirmLabel: "Create group",
  });
  if (!membersInput) {
    return null;
  }

  const friends = await apiFetch<{ items: FriendDirectoryItem[] }>("/friends/list");
  const tokens = membersInput
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  const memberIds = friends.items
    .filter((friend) => tokens.includes(friend.username.toLowerCase()))
    .map((friend) => friend.id);

  if (memberIds.length === 0) {
    toast.error("No matching friends found for that group.");
    return null;
  }

  const payload = await apiFetch<{ chat: { id: string } }>("/chats/create", {
    method: "POST",
    body: {
      type: "GROUP",
      name,
      memberIds,
    },
  });

  toast.success("Standalone group created.");
  return {
    chatId: payload.chat.id,
  };
}

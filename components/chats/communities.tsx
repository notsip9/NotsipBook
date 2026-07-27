"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Users, Plus, ChevronRight, MessagesSquare, Link2, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { useApiResource } from "@/hooks/use-api-resource";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { cn } from "@/lib/utils";
import { openPromptDialog } from "@/components/providers/interaction-provider";
import { createStandaloneGroupFlow } from "@/lib/chats/create-standalone-group";

type CommunityRole = "OWNER" | "ADMIN" | "MEMBER" | null;
type GroupRole = "ADMIN" | "MEMBER" | null;

interface CommunityGroup {
  id: string;
  name: string;
  chatId: string | null;
  memberCount: number;
  lastMessage: string | null;
  joined: boolean;
  role: GroupRole;
  requestStatus: "PENDING" | null;
  pendingRequestCount: number;
}

interface Community {
  id: string;
  name: string;
  description: string | null;
  coverImage: string | null;
  memberCount: number;
  groupCount: number;
  role: CommunityRole;
  viewerIsAdmin: boolean;
  groups: CommunityGroup[];
}

interface AttachableGroup {
  id: string;
  name: string;
  memberCount: number;
  lastMessage: string | null;
}

interface StandaloneGroup {
  id: string;
  name: string;
  memberCount: number;
  lastMessage: string | null;
  role: GroupRole;
  canAttach: boolean;
  pendingRequestCount: number;
}

interface PendingRequest {
  id: string;
  userId: string;
  status: "PENDING";
  createdAt: string;
  user: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
}

type RequestsDialogState = {
  groupId: string;
  groupName: string;
  chatId: string;
} | null;

export function Communities() {
  const { openChat, focusCommunity, focusedCommunityId, clearFocusedCommunity } = useAppShell();
  const { data, refresh } = useApiResource<{ items: Community[] }>("/communities?limit=200");
  const {
    data: standaloneGroupsData,
    refresh: refreshStandaloneGroups,
  } = useApiResource<{ items: StandaloneGroup[] }>("/communities/standalone-groups?limit=200");
  const communities = useMemo(() => data?.items ?? [], [data]);
  const standaloneGroups = useMemo(() => standaloneGroupsData?.items ?? [], [standaloneGroupsData]);
  const manageableCommunities = useMemo(
    () => communities.filter((community) => community.viewerIsAdmin),
    [communities],
  );
  const [requestsDialog, setRequestsDialog] = useState<RequestsDialogState>(null);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestActionId, setRequestActionId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusedCommunityId) {
      return;
    }

    const targetId = `community-${focusedCommunityId}`;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const timeout = window.setTimeout(() => {
      clearFocusedCommunity();
    }, 1800);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [clearFocusedCommunity, focusedCommunityId]);

  async function refreshAll() {
    await Promise.all([refresh(), refreshStandaloneGroups()]);
  }

  async function handleCreateCommunity() {
    const name = (
      await openPromptDialog({
        title: "New community",
        description: "Create the container first. You can attach existing groups or add new ones next.",
        placeholder: "Community name",
        confirmLabel: "Create",
      })
    )?.trim();
    if (!name) {
      return;
    }

    try {
      const payload = await apiFetch<{ community: { id: string } }>("/communities", {
        method: "POST",
        body: { name },
      });
      await refreshAll();
      focusCommunity(payload.community.id);
      toast.success("Community created. Add or attach groups inside it next.");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to create the community."));
    }
  }

  async function handleCreateStandaloneGroup() {
    try {
      const payload = await createStandaloneGroupFlow();
      if (!payload?.chatId) {
        return;
      }

      await refreshStandaloneGroups();
      openChat({ chatId: payload.chatId });
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to create that group."));
    }
  }

  async function chooseManagedCommunity(actionLabel: string) {
    if (manageableCommunities.length === 0) {
      toast("You need to own or admin a community first.");
      return null;
    }

    const communityName = await openPromptDialog({
      title: "Choose a community",
      description: `${actionLabel} in one of these communities: ${manageableCommunities
        .map((community) => community.name)
        .join(", ")}`,
      defaultValue: manageableCommunities[0]?.name,
      placeholder: "Community name",
      confirmLabel: "Continue",
    });

    if (!communityName) {
      return null;
    }

    const community = manageableCommunities.find(
      (entry) => entry.name.toLowerCase() === communityName.trim().toLowerCase(),
    );

    if (!community) {
      toast.error("Choose one of the listed community names.");
      return null;
    }

    return community;
  }

  async function handleCreateGroup() {
    const community = await chooseManagedCommunity("Create a new group");
    if (!community) {
      return;
    }

    const groupName = (
      await openPromptDialog({
        title: "New group",
        description: `Create a new group inside ${community.name}.`,
        placeholder: "Group name",
        confirmLabel: "Create group",
      })
    )?.trim();
    if (!groupName) {
      return;
    }

    try {
      const payload = await apiFetch<{ group: { chatId: string } }>(`/communities/${community.id}/groups`, {
        method: "POST",
        body: {
          name: groupName,
        },
      });
      toast.success("Community group created.");
      await refreshAll();
      focusCommunity(community.id);
      if (payload.group.chatId) {
        openChat({ chatId: payload.group.chatId });
      }
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to create that group."));
    }
  }

  async function handleAttachExistingGroup() {
    const community = await chooseManagedCommunity("Attach one of your standalone groups");
    if (!community) {
      return;
    }

    try {
      const payload = await apiFetch<{ items: AttachableGroup[] }>(`/communities/${community.id}/attachable-groups`);
      if (payload.items.length === 0) {
        toast("You do not have any standalone groups you can attach.");
        return;
      }

      const groupName = await openPromptDialog({
        title: "Attach existing group",
        description: `Choose one of these standalone groups: ${payload.items.map((group) => group.name).join(", ")}`,
        defaultValue: payload.items[0]?.name,
        placeholder: "Group name",
        confirmLabel: "Attach",
      });
      if (!groupName) {
        return;
      }

      const group = payload.items.find((entry) => entry.name.toLowerCase() === groupName.trim().toLowerCase());
      if (!group) {
        toast.error("Choose one of the listed standalone groups.");
        return;
      }

      await apiFetch(`/communities/${community.id}/groups/attach`, {
        method: "POST",
        body: {
          chatId: group.id,
        },
      });
      toast.success("Group attached to the community.");
      await refreshAll();
      focusCommunity(community.id);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to attach that group."));
    }
  }

  async function handleAttachStandaloneGroup(group: StandaloneGroup) {
    if (!group.canAttach) {
      toast("Only group admins can attach a standalone group to a community.");
      return;
    }

    const community = await chooseManagedCommunity(`Attach ${group.name}`);
    if (!community) {
      return;
    }

    try {
      await apiFetch(`/communities/${community.id}/groups/attach`, {
        method: "POST",
        body: {
          chatId: group.id,
        },
      });
      toast.success(`${group.name} is now inside ${community.name}.`);
      await refreshAll();
      focusCommunity(community.id);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to attach that group."));
    }
  }

  async function handleRequestAccess(group: CommunityGroup) {
    if (!group.chatId) {
      toast("That group chat is not ready yet.");
      return;
    }

    try {
      const payload = await apiFetch<{ alreadyMember: boolean }>("/chats/" + group.chatId + "/join-requests", {
        method: "POST",
      });
      if (payload.alreadyMember) {
        openChat({ chatId: group.chatId });
        return;
      }
      toast.success("Request sent to the group admins.");
      await refreshAll();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to request access to that group."));
    }
  }

  async function loadPendingRequests(state: NonNullable<RequestsDialogState>) {
    setRequestsLoading(true);
    try {
      const payload = await apiFetch<{ items: PendingRequest[] }>(`/chats/${state.chatId}/join-requests`);
      setPendingRequests(payload.items);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to load pending requests."));
      setPendingRequests([]);
    } finally {
      setRequestsLoading(false);
    }
  }

  async function handleOpenRequests(group: CommunityGroup) {
    if (!group.chatId) {
      return;
    }

    const nextState = {
      groupId: group.id,
      groupName: group.name,
      chatId: group.chatId,
    } satisfies RequestsDialogState;

    setRequestsDialog(nextState);
    void loadPendingRequests(nextState);
  }

  async function handleOpenStandaloneRequests(group: StandaloneGroup) {
    const nextState = {
      groupId: group.id,
      groupName: group.name,
      chatId: group.id,
    } satisfies RequestsDialogState;

    setRequestsDialog(nextState);
    void loadPendingRequests(nextState);
  }

  async function handleRequestDecision(requestId: string, decision: "approve" | "reject") {
    if (!requestsDialog) {
      return;
    }

    setRequestActionId(requestId);
    try {
      await apiFetch(`/chats/${requestsDialog.chatId}/join-requests/${requestId}/${decision}`, {
        method: "POST",
      });
      setPendingRequests((current) => current.filter((entry) => entry.id !== requestId));
      await refreshAll();
      toast.success(decision === "approve" ? "Member approved." : "Request rejected.");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to update that request."));
    } finally {
      setRequestActionId(null);
    }
  }

  return (
    <>
      <div className="flex-1 overflow-y-auto">
        <div className="border-b p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Button variant="outline" className="w-full justify-start gap-3" onClick={() => void handleCreateCommunity()}>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <Plus className="h-5 w-5 text-primary" />
              </div>
              <span>New community</span>
            </Button>
            <Button variant="outline" className="w-full justify-start gap-3" onClick={() => void handleCreateStandaloneGroup()}>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <MessagesSquare className="h-5 w-5 text-primary" />
              </div>
              <span>New standalone group</span>
            </Button>
            <Button variant="outline" className="w-full justify-start gap-3" onClick={() => void handleCreateGroup()}>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <MessagesSquare className="h-5 w-5 text-primary" />
              </div>
              <span>New community group</span>
            </Button>
            <Button variant="outline" className="w-full justify-start gap-3" onClick={() => void handleAttachExistingGroup()}>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <Link2 className="h-5 w-5 text-primary" />
              </div>
              <span>Attach group</span>
            </Button>
          </div>
        </div>

        <div className="border-b px-4 py-4">
          <div className="mb-3">
            <div className="text-sm font-semibold">Standalone groups</div>
            <div className="text-xs text-muted-foreground">
              Groups are the actual chat units. These ones are not attached to any community yet.
            </div>
          </div>

          <div className="space-y-2">
            {standaloneGroups.length === 0 && (
              <div className="rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground">
                You are not in any standalone groups yet. Create one here, or use the header menu to start a group chat.
              </div>
            )}

            {standaloneGroups.map((group) => (
              <div key={group.id} className="rounded-2xl border bg-card/70 px-4 py-3 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                    <Users className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{group.name}</span>
                      {group.role === "ADMIN" && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                          Admin
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {group.memberCount.toLocaleString()} members
                      {group.lastMessage ? ` . ${group.lastMessage}` : " . No messages yet"}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {group.role === "ADMIN" && group.pendingRequestCount > 0 && (
                      <Button variant="outline" size="sm" onClick={() => void handleOpenStandaloneRequests(group)}>
                        Requests ({group.pendingRequestCount})
                      </Button>
                    )}
                    {group.canAttach && (
                      <Button variant="outline" size="sm" onClick={() => void handleAttachStandaloneGroup(group)}>
                        Attach to community
                      </Button>
                    )}
                    <Button size="sm" onClick={() => openChat({ chatId: group.id })}>
                      Open
                      <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {communities.map((community) => (
          <div
            key={community.id}
            id={`community-${community.id}`}
            className={cn(
              "border-b transition-colors",
              focusedCommunityId === community.id && "bg-primary/5 ring-1 ring-primary/30",
            )}
          >
            <div className="flex items-center gap-3 px-4 py-3">
              <Avatar className="h-14 w-14 rounded-lg">
                <AvatarImage src={community.coverImage ?? undefined} />
                <AvatarFallback className="rounded-lg">
                  <Users className="h-6 w-6" />
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-1 flex-col items-start">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{community.name}</span>
                  {community.viewerIsAdmin && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                      <ShieldCheck className="h-3 w-3" />
                      Admin
                    </span>
                  )}
                </div>
                <span className="text-sm text-muted-foreground">
                  {community.memberCount.toLocaleString()} members . {community.groupCount} groups
                </span>
                {community.description && (
                  <span className="line-clamp-2 text-xs text-muted-foreground">{community.description}</span>
                )}
              </div>
            </div>

            <div className="space-y-2 px-4 pb-4">
              {community.groups.length === 0 && (
                <div className="rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground">
                  This community has no groups yet. {community.viewerIsAdmin ? "Create one or attach an existing standalone group." : "Ask an admin to add a group."}
                </div>
              )}

              {community.groups.map((group) => (
                <div key={group.id} className="rounded-2xl border bg-card/70 px-4 py-3 shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                      <Users className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{group.name}</span>
                        {group.role === "ADMIN" && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                            Admin
                          </span>
                        )}
                        {group.requestStatus === "PENDING" && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Requested
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {group.memberCount.toLocaleString()} members
                        {group.lastMessage ? ` . ${group.lastMessage}` : " . No messages yet"}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {group.role === "ADMIN" && group.pendingRequestCount > 0 && group.chatId && (
                        <Button variant="outline" size="sm" onClick={() => void handleOpenRequests(group)}>
                          Requests ({group.pendingRequestCount})
                        </Button>
                      )}
                      {group.joined && group.chatId ? (
                        <Button size="sm" onClick={() => openChat({ chatId: group.chatId! })}>
                          Open
                          <ChevronRight className="ml-1 h-4 w-4" />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant={group.requestStatus === "PENDING" ? "outline" : "default"}
                          disabled={group.requestStatus === "PENDING"}
                          onClick={() => void handleRequestAccess(group)}
                        >
                          {group.requestStatus === "PENDING" ? "Requested" : "Request access"}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Dialog
        open={Boolean(requestsDialog)}
        onOpenChange={(open) => {
          if (!open) {
            setRequestsDialog(null);
            setPendingRequests([]);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {requestsDialog ? `Pending requests for ${requestsDialog.groupName}` : "Pending requests"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {requestsLoading && <div className="text-sm text-muted-foreground">Loading requests...</div>}
            {!requestsLoading && pendingRequests.length === 0 && (
              <div className="rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground">
                No pending requests right now.
              </div>
            )}
            {!requestsLoading &&
              pendingRequests.map((request) => (
                <div key={request.id} className="flex items-center gap-3 rounded-2xl border px-4 py-3">
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={request.user.profilePictureUrl ?? undefined} />
                    <AvatarFallback>{request.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">@{request.user.username}</div>
                    <div className="text-xs text-muted-foreground">Requested access</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={requestActionId === request.id}
                      onClick={() => void handleRequestDecision(request.id, "reject")}
                    >
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      disabled={requestActionId === request.id}
                      onClick={() => void handleRequestDecision(request.id, "approve")}
                    >
                      Approve
                    </Button>
                  </div>
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

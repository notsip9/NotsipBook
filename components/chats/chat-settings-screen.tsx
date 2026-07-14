"use client";

import {
  MessageSquareText,
  Palette,
  ShieldCheck,
  TimerReset,
  Trash2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatDetail } from "./chat-room-types";

type ChatSettingsScreenProps = {
  chat: ChatDetail;
  currentUserId: string;
  presenceLabel: string;
  disappearingLabel: string;
  actionKey: string | null;
  onOpenContact: () => void;
  onOpenDisappearing: () => void;
  onAddMembers: () => void;
  onPromoteMember: (userId: string) => void;
  onRemoveMember: (userId: string) => void;
  onClearChat: () => void;
  onDeleteChatLocal: () => void;
  onLeaveGroup: () => void;
  onDeleteGroup: () => void;
};

function Section({
  title,
  description,
  children,
  danger = false,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <section className={cn("rounded-3xl border bg-card/90 p-4 shadow-sm", danger && "border-destructive/30 bg-destructive/5")}>
      <div className="mb-4">
        <div className={cn("text-xs font-semibold uppercase tracking-[0.2em]", danger ? "text-destructive" : "text-muted-foreground")}>
          {title}
        </div>
        {description ? <div className="mt-1 text-sm text-muted-foreground">{description}</div> : null}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function SettingRow({
  title,
  description,
  action,
  danger = false,
  disabled = false,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-2xl border px-4 py-3",
        danger ? "border-destructive/20 bg-destructive/5" : "bg-background/70",
        disabled && "opacity-70",
      )}
    >
      <div className="min-w-0">
        <div className={cn("font-medium", danger && "text-destructive")}>{title}</div>
        {description ? <div className="mt-1 text-sm text-muted-foreground">{description}</div> : null}
      </div>
      {action}
    </div>
  );
}

export function ChatSettingsScreen({
  chat,
  currentUserId,
  presenceLabel,
  disappearingLabel,
  actionKey,
  onOpenContact,
  onOpenDisappearing,
  onAddMembers,
  onPromoteMember,
  onRemoveMember,
  onClearChat,
  onDeleteChatLocal,
  onLeaveGroup,
  onDeleteGroup,
}: ChatSettingsScreenProps) {
  const isPrivateChat = chat.type === "PRIVATE";
  const isGroupChat = !isPrivateChat;
  const viewerMembership = chat.members.find((member) => member.userId === currentUserId) ?? null;
  const viewerIsAdmin = viewerMembership?.role === "ADMIN";
  const otherMember = isPrivateChat ? chat.members.find((member) => member.userId !== currentUserId) ?? null : null;
  const sortedMembers = [...chat.members].sort((left, right) => {
    if (left.role !== right.role) {
      return left.role === "ADMIN" ? -1 : 1;
    }

    if (left.userId === currentUserId) {
      return -1;
    }

    if (right.userId === currentUserId) {
      return 1;
    }

    return left.user.username.localeCompare(right.user.username);
  });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <Section
          title="Conversation Settings"
          description="Keep the long-term conversation settings here so the quick menus stay clean."
        >
          <SettingRow
            title="Wallpaper"
            description="Coming soon. Wallpaper customization will return here once the dedicated design is ready."
            action={
              <div className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                <Palette className="h-3.5 w-3.5" />
                Later
              </div>
            }
            disabled
          />
          <SettingRow
            title="Disappearing Messages"
            description={`New messages from this device currently disappear after ${disappearingLabel.toLowerCase()}.`}
            action={
              <Button variant="outline" size="sm" onClick={onOpenDisappearing}>
                <TimerReset className="mr-2 h-4 w-4" />
                Change
              </Button>
            }
          />
        </Section>

        <Section
          title={isPrivateChat ? "Contact Info" : "Group Info & Members"}
          description={
            isPrivateChat
              ? "Open the person behind this conversation."
              : "Groups remain the real chat unit, so the group context and member tools live together here."
          }
        >
          {isPrivateChat && otherMember ? (
            <div className="rounded-2xl border bg-background/70 p-4">
              <div className="flex items-center gap-3">
                <Avatar className="h-12 w-12">
                  <AvatarImage src={otherMember.user.profilePictureUrl ?? undefined} />
                  <AvatarFallback>{otherMember.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">@{otherMember.user.username}</div>
                  <div className="truncate text-sm text-muted-foreground">{presenceLabel}</div>
                </div>
                <Button variant="outline" size="sm" onClick={onOpenContact}>
                  View Contact
                </Button>
              </div>
            </div>
          ) : null}

          {isGroupChat ? (
            <div className="space-y-4">
              <div className="rounded-2xl border bg-background/70 p-4">
                <div className="text-sm font-medium">{chat.name}</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {chat.community
                    ? `This group is inside ${chat.community.name}.`
                    : "This is a standalone group and can stay independent or be attached to a community later."}
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <span className="rounded-full bg-muted px-3 py-1">{chat.communityGroup ? "Community group" : "Standalone group"}</span>
                  <span className="rounded-full bg-muted px-3 py-1">
                    {chat.members.length} {chat.members.length === 1 ? "member" : "members"}
                  </span>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border bg-background/70 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">Members</div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      Membership is handled per group, even when the group sits inside a community.
                    </div>
                  </div>
                  {viewerIsAdmin ? (
                    <Button size="sm" className="gap-2" onClick={onAddMembers} disabled={actionKey === "add-members"}>
                      <UserPlus className="h-4 w-4" />
                      Add Members
                    </Button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  {sortedMembers.map((member) => {
                    const isSelf = member.userId === currentUserId;
                    const canPromote = viewerIsAdmin && member.role !== "ADMIN";
                    const canRemove = viewerIsAdmin && !isSelf;

                    return (
                      <div key={member.userId} className="flex items-center gap-3 rounded-2xl border bg-card/70 px-4 py-3">
                        <Avatar className="h-11 w-11">
                          <AvatarImage src={member.user.profilePictureUrl ?? undefined} />
                          <AvatarFallback>{member.user.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">
                            @{member.user.username}
                            {isSelf ? " (you)" : ""}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                            <span className={cn("rounded-full px-2.5 py-1", member.role === "ADMIN" ? "bg-primary/10 text-primary" : "bg-muted")}>
                              {member.role === "ADMIN" ? "Admin" : "Member"}
                            </span>
                            {member.user.isOnline ? <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-emerald-600">Online</span> : null}
                          </div>
                        </div>
                        {canPromote || canRemove ? (
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {canPromote ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => onPromoteMember(member.userId)}
                                disabled={actionKey === `promote-${member.userId}`}
                              >
                                <ShieldCheck className="mr-2 h-4 w-4" />
                                Make Admin
                              </Button>
                            ) : null}
                            {canRemove ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => onRemoveMember(member.userId)}
                                disabled={actionKey === `remove-${member.userId}`}
                              >
                                <UserMinus className="mr-2 h-4 w-4" />
                                Remove
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </Section>

        <Section
          title="Chat Management"
          description="These actions affect only your local view of this conversation."
        >
          <SettingRow
            title="Clear Chat"
            description="Remove current messages from your view, but keep the chat itself in your list."
            action={
              <Button variant="outline" size="sm" onClick={onClearChat} disabled={actionKey === "clear-chat"}>
                <MessageSquareText className="mr-2 h-4 w-4" />
                Clear
              </Button>
            }
          />
        </Section>

        <Section
          title="Danger Zone"
          description="Destructive actions live here on purpose, away from the quick menu."
          danger
        >
          {isPrivateChat ? (
            <SettingRow
              title="Delete Chat"
              description="Remove this 1-on-1 conversation locally for you only. It can return if new messages arrive later."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onDeleteChatLocal}
                  disabled={actionKey === "delete-chat"}
                  className="border-destructive/30 text-destructive hover:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </Button>
              }
              danger
            />
          ) : (
            <>
              <SettingRow
                title="Leave Group"
                description="Leave this group without deleting it for everyone else."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onLeaveGroup}
                    disabled={actionKey === "leave-group"}
                    className="border-destructive/30 text-destructive hover:text-destructive"
                  >
                    <UserMinus className="mr-2 h-4 w-4" />
                    Leave
                  </Button>
                }
                danger
              />
              {viewerIsAdmin ? (
                <SettingRow
                  title="Delete Group"
                  description="Permanently delete this group for every member. Use this only when you are sure."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onDeleteGroup}
                      disabled={actionKey === "delete-group"}
                      className="border-destructive/30 text-destructive hover:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete Permanently
                    </Button>
                  }
                  danger
                />
              ) : null}
            </>
          )}
        </Section>
      </div>
    </div>
  );
}

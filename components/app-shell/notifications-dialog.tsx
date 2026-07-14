"use client";

import { Bell, ShieldCheck, UserPlus, UserX, Wallet } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { useActivity } from "@/components/providers/activity-provider";
import { useApiResource } from "@/hooks/use-api-resource";
import { apiFetch } from "@/lib/api/client";
import { markAllNotificationsReadInCache, markNotificationReadInCache } from "@/lib/realtime/cache-sync";

type NotificationItem = {
  id: string;
  type: string;
  isRead: boolean;
  createdAt: string;
  data: Record<string, string | null>;
  actor: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  } | null;
};

function getNotificationLabel(notification: NotificationItem) {
  const actor = notification.actor?.username ? `@${notification.actor.username}` : "Someone";
  const detailMessage = typeof notification.data.message === "string" ? notification.data.message : null;
  const detailFooter = typeof notification.data.details === "string" ? notification.data.details : null;
  switch (notification.type) {
    case "FRIEND_REQUEST":
      return {
        title: `${actor} sent a friend request`,
        icon: <UserPlus className="h-4 w-4 text-primary" />,
        subtitle: detailMessage,
        footer: detailFooter,
      };
    case "FRIEND_ACCEPTED":
      return {
        title: `${actor} accepted your friend request`,
        icon: <UserPlus className="h-4 w-4 text-primary" />,
        subtitle: detailMessage,
        footer: detailFooter,
      };
    case "FRIEND_REJECTED":
      return {
        title: `${actor} rejected your friend request`,
        icon: <UserX className="h-4 w-4 text-destructive" />,
        subtitle: detailMessage,
        footer: detailFooter,
      };
    case "SYSTEM":
      if (typeof notification.data.transferReference === "string") {
        return {
          title: notification.data.title ?? "NotsipBooks transfer update",
          icon: <Wallet className="h-4 w-4 text-primary" />,
          subtitle: detailMessage ?? `${actor} triggered a wallet activity update.`,
          footer:
            detailFooter ??
            [
              typeof notification.data.transferReference === "string"
                ? `FT Id: ${notification.data.transferReference}`
                : null,
              typeof notification.data.feeNotsip === "string"
                ? `Fee: ${notification.data.feeNotsip} NB`
                : null,
              typeof notification.data.templateCode === "string"
                ? `Code: ${notification.data.templateCode}`
                : null,
            ]
              .filter(Boolean)
              .join(" · "),
        };
      }
      return {
        title: notification.data.title ?? "Important NotsipBook update",
        icon: <ShieldCheck className="h-4 w-4 text-primary" />,
        subtitle: detailMessage,
        footer: detailFooter,
      };
    default:
      return {
        title: `${actor} sent an update`,
        icon: <Bell className="h-4 w-4 text-primary" />,
        subtitle: detailMessage,
        footer: detailFooter,
      };
  }
}

export function NotificationsDialog() {
  const {
    notificationsOpen,
    setNotificationsOpen,
    openUserPreview,
    openChat,
  } = useAppShell();
  const { refresh: refreshActivity } = useActivity();
  const { data, loading, refresh } = useApiResource<{ items: NotificationItem[] }>("/notifications?limit=100", {
    enabled: notificationsOpen,
  });

  const items = data?.items ?? [];

  async function markRead(notificationId: string) {
    markNotificationReadInCache(notificationId);
    await apiFetch(`/notifications/${notificationId}/read`, {
      method: "POST",
    });
    await refresh();
    await refreshActivity();
  }

  async function markAllRead() {
    markAllNotificationsReadInCache();
    await apiFetch("/notifications/read-all", {
      method: "POST",
    });
    await refresh();
    await refreshActivity();
  }

  async function handleOpen(notification: NotificationItem) {
    await markRead(notification.id);

    if (typeof notification.data.chatId === "string" && notification.data.chatId) {
      setNotificationsOpen(false);
      openChat({ chatId: notification.data.chatId });
      return;
    }

    if (notification.actor?.id) {
      setNotificationsOpen(false);
      openUserPreview(notification.actor.id);
      return;
    }

    setNotificationsOpen(false);
  }

  return (
    <Dialog open={notificationsOpen} onOpenChange={setNotificationsOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Notifications</DialogTitle>
          <DialogDescription>Important account activity and NotsipBook announcements.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            {loading && !data ? "Loading notifications..." : `${items.filter((item) => !item.isRead).length} unread`}
          </div>
          <Button variant="ghost" size="sm" onClick={() => void markAllRead()} disabled={items.length === 0}>
            Mark all read
          </Button>
        </div>

        <div className="space-y-2">
          {items.map((notification) => {
            const label = getNotificationLabel(notification);
            return (
              <button
                key={notification.id}
                className="flex w-full items-start gap-3 rounded-2xl border px-3 py-3 text-left hover:bg-muted/40"
                onClick={() => void handleOpen(notification)}
              >
                <Avatar className="h-11 w-11">
                  <AvatarImage src={notification.actor?.profilePictureUrl ?? undefined} />
                  <AvatarFallback>{notification.actor?.username.slice(0, 2).toUpperCase() ?? "NB"}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {label.icon}
                    <span className="truncate font-medium">{label.title}</span>
                    {!notification.isRead && <span className="ml-auto h-2.5 w-2.5 rounded-full bg-primary" />}
                  </div>
                  {label.subtitle ? (
                    <div className="mt-1 text-sm text-muted-foreground">{label.subtitle}</div>
                  ) : null}
                  {label.footer ? (
                    <div className="mt-1 text-[11px] text-muted-foreground">{label.footer}</div>
                  ) : null}
                  <div className="mt-1 text-xs text-muted-foreground">
                    {new Date(notification.createdAt).toLocaleString()}
                  </div>
                </div>
              </button>
            );
          })}

          {!loading && items.length === 0 && (
            <div className="rounded-2xl border px-4 py-8 text-center text-sm text-muted-foreground">
              No notifications yet.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

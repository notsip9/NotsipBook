"use client";

import {
  Activity,
  BadgeCheck,
  Banknote,
  BriefcaseBusiness,
  ChevronLeft,
  CircleDollarSign,
  FileClock,
  HandCoins,
  Headphones,
  Landmark,
  LayoutDashboard,
  Loader2,
  Menu,
  ReceiptText,
  ShieldAlert,
  SlidersHorizontal,
  UserRoundCog,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/components/providers/auth-provider";
import { cn } from "@/lib/utils";
import { AgentsPanel, UsersPanel } from "./operations-management";
import { CashOperationsPanel, CommissionsPanel, TransactionsPanel } from "./operations-money";
import { NbTreasuryPanel } from "./operations-nb";
import { OperationsOverview } from "./operations-overview";
import { AuditPanel, HealthAnalyticsPanel } from "./operations-oversight";
import { ModerationPanel, SupportPanel, VerificationReviewPanel } from "./operations-trust";
import { PlatformControlPanel } from "./platform-control-panel";
import type {
  OperationsAccess,
  OperationsDashboardPayload,
  OperationsRole,
} from "./operations-types";
import { ErrorState, LoadingState, StatusBadge, titleCase } from "./operations-ui";
import { useOperationsResource } from "./use-operations-resource";

type ConsoleKind = "admin" | "employee" | "agent";

type NavigationItem = {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: string;
  permissions?: string[];
  matchAny?: boolean;
};

const navigation: NavigationItem[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, permission: "operations.dashboard.view" },
  {
    id: "cash",
    label: "Cash operations",
    icon: Banknote,
    permissions: ["operations.wallet.cash_in", "operations.wallet.cash_out"],
    matchAny: true,
  },
  {
    id: "nb-treasury",
    label: "NB treasury",
    icon: Landmark,
    permissions: [
      "operations.wallet.view",
      "operations.wallet.cash_out",
      "operations.platform.manage",
      "operations.moderation.manage",
    ],
    matchAny: true,
  },
  { id: "transactions", label: "Transactions", icon: ReceiptText, permission: "operations.transactions.view" },
  { id: "users", label: "Users", icon: Users, permission: "operations.users.view" },
  { id: "agents", label: "Agents", icon: HandCoins, permission: "operations.agents.view" },
  { id: "verification", label: "Verification", icon: BadgeCheck, permission: "operations.verification.review" },
  { id: "moderation", label: "Moderation", icon: ShieldAlert, permission: "operations.moderation.manage" },
  { id: "support", label: "Support", icon: Headphones, permission: "operations.support.manage" },
  { id: "commissions", label: "Commissions", icon: CircleDollarSign, permission: "operations.commissions.view" },
  { id: "audit", label: "Audit history", icon: FileClock, permission: "operations.audit.view" },
  {
    id: "health",
    label: "Health & analytics",
    icon: Activity,
    permissions: ["operations.system_health.view", "operations.analytics.view"],
  },
  { id: "platform", label: "Control center", icon: SlidersHorizontal, permission: "operations.platform.view" },
];

function roleConsolePath(role: OperationsRole) {
  if (role === "AGENT") {
    return "/agent";
  }
  if (role === "EMPLOYEE" || role === "MODERATOR") {
    return "/employee";
  }
  return "/admin";
}

function roleMatchesConsole(role: OperationsRole, kind: ConsoleKind) {
  if (kind === "agent") {
    return role === "AGENT";
  }
  if (kind === "employee") {
    return role === "EMPLOYEE" || role === "MODERATOR";
  }
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

function itemAllowed(item: NavigationItem, access: OperationsAccess) {
  if (item.permission) {
    return access.permissions.includes(item.permission);
  }
  if (item.permissions) {
    return item.matchAny
      ? item.permissions.some((permission) => access.permissions.includes(permission))
      : item.permissions.every((permission) => access.permissions.includes(permission));
  }
  return true;
}

export function OperationsConsole({ kind }: { kind: ConsoleKind }) {
  const router = useRouter();
  const { authenticated, sessionResolved, user } = useAuth();
  const accessResource = useOperationsResource<{ access: OperationsAccess | null }>(
    authenticated ? "/operations/access" : null,
    "Unable to confirm operations access.",
  );
  const access = accessResource.data?.access ?? null;
  const dashboardResource = useOperationsResource<OperationsDashboardPayload>(
    access ? "/operations/dashboard" : null,
    "Unable to load the operations dashboard.",
  );
  const visibleNavigation = useMemo(
    () => (access ? navigation.filter((item) => itemAllowed(item, access)) : []),
    [access],
  );
  const [activeView, setActiveView] = useState("overview");
  const [operationRefreshKey, setOperationRefreshKey] = useState(0);

  useEffect(() => {
    if (sessionResolved && !authenticated) {
      router.replace("/");
    }
  }, [authenticated, router, sessionResolved]);

  useEffect(() => {
    if (!access) {
      return;
    }
    if (!roleMatchesConsole(access.role, kind)) {
      router.replace(roleConsolePath(access.role));
    }
  }, [access, kind, router]);

  if (!sessionResolved || accessResource.loading || (access && dashboardResource.loading && !dashboardResource.data)) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="sr-only">Loading operations console</span>
      </div>
    );
  }

  if (accessResource.error) {
    return (
      <div className="mx-auto flex min-h-[100dvh] max-w-3xl items-center px-4">
        <ErrorState message={accessResource.error} onRetry={() => void accessResource.reload()} />
      </div>
    );
  }

  if (!access) {
    return (
      <div className="mx-auto flex min-h-[100dvh] max-w-3xl items-center px-4">
        <ErrorState message="This account does not have access to the operations platform." />
      </div>
    );
  }

  if (!roleMatchesConsole(access.role, kind)) {
    return <LoadingState label="Opening the correct operations console" />;
  }

  if (dashboardResource.error || !dashboardResource.data) {
    return (
      <div className="mx-auto flex min-h-[100dvh] max-w-3xl items-center px-4">
        <ErrorState
          message={dashboardResource.error || "Unable to load the operations dashboard."}
          onRetry={() => void dashboardResource.reload()}
        />
      </div>
    );
  }

  const resolvedActiveView = visibleNavigation.some((item) => item.id === activeView)
    ? activeView
    : visibleNavigation[0]?.id ?? "overview";
  const activeItem =
    visibleNavigation.find((item) => item.id === resolvedActiveView) ?? visibleNavigation[0];

  return (
    <div className="flex min-h-[100dvh] bg-background">
      <aside className="sticky top-0 hidden h-[100dvh] w-64 shrink-0 flex-col border-r bg-card lg:flex">
        <ConsoleIdentity access={access} username={user?.username ?? ""} />
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
          <div className="space-y-1">
            {visibleNavigation.map((item) => {
              const Icon = item.icon;
              const active = item.id === resolvedActiveView;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cn(
                    "flex h-10 w-full items-center gap-3 px-3 text-left text-sm font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                  onClick={() => setActiveView(item.id)}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
        <div className="border-t p-3">
          <Button asChild variant="ghost" className="w-full justify-start">
            <Link href="/">
              <ChevronLeft className="h-4 w-4" />
              Back to NotsipBook
            </Link>
          </Button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 flex min-h-16 items-center gap-3 border-b bg-background/95 px-3 backdrop-blur sm:px-5 lg:px-8">
          <div className="lg:hidden">
            <Button asChild variant="ghost" size="icon" title="Back to NotsipBook">
              <Link href="/">
                <ChevronLeft className="h-5 w-5" />
                <span className="sr-only">Back to NotsipBook</span>
              </Link>
            </Button>
          </div>
          <div className="hidden min-w-0 flex-1 sm:block">
            <div className="truncate text-sm font-semibold">{activeItem?.label ?? "Operations"}</div>
            <div className="truncate text-xs text-muted-foreground">
              {kind === "admin"
                ? "Administrative platform"
                : kind === "employee"
                  ? "Employee operations"
                  : access.agent?.agentCode ?? "Agent operations"}
            </div>
          </div>
          <div className="min-w-0 flex-1 sm:w-48 sm:flex-none lg:hidden">
            <Select value={resolvedActiveView} onValueChange={setActiveView}>
              <SelectTrigger className="w-full">
                <Menu className="h-4 w-4" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {visibleNavigation.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <StatusBadge value={access.role} />
        </header>

        <main className="mx-auto w-full max-w-[100rem] p-4 sm:p-6 lg:p-8">
          {resolvedActiveView === "overview" ? (
            <OperationsOverview dashboard={dashboardResource.data} />
          ) : null}
          {resolvedActiveView === "cash" ? (
            <CashOperationsPanel
              access={access}
              onOperationComplete={() => {
                setOperationRefreshKey((current) => current + 1);
                void dashboardResource.reload();
              }}
            />
          ) : null}
          {resolvedActiveView === "nb-treasury" ? <NbTreasuryPanel access={access} /> : null}
          {resolvedActiveView === "transactions" ? (
            <TransactionsPanel access={access} refreshKey={operationRefreshKey} />
          ) : null}
          {resolvedActiveView === "users" ? <UsersPanel access={access} /> : null}
          {resolvedActiveView === "agents" ? <AgentsPanel access={access} /> : null}
          {resolvedActiveView === "verification" ? <VerificationReviewPanel /> : null}
          {resolvedActiveView === "moderation" ? <ModerationPanel /> : null}
          {resolvedActiveView === "support" ? <SupportPanel access={access} /> : null}
          {resolvedActiveView === "commissions" ? <CommissionsPanel access={access} /> : null}
          {resolvedActiveView === "audit" ? <AuditPanel /> : null}
          {resolvedActiveView === "health" ? <HealthAnalyticsPanel /> : null}
          {resolvedActiveView === "platform" ? <PlatformControlPanel access={access} /> : null}
        </main>
      </div>
    </div>
  );
}

function ConsoleIdentity({
  access,
  username,
}: {
  access: OperationsAccess;
  username: string;
}) {
  const Icon =
    access.role === "AGENT"
      ? HandCoins
      : access.role === "EMPLOYEE" || access.role === "MODERATOR"
        ? BriefcaseBusiness
        : UserRoundCog;

  return (
    <div className="border-b p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center bg-primary text-primary-foreground">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="truncate font-semibold">NotsipBook Operations</div>
          <div className="truncate text-xs text-muted-foreground">
            @{username} · {titleCase(access.role)}
          </div>
        </div>
      </div>
    </div>
  );
}

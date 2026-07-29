"use client";

import { Activity, AlertTriangle, Database, ListChecks, Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  AuditLogItem,
  OperationsAnalytics,
  PaginationMeta,
  SystemHealth,
} from "./operations-types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Metric,
  PanelHeader,
  RefreshButton,
  StatusBadge,
  formatAmount,
  formatDateTime,
  titleCase,
} from "./operations-ui";
import { useOperationsResource } from "./use-operations-resource";

export function AuditPanel() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const path = useMemo(() => {
    const search = new URLSearchParams({ limit: "100" });
    if (deferredQuery.trim()) {
      search.set("q", deferredQuery.trim());
    }
    return `/operations/audit-logs?${search.toString()}`;
  }, [deferredQuery]);
  const resource = useOperationsResource<{ items: AuditLogItem[]; meta: PaginationMeta }>(
    path,
    "Unable to load the audit history.",
  );

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Audit history"
        description="Immutable operational activity for financial, access, moderation, verification, and support actions."
        action={<RefreshButton loading={resource.loading} onClick={() => void resource.reload()} />}
      />
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search action, entity, or username"
          className="pl-9"
        />
      </div>
      {resource.loading && !resource.data ? (
        <LoadingState label="Loading audit history" />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No audit events found" description="Operational changes will appear here." />
      ) : (
        <div className="min-w-0 border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Action</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{titleCase(item.action.replaceAll(".", "_"))}</TableCell>
                  <TableCell>
                    {item.actor ? (
                      <>
                        <div>@{item.actor.username}</div>
                        <div className="text-xs text-muted-foreground">{titleCase(item.actor.role)}</div>
                      </>
                    ) : (
                      "System"
                    )}
                  </TableCell>
                  <TableCell>{item.targetUser ? `@${item.targetUser.username}` : "—"}</TableCell>
                  <TableCell>
                    <div>{item.entityType ? titleCase(item.entityType) : "—"}</div>
                    {item.entityId ? (
                      <div className="max-w-48 truncate font-mono text-xs text-muted-foreground">
                        {item.entityId}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

export function HealthAnalyticsPanel() {
  const health = useOperationsResource<SystemHealth>(
    "/operations/system-health",
    "Unable to load system health.",
  );
  const analytics = useOperationsResource<OperationsAnalytics>(
    "/operations/analytics",
    "Unable to load operations analytics.",
  );

  if ((health.loading && !health.data) || (analytics.loading && !analytics.data)) {
    return <LoadingState label="Loading operational health" />;
  }

  if (health.error || analytics.error) {
    return (
      <ErrorState
        message={health.error || analytics.error || "Unable to load operational health."}
        onRetry={() => {
          void health.reload();
          void analytics.reload();
        }}
      />
    );
  }

  if (!health.data || !analytics.data) {
    return null;
  }

  const failures = health.data.queues.failedOutbox + health.data.media.failed;

  return (
    <section className="space-y-6">
      <PanelHeader
        title="Health and analytics"
        description="Production processing indicators and a rolling 30-day operational view."
        action={
          <RefreshButton
            loading={health.loading || analytics.loading}
            onClick={() => {
              void health.reload();
              void analytics.reload();
            }}
          />
        }
      />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Database"
          value={<StatusBadge value={health.data.database.status} />}
          detail="Primary operational datastore"
          tone="positive"
        />
        <Metric
          label="Queue backlog"
          value={health.data.queues.activeOutbox}
          detail={`${health.data.queues.failedOutbox} failed`}
          tone={health.data.queues.failedOutbox ? "critical" : "default"}
        />
        <Metric
          label="Media processing"
          value={health.data.media.pending}
          detail={`${health.data.media.failed} failed`}
          tone={health.data.media.failed ? "critical" : "default"}
        />
        <Metric
          label="Active sessions"
          value={health.data.operations.activeSessions.toLocaleString()}
          detail={`${failures} processing failures`}
          tone={failures ? "warning" : "positive"}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <HealthLine
          icon={ListChecks}
          label="Open support tickets"
          value={health.data.operations.openTickets}
        />
        <HealthLine
          icon={AlertTriangle}
          label="Open user reports"
          value={health.data.operations.openReports}
        />
        <HealthLine icon={Database} label="New users (30 days)" value={analytics.data.newUsers} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
        <div className="min-w-0 border">
          <div className="border-b px-4 py-3 font-medium">Wallet operations · last 30 days</div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Count</TableHead>
                <TableHead className="text-right">NotsipBooks</TableHead>
                <TableHead className="text-right">Cash</TableHead>
                <TableHead className="text-right">Commission</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {analytics.data.operationsByType.map((entry) => (
                <TableRow key={entry.type}>
                  <TableCell>{titleCase(entry.type)}</TableCell>
                  <TableCell className="text-right">{entry.count.toLocaleString()}</TableCell>
                  <TableCell className="text-right">{formatAmount(entry.amountNotsip)}</TableCell>
                  <TableCell className="text-right">{formatAmount(entry.cashAmountRwf, "RWF")}</TableCell>
                  <TableCell className="text-right">{formatAmount(entry.commissionNotsip)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="border">
          <div className="border-b px-4 py-3 font-medium">Users by role</div>
          <div className="divide-y">
            {analytics.data.usersByRole.map((entry) => (
              <div key={entry.role} className="flex items-center justify-between px-4 py-3">
                <span>{titleCase(entry.role)}</span>
                <span className="font-semibold tabular-nums">{entry.count.toLocaleString()}</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4 border-t p-4">
            <Metric label="New agents" value={analytics.data.newAgents} />
            <Metric
              label="Total commission"
              value={formatAmount(analytics.data.totals.commissionNotsip)}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function HealthLine({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Activity;
  label: string;
  value: number;
}) {
  return (
    <div className="flex items-center gap-3 border p-4">
      <Icon className="h-5 w-5 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="text-xl font-semibold">{value.toLocaleString()}</div>
      </div>
    </div>
  );
}

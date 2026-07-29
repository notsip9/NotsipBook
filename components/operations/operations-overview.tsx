"use client";

import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  CircleDollarSign,
  Headphones,
  ShieldAlert,
  UserRoundCheck,
  Users,
} from "lucide-react";
import type {
  AgentDashboardPayload,
  OperationsDashboardPayload,
  StaffDashboardPayload,
} from "./operations-types";
import { Metric, PanelHeader, StatusBadge, formatAmount, titleCase } from "./operations-ui";

export function OperationsOverview({
  dashboard,
}: {
  dashboard: OperationsDashboardPayload;
}) {
  if (dashboard.mode === "agent") {
    return <AgentOverview dashboard={dashboard} />;
  }

  return <StaffOverview dashboard={dashboard} />;
}

function StaffOverview({ dashboard }: { dashboard: StaffDashboardPayload }) {
  const summary = dashboard.summary;

  return (
    <section className="space-y-6">
      <PanelHeader
        title="Operations overview"
        description="Live business, trust, support, and processing indicators for the production platform."
      />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Active users"
          value={summary.activeUsers.toLocaleString()}
          detail={`${summary.users.toLocaleString()} total accounts`}
          tone="positive"
        />
        <Metric
          label="Active agents"
          value={summary.activeAgents.toLocaleString()}
          detail={`${summary.agents.toLocaleString()} registered agents`}
          tone="positive"
        />
        <Metric
          label="Today's operations"
          value={summary.todayOperations.toLocaleString()}
          detail={`${formatAmount(summary.todayAmountNotsip)} NotsipBooks`}
        />
        <Metric
          label="Cash processed"
          value={formatAmount(summary.todayCashRwf, "RWF")}
          detail={`${formatAmount(summary.todayCommissionNotsip)} commission`}
        />
      </div>

      <div className="grid border-y md:grid-cols-2 xl:grid-cols-4">
        <Indicator
          icon={BadgeCheck}
          label="Verification queue"
          value={summary.pendingVerification}
          detail="Pending applications"
        />
        <Indicator
          icon={ShieldAlert}
          label="Open reports"
          value={summary.openReports}
          detail="Awaiting moderation"
        />
        <Indicator
          icon={Headphones}
          label="Support workload"
          value={summary.openTickets}
          detail="Open or in progress"
        />
        <Indicator
          icon={AlertTriangle}
          label="Processing failures"
          value={summary.failedOutbox + summary.failedMedia}
          detail={`${summary.failedOutbox} queue, ${summary.failedMedia} media`}
          warning={summary.failedOutbox + summary.failedMedia > 0}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <OperationalNote
          icon={Users}
          title="Account operations"
          body="Use Users and Agents to manage access, status, verification, hierarchy, and role assignments."
        />
        <OperationalNote
          icon={CircleDollarSign}
          title="Financial operations"
          body="Cash operations, liquidity changes, reversals, and commissions are recorded as immutable ledger entries."
        />
        <OperationalNote
          icon={UserRoundCheck}
          title="Trust operations"
          body="Verification, reports, media review, and support activity are available according to assigned permissions."
        />
      </div>
    </section>
  );
}

function AgentOverview({ dashboard }: { dashboard: AgentDashboardPayload }) {
  const agent = dashboard.dashboard.agent;
  const cashIn = dashboard.dashboard.today.find((entry) => entry.type === "CASH_IN");
  const cashOut = dashboard.dashboard.today.find((entry) => entry.type === "CASH_OUT");

  return (
    <section className="space-y-6">
      <PanelHeader
        title={agent.shopName || agent.businessName}
        description={`${agent.agentCode} · ${titleCase(agent.tier)} agent account`}
        action={
          <div className="flex gap-2">
            <StatusBadge value={agent.status} />
            <StatusBadge value={agent.kycStatus} />
          </div>
        }
      />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Electronic float"
          value={formatAmount(agent.liquidity.floatBalanceNotsip)}
          detail="Available NotsipBooks"
          tone={Number(agent.liquidity.floatBalanceNotsip) > 0 ? "positive" : "warning"}
        />
        <Metric
          label="Cash available"
          value={formatAmount(agent.liquidity.cashBalanceRwf, "RWF")}
          detail="Recorded cash balance"
          tone={Number(agent.liquidity.cashBalanceRwf) > 0 ? "positive" : "warning"}
        />
        <Metric
          label="Pending commission"
          value={formatAmount(dashboard.dashboard.pendingCommissionNotsip)}
          detail="NotsipBooks"
        />
        <Metric
          label="Commission plan"
          value={agent.commissionPlan?.name ?? "Not assigned"}
          detail={
            agent.commissionPlan
              ? `${agent.commissionPlan.depositBps / 100}% deposit · ${agent.commissionPlan.withdrawalBps / 100}% withdrawal`
              : "Contact operations support"
          }
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TodayOperation
          icon={Banknote}
          label="Cash-in today"
          count={cashIn?.count ?? 0}
          amount={cashIn?.amountNotsip ?? "0"}
          cash={cashIn?.cashAmountRwf ?? "0"}
        />
        <TodayOperation
          icon={CircleDollarSign}
          label="Cash-out today"
          count={cashOut?.count ?? 0}
          amount={cashOut?.amountNotsip ?? "0"}
          cash={cashOut?.cashAmountRwf ?? "0"}
        />
      </div>
    </section>
  );
}

function Indicator({
  icon: Icon,
  label,
  value,
  detail,
  warning = false,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  detail: string;
  warning?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 border-b px-4 py-5 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
      <div className={warning ? "text-destructive" : "text-muted-foreground"}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-2xl font-semibold">{value.toLocaleString()}</div>
        <div className="text-xs text-muted-foreground">{detail}</div>
      </div>
    </div>
  );
}

function OperationalNote({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Users;
  title: string;
  body: string;
}) {
  return (
    <div className="flex gap-3 border-l-2 border-primary/60 bg-muted/30 p-4">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
      <div>
        <div className="font-medium">{title}</div>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

function TodayOperation({
  icon: Icon,
  label,
  count,
  amount,
  cash,
}: {
  icon: typeof Banknote;
  label: string;
  count: number;
  amount: string;
  cash: string;
}) {
  return (
    <div className="border p-5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Icon className="h-4 w-4 text-primary" />
        {label}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <Metric label="Count" value={count} />
        <Metric label="NotsipBooks" value={formatAmount(amount)} />
        <Metric label="Cash" value={formatAmount(cash, "RWF")} />
      </div>
    </div>
  );
}

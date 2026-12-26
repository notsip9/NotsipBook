"use client";

import {
  AlertTriangle,
  Bitcoin,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import type { OperationsAccess } from "./operations-types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Metric,
  PanelHeader,
  RefreshButton,
  formatAmount,
  formatDateTime,
} from "./operations-ui";
import { useOperationsResource } from "./use-operations-resource";

const permissions = {
  walletView: "operations.wallet.view",
  walletCashOut: "operations.wallet.cash_out",
  platformManage: "operations.platform.manage",
  moderationManage: "operations.moderation.manage",
} as const;

type RedemptionStatus = "QUEUED" | "PENDING_PAYOUT" | "PAID" | "REJECTED";
type AnchorStatus = "PENDING" | "ANCHORED" | "FAILED";

type NbRedemption = {
  id: string;
  userId: string;
  reference: string;
  status: RedemptionStatus;
  amountMinor: string;
  amount: string;
  feeMinor: string;
  fee: string;
  payoutRwf: string;
  payout: string;
  payoutMethod?: string | null;
  payoutDestination?: string | null;
  externalReference?: string | null;
  note?: string | null;
  processedById?: string | null;
  processedAt?: string | null;
  createdAt: string;
};

type MonetaryReport = {
  pegRwfPerNotsipbook: number;
  currency: "RWF";
  moneyInCirculation: { purchased: string; earned: string; staked: string; total: string };
  backing: { float: string; revenueReserve: string; total: string };
  coverage: { ratio: number; fullyCovered: boolean; earnedCoverageMonths: number; shortfall: string };
  issuance: {
    earnedLifetime: string;
    redeemedLifetime: string;
    feesBurned: string;
    entitlementToday: string;
    policy: {
      currency: string;
      peg: number;
      coverageMonths: number;
      dailyIssuanceCap: string;
      perUserDailyCap: string;
      minStake: string;
      platformFeeBps: number;
      redemptionFeeBps: number;
    };
  };
  computedAt: string;
};

type AnchorSummary = {
  id: string;
  date: string;
  entryCount: number;
  root: string;
  algorithm: string;
  status: AnchorStatus;
  proofRef: string | null;
  proofAvailable: boolean;
  anchoredAt: string | null;
  failureNote: string | null;
  createdAt: string;
};

type ReserveFundingResponse = {
  reserve: {
    duplicate: boolean;
    addedMinor: string;
    added: string;
    revenueReserve: string;
    reference: string;
  };
};

type ProcessRedemptionAction = "APPROVE" | "MARK_PAID" | "REJECT";

const REDEMPTION_BADGE: Record<
  RedemptionStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className?: string }
> = {
  QUEUED: { label: "Queued", variant: "secondary" },
  PENDING_PAYOUT: {
    label: "Awaiting payout",
    variant: "outline",
    className: "border-amber-500/60 text-amber-700 dark:text-amber-400",
  },
  PAID: { label: "Paid", variant: "default" },
  REJECTED: { label: "Rejected", variant: "destructive" },
};

const ANCHOR_BADGE: Record<AnchorStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  ANCHORED: { label: "Anchored", variant: "default" },
  PENDING: { label: "Pending", variant: "secondary" },
  FAILED: { label: "Failed", variant: "destructive" },
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function NbTreasuryPanel({ access }: { access: OperationsAccess }) {
  const canProcess =
    access.permissions.includes(permissions.walletCashOut) ||
    access.permissions.includes(permissions.platformManage);
  const canReserve = access.permissions.includes(permissions.platformManage);
  const canAnchor =
    access.permissions.includes(permissions.platformManage) ||
    access.permissions.includes(permissions.walletCashOut);
  const canSlash =
    access.permissions.includes(permissions.platformManage) ||
    access.permissions.includes(permissions.moderationManage);

  const reportResource = useOperationsResource<{ money: MonetaryReport }>(
    "/nb/report",
    "Unable to load the treasury report.",
  );
  const redemptionsResource = useOperationsResource<{ redemptions: NbRedemption[] }>(
    "/nb/redemptions?scope=all&limit=100",
    "Unable to load redemption requests.",
  );
  const anchorsResource = useOperationsResource<{ anchors: AnchorSummary[] }>(
    "/nb/anchors?limit=8",
    "Unable to load recent anchors.",
  );
  const money = reportResource.data?.money ?? null;

  const [refreshing, setRefreshing] = useState(false);
  async function refreshAll() {
    setRefreshing(true);
    try {
      await Promise.all([
        reportResource.reload(),
        redemptionsResource.reload(),
        anchorsResource.reload(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  /* Redemptions ----------------------------------------------------------- */
  const [statusFilter, setStatusFilter] = useState<"ALL" | RedemptionStatus>("ALL");
  const redemptions = useMemo(
    () => redemptionsResource.data?.redemptions ?? [],
    [redemptionsResource.data],
  );
  const filteredRedemptions = useMemo(
    () => (statusFilter === "ALL" ? redemptions : redemptions.filter((row) => row.status === statusFilter)),
    [redemptions, statusFilter],
  );
  const openCount = redemptions.filter(
    (row) => row.status === "QUEUED" || row.status === "PENDING_PAYOUT",
  ).length;

  const [activeId, setActiveId] = useState<string | null>(null);
  const [externalReference, setExternalReference] = useState("");
  const [processingNote, setProcessingNote] = useState("");
  const [processingKey, setProcessingKey] = useState<string | null>(null);

  function toggleProcess(id: string) {
    if (activeId === id) {
      setActiveId(null);
      return;
    }
    setActiveId(id);
    setExternalReference("");
    setProcessingNote("");
  }

  async function submitRedemptionAction(row: NbRedemption, action: ProcessRedemptionAction) {
    const reference = externalReference.trim();
    const note = processingNote.trim();
    if (action === "MARK_PAID" && reference.length < 3) {
      toast.error("Enter the bank or mobile money payout reference before marking this paid.");
      return;
    }
    if (action === "REJECT" && note.length < 3) {
      toast.error("Add a short note explaining why this queued request is being rejected.");
      return;
    }

    setProcessingKey(`${row.id}:${action}`);
    try {
      await apiFetch<{ redemption: NbRedemption }>(
        `/nb/redemptions/${encodeURIComponent(row.id)}/process`,
        {
          method: "POST",
          body: {
            action,
            externalReference: reference || undefined,
            note: note || undefined,
          },
        },
      );
      toast.success(
        action === "APPROVE"
          ? `Approved ${row.reference} for payout.`
          : action === "MARK_PAID"
            ? `Marked ${row.reference} as paid (${reference}).`
            : `Rejected ${row.reference}; no money moved.`,
      );
      setActiveId(null);
      setExternalReference("");
      setProcessingNote("");
      await Promise.all([redemptionsResource.reload(), reportResource.reload()]);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to process this redemption."));
    } finally {
      setProcessingKey(null);
    }
  }

  /* Reserve funding ------------------------------------------------------- */
  const [reserveAmount, setReserveAmount] = useState("");
  const [reserveReference, setReserveReference] = useState("");
  const [reserveNote, setReserveNote] = useState("");
  const [reserveSubmitting, setReserveSubmitting] = useState(false);

  async function submitReserve(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = reserveAmount.trim();
    const reference = reserveReference.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      toast.error("Enter a positive RWF amount with at most 2 decimal places.");
      return;
    }
    if (reference.length < 3) {
      toast.error("Enter a funding reference (at least 3 characters).");
      return;
    }

    setReserveSubmitting(true);
    try {
      const result = await apiFetch<ReserveFundingResponse>("/nb/reserve", {
        method: "POST",
        body: {
          amountRwf: amount,
          reference,
          note: reserveNote.trim() || undefined,
        },
      });
      if (result.reserve.duplicate) {
        toast.info(
          `Reference ${result.reserve.reference} was already recorded. Reserve unchanged at ${formatAmount(result.reserve.revenueReserve)} RWF.`,
        );
      } else {
        toast.success(
          `Moved ${formatAmount(result.reserve.added)} RWF into the revenue reserve. New reserve: ${formatAmount(result.reserve.revenueReserve)} RWF.`,
        );
      }
      setReserveAmount("");
      setReserveReference("");
      setReserveNote("");
      await reportResource.reload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to fund the revenue reserve."));
    } finally {
      setReserveSubmitting(false);
    }
  }

  /* Daily anchor ---------------------------------------------------------- */
  const [anchorSubmitting, setAnchorSubmitting] = useState(false);

  async function handleAnchorNow() {
    setAnchorSubmitting(true);
    try {
      const result = await apiFetch<{ anchor: AnchorSummary }>("/nb/anchor", {
        method: "POST",
        body: {},
      });
      const anchor = result.anchor;
      if (anchor.status === "ANCHORED") {
        toast.success(
          `Anchored ${anchor.date} (${anchor.entryCount} earning events) with OpenTimestamps.`,
        );
      } else if (anchor.status === "FAILED") {
        toast.error(
          `Manifest saved for ${anchor.date}, but timestamping failed${anchor.failureNote ? `: ${anchor.failureNote}` : "."}`,
        );
      } else {
        toast.info(`Manifest saved for ${anchor.date}; timestamping is pending.`);
      }
      await Promise.all([anchorsResource.reload(), reportResource.reload()]);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to run the daily anchor."));
    } finally {
      setAnchorSubmitting(false);
    }
  }

  /* Stake slash ----------------------------------------------------------- */
  const [slashUserId, setSlashUserId] = useState("");
  const [slashReason, setSlashReason] = useState("");
  const [slashDialogOpen, setSlashDialogOpen] = useState(false);
  const [slashSubmitting, setSlashSubmitting] = useState(false);

  function requestSlash(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const userId = slashUserId.trim();
    const reason = slashReason.trim();
    if (!UUID_PATTERN.test(userId)) {
      toast.error("Enter the user's UUID (visible in the Users panel).");
      return;
    }
    if (reason.length < 5) {
      toast.error("Give a clear reason for the slash (at least 5 characters).");
      return;
    }
    setSlashDialogOpen(true);
  }

  async function confirmSlash() {
    setSlashSubmitting(true);
    try {
      const result = await apiFetch<{
        stake: { staked: string; status: string; balance: string; slashed: string; reason: string };
      }>("/nb/stake/slash", {
        method: "POST",
        body: {
          userId: slashUserId.trim(),
          reason: slashReason.trim(),
        },
      });
      toast.success(
        `Slashed ${formatAmount(result.stake.slashed)} NB of locked stake for proven fraud.`,
      );
      setSlashUserId("");
      setSlashReason("");
      setSlashDialogOpen(false);
      await reportResource.reload();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to slash the stake."));
    } finally {
      setSlashSubmitting(false);
    }
  }

  return (
    <section className="space-y-6">
      <PanelHeader
        title="NB treasury & redemptions"
        description="Monitor e-money backing, allocate realized revenue into the reserve, process queued redemptions, and stamp the daily Merkle anchor."
        action={<RefreshButton loading={refreshing} onClick={() => void refreshAll()} />}
      />

      {/* Treasury overview ------------------------------------------------ */}
      {reportResource.error && !reportResource.data ? (
        <ErrorState message={reportResource.error} onRetry={() => void reportResource.reload()} />
      ) : reportResource.loading && !reportResource.data ? (
        <LoadingState label="Loading treasury report" />
      ) : money ? (
        <div className="grid gap-4 border p-4 sm:grid-cols-2 xl:grid-cols-5">
          <Metric
            label="Fixed peg"
            value={`1 NB = ${money.pegRwfPerNotsipbook} RWF`}
            detail={`Snapshot ${formatDateTime(money.computedAt)}`}
          />
          <Metric
            label="Money in circulation"
            value={`${formatAmount(money.moneyInCirculation.total)} NB`}
            detail={`${formatAmount(money.moneyInCirculation.purchased)} purchased · ${formatAmount(money.moneyInCirculation.earned)} earned · ${formatAmount(money.moneyInCirculation.staked)} staked`}
          />
          <Metric
            label="Total backing"
            value={`${formatAmount(money.backing.total)} RWF`}
            detail={`${formatAmount(money.backing.float)} float + ${formatAmount(money.backing.revenueReserve)} reserve`}
          />
          <Metric
            label="Coverage ratio"
            value={`${(money.coverage.ratio * 100).toFixed(2)}%`}
            detail={
              money.coverage.fullyCovered
                ? "Fully covered by backing"
                : `Shortfall ${formatAmount(money.coverage.shortfall)} RWF`
            }
            tone={money.coverage.fullyCovered ? "positive" : "critical"}
          />
          <Metric
            label="Earned vs revenue"
            value={`${money.coverage.earnedCoverageMonths.toFixed(2)} mo`}
            detail={`Cap ${money.issuance.policy.coverageMonths} mo · daily cap ${formatAmount(money.issuance.policy.dailyIssuanceCap)} NB`}
            tone={
              money.coverage.earnedCoverageMonths <= money.issuance.policy.coverageMonths
                ? "positive"
                : "warning"
            }
          />
        </div>
      ) : null}

      {/* Redemptions ------------------------------------------------------ */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-base font-semibold">
              Redemption requests
              {openCount > 0 ? (
                <Badge variant="secondary" className="ml-2 align-middle">
                  {openCount} open
                </Badge>
              ) : null}
            </h3>
            <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">
              Approve a queued request once the backing buckets can cover it, send the francs, then record the payout
              reference to mark it paid. Rejecting a queued request moves no money.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as "ALL" | RedemptionStatus)}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All requests</SelectItem>
                <SelectItem value="QUEUED">Queued</SelectItem>
                <SelectItem value="PENDING_PAYOUT">Awaiting payout</SelectItem>
                <SelectItem value="PAID">Paid</SelectItem>
                <SelectItem value="REJECTED">Rejected</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void redemptionsResource.reload()}
              disabled={redemptionsResource.loading}
            >
              <RefreshCw
                className={redemptionsResource.loading ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              />
              Refresh
            </Button>
          </div>
        </div>

        {redemptionsResource.loading && !redemptionsResource.data ? (
          <LoadingState label="Loading redemption requests" />
        ) : redemptionsResource.error && !redemptionsResource.data ? (
          <ErrorState
            message={redemptionsResource.error}
            onRetry={() => void redemptionsResource.reload()}
          />
        ) : filteredRedemptions.length === 0 ? (
          <EmptyState
            title="No redemption requests"
            description={
              statusFilter === "ALL"
                ? "User redemption requests will appear here as soon as they are submitted."
                : `No ${REDEMPTION_BADGE[statusFilter].label.toLowerCase()} requests right now.`
            }
          />
        ) : (
          <div className="overflow-x-auto border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Payout</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRedemptions.map((row) => {
                  const badge = REDEMPTION_BADGE[row.status];
                  const actionable = row.status === "QUEUED" || row.status === "PENDING_PAYOUT";
                  const isActive = activeId === row.id;
                  const busyApprove = processingKey === `${row.id}:APPROVE`;
                  const busyPaid = processingKey === `${row.id}:MARK_PAID`;
                  const busyReject = processingKey === `${row.id}:REJECT`;
                  return (
                    <Fragment key={row.id}>
                      <TableRow>
                        <TableCell className="align-top">
                          <div className="font-mono text-xs">{row.reference}</div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {formatDateTime(row.createdAt)}
                          </div>
                          {row.payoutMethod || row.payoutDestination ? (
                            <div className="mt-1 max-w-56 text-xs text-muted-foreground">
                              {[row.payoutMethod, row.payoutDestination].filter(Boolean).join(" · ")}
                            </div>
                          ) : null}
                          {row.note ? (
                            <div className="mt-1 max-w-56 truncate text-xs text-muted-foreground" title={row.note}>
                              Note: {row.note}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="max-w-44 break-all font-mono text-[11px] text-muted-foreground" title={row.userId}>
                            {row.userId}
                          </div>
                        </TableCell>
                        <TableCell className="align-top text-right tabular-nums">
                          <div className="font-medium">{formatAmount(row.amount)} NB</div>
                          <div className="text-xs text-muted-foreground">
                            Fee {formatAmount(row.fee)} RWF
                          </div>
                        </TableCell>
                        <TableCell className="align-top text-right tabular-nums font-medium">
                          {formatAmount(row.payoutRwf)} RWF
                        </TableCell>
                        <TableCell className="align-top">
                          <Badge variant={badge.variant} className={badge.className}>
                            {badge.label}
                          </Badge>
                          {row.externalReference ? (
                            <div className="mt-1 max-w-44 break-all font-mono text-[11px] text-muted-foreground">
                              {row.externalReference}
                            </div>
                          ) : null}
                          {row.processedAt ? (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {formatDateTime(row.processedAt)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="align-top text-right">
                          {actionable && canProcess ? (
                            <Button
                              type="button"
                              size="sm"
                              variant={isActive ? "secondary" : "outline"}
                              onClick={() => toggleProcess(row.id)}
                              disabled={processingKey !== null && isActive}
                            >
                              {isActive ? "Close" : "Process"}
                            </Button>
                          ) : actionable ? (
                            <span className="text-xs text-muted-foreground">View only</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                      {isActive && actionable && canProcess ? (
                        <TableRow>
                          <TableCell colSpan={6} className="bg-muted/20">
                            <div className="space-y-3 rounded-lg border bg-background p-3">
                              <p className="text-xs text-muted-foreground">
                                {row.status === "QUEUED"
                                  ? "Approving re-checks backing inside a serializable transaction: if the buckets are still short, the request stays queued and nothing moves."
                                  : `Send ${formatAmount(row.payoutRwf)} RWF to the payout destination first, then record the bank or mobile money reference to mark this paid.`}
                              </p>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                  <Label htmlFor={`nb-ext-${row.id}`}>
                                    {row.status === "PENDING_PAYOUT"
                                      ? "Payout reference (required to mark paid)"
                                      : "Payout reference (optional, stored on approval)"}
                                  </Label>
                                  <Input
                                    id={`nb-ext-${row.id}`}
                                    value={externalReference}
                                    onChange={(event) => setExternalReference(event.target.value)}
                                    placeholder="e.g. MOMO-20261225-00123"
                                    maxLength={120}
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label htmlFor={`nb-note-${row.id}`}>
                                    {row.status === "QUEUED"
                                      ? "Operations note (required to reject)"
                                      : "Operations note (optional)"}
                                  </Label>
                                  <Input
                                    id={`nb-note-${row.id}`}
                                    value={processingNote}
                                    onChange={(event) => setProcessingNote(event.target.value)}
                                    placeholder="Short audit note"
                                    maxLength={300}
                                  />
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {row.status === "QUEUED" ? (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => void submitRedemptionAction(row, "APPROVE")}
                                      disabled={processingKey !== null}
                                    >
                                      {busyApprove ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="h-4 w-4" />
                                      )}
                                      Approve for payout
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="destructive"
                                      onClick={() => void submitRedemptionAction(row, "REJECT")}
                                      disabled={processingKey !== null}
                                    >
                                      {busyReject ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                      ) : (
                                        <XCircle className="h-4 w-4" />
                                      )}
                                      Reject request
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => void submitRedemptionAction(row, "MARK_PAID")}
                                    disabled={processingKey !== null}
                                  >
                                    {busyPaid ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <FileCheck2 className="h-4 w-4" />
                                    )}
                                    Mark as paid
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setActiveId(null)}
                                  disabled={processingKey !== null}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* Treasury controls ------------------------------------------------ */}
      <section className="grid gap-6 xl:grid-cols-3">
        {canReserve ? (
          <form className="space-y-4 border p-4" onSubmit={(event) => void submitReserve(event)}>
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Landmark className="h-4 w-4 text-primary" />
                Fund revenue reserve
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Allocate realized revenue into the bucket that backs earned NB. Funding is idempotent on the reference
                and is a balance-sheet move, not revenue.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nb-reserve-amount">Amount (RWF)</Label>
              <Input
                id="nb-reserve-amount"
                inputMode="decimal"
                value={reserveAmount}
                onChange={(event) => setReserveAmount(event.target.value)}
                placeholder="e.g. 50000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nb-reserve-reference">Reference</Label>
              <Input
                id="nb-reserve-reference"
                value={reserveReference}
                onChange={(event) => setReserveReference(event.target.value)}
                placeholder="e.g. REV-2026-12-ALLOC-01"
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nb-reserve-note">Note (optional)</Label>
              <Input
                id="nb-reserve-note"
                value={reserveNote}
                onChange={(event) => setReserveNote(event.target.value)}
                placeholder="Internal allocation note"
                maxLength={200}
              />
            </div>
            <Button type="submit" className="w-full" disabled={reserveSubmitting}>
              {reserveSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Landmark className="h-4 w-4" />
              )}
              {reserveSubmitting ? "Funding reserve..." : "Move into reserve"}
            </Button>
          </form>
        ) : null}

        <div className="space-y-4 border p-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Bitcoin className="h-4 w-4 text-primary" />
              Daily Merkle anchor
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Yesterday&apos;s earning events are hashed into one Merkle root and stamped with OpenTimestamps. The hourly
              scheduler repeats this automatically; trigger a day manually if needed.
            </p>
          </div>
          {canAnchor ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => void handleAnchorNow()}
              disabled={anchorSubmitting}
            >
              {anchorSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Bitcoin className="h-4 w-4" />
              )}
              {anchorSubmitting ? "Anchoring yesterday..." : "Anchor yesterday now"}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              Your role can review anchors but not stamp them.
            </p>
          )}

          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Recent days
            </div>
            {anchorsResource.loading && !anchorsResource.data ? (
              <LoadingState label="Loading anchors" />
            ) : anchorsResource.error && !anchorsResource.data ? (
              <ErrorState
                message={anchorsResource.error}
                onRetry={() => void anchorsResource.reload()}
              />
            ) : !anchorsResource.data?.anchors.length ? (
              <p className="text-xs text-muted-foreground">No daily anchors have been stamped yet.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {anchorsResource.data.anchors.map((anchor) => {
                  const badge = ANCHOR_BADGE[anchor.status];
                  return (
                    <li
                      key={anchor.id}
                      className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="font-medium">
                          {anchor.date} · {anchor.entryCount} events
                        </div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground" title={anchor.root}>
                          {anchor.root.slice(0, 20)}…
                        </div>
                        {anchor.failureNote ? (
                          <div className="mt-0.5 text-[11px] text-destructive">{anchor.failureNote}</div>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {anchor.proofAvailable ? (
                          <span title="OpenTimestamps receipt saved">
                            <FileCheck2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          </span>
                        ) : null}
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <Link
            href="/solvency"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            View public solvency & anchor proofs
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        {canSlash ? (
          <form className="space-y-4 border border-destructive/30 p-4" onSubmit={requestSlash}>
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <ShieldAlert className="h-4 w-4 text-destructive" />
                Slash activation stake
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Burn the locked stake of an account with a proven-fraud finding. This is irreversible, is not a transfer,
                and is recorded in the audit log with your account as the actor.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nb-slash-user">User ID (UUID)</Label>
              <Input
                id="nb-slash-user"
                value={slashUserId}
                onChange={(event) => setSlashUserId(event.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                maxLength={36}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nb-slash-reason">Proven-fraud finding</Label>
              <Textarea
                id="nb-slash-reason"
                value={slashReason}
                onChange={(event) => setSlashReason(event.target.value)}
                placeholder="Reference the verified fraud case and evidence."
                rows={3}
                maxLength={300}
              />
            </div>
            <Button type="submit" variant="destructive" className="w-full" disabled={slashSubmitting}>
              <ShieldAlert className="h-4 w-4" />
              Review slash
            </Button>
          </form>
        ) : null}
      </section>

      <Dialog
        open={slashDialogOpen}
        onOpenChange={(open) => {
          if (!slashSubmitting) {
            setSlashDialogOpen(open);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Confirm stake slash
            </DialogTitle>
            <DialogDescription>
              This permanently burns the user&apos;s locked activation stake. It cannot be undone or refunded.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
            <div>
              <span className="text-muted-foreground">User:</span>{" "}
              <span className="break-all font-mono text-xs">{slashUserId}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Reason:</span> {slashReason}
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSlashDialogOpen(false)}
              disabled={slashSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void confirmSlash()}
              disabled={slashSubmitting}
            >
              {slashSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}
              {slashSubmitting ? "Slashing stake..." : "Slash stake"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

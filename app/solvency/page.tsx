"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Bitcoin,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Layers,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { cn } from "@/lib/utils";

type MonetaryReport = {
  pegRwfPerNotsipbook: number;
  currency: "RWF";
  moneyInCirculation: {
    purchased: string;
    earned: string;
    staked: string;
    total: string;
  };
  backing: {
    float: string;
    revenueReserve: string;
    total: string;
  };
  coverage: {
    ratio: number;
    fullyCovered: boolean;
    earnedCoverageMonths: number;
    shortfall: string;
  };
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
  fees?: {
    schedule: Array<{ min: string; max: string; fee: string }>;
    minSend: string;
    maxSend: string;
    senderPaysFeeOnTop: boolean;
    allocation: {
      totalFees: string;
      ops: string;
      community: string;
      owner: string;
      gameBankroll: string;
      bps: { ops: number; community: number; owner: number; gameBankroll: number };
    };
  };
  mining?: {
    dayIndex: number;
    baseReward: string;
    rewardCap: string;
    poolRemaining: string;
    formula: string;
    decayPerDay: string;
    minReward: string;
    maxReward: string;
    perUserDailyCap: string;
  };
  stressTests?: Array<{
    key: string;
    label: string;
    description: string;
    assets: string;
    liabilities: string;
    coverageRatio: number;
    fullyCovered: boolean;
    shortfall: string;
    earnedCoverageMonths: number;
    policyBreach: boolean;
  }>;
  computedAt: string;
};

type AnchorStatus = "PENDING" | "ANCHORED" | "FAILED";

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

type AnchorProof = {
  mediaType: string;
  calendar: string | null;
  base64: string;
  rootFileBase64: string;
  verify: string;
};

type AnchorDetail = AnchorSummary & { proof?: AnchorProof | null };

type AnchorsPayload = { anchors: AnchorSummary[] };
type ReportPayload = { money: MonetaryReport };
type AnchorDetailPayload = { anchor: AnchorDetail };

const BANKING_RULES = [
  {
    icon: Banknote,
    title: "Purchased NB is cash-backed",
    body: "Every notsipbook bought with francs is a stored-value claim held 1:1 against the cash float. The peg is a fixed policy: 1 NB = 1 RWF, never a floating price.",
  },
  {
    icon: Sparkles,
    title: "Earned NB is revenue-backed",
    body: "Work rewards are issued only against realized platform revenue, capped at 6× trailing 30-day revenue. When coverage headroom runs low, rewards scale down — the peg never moves.",
  },
  {
    icon: Scale,
    title: "Solvency is public and rule-based",
    body: "Total backing (float + revenue reserve) must cover every outstanding notsipbook, staked or spendable. This page reads the live treasury report directly from the ledger.",
  },
];

const VERIFY_STEPS = [
  "Download the day's 32-byte Merkle root file and its .ots receipt below.",
  "Run `ots verify` with the receipt beside the root file (OpenTimestamps client).",
  "The calendar upgrades pending receipts into Bitcoin block attestations over time — a single root proves every earning event that day.",
];

function formatNb(value: string | number) {
  const text = String(value ?? "0").trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return text;
  const [, sign, whole, fraction] = match;
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${sign}${grouped}.${fraction}` : `${sign}${grouped}`;
}

function formatBps(bps: number) {
  const percent = bps / 100;
  return `${Number.isInteger(percent) ? percent : Number(percent.toFixed(3))}%`;
}

function formatWhen(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function downloadBase64(filename: string, base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied.`);
  } catch {
    toast.error("Unable to copy to the clipboard.");
  }
}

const ANCHOR_STATUS_META: Record<
  AnchorStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: typeof CheckCircle2 }
> = {
  ANCHORED: { label: "Anchored", variant: "default", icon: CheckCircle2 },
  PENDING: { label: "Pending calendar", variant: "secondary", icon: Clock },
  FAILED: { label: "Anchor failed", variant: "destructive", icon: XCircle },
};

export default function SolvencyPage() {
  const [report, setReport] = useState<MonetaryReport | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);

  const [anchors, setAnchors] = useState<AnchorSummary[]>([]);
  const [anchorsLoading, setAnchorsLoading] = useState(true);
  const [anchorsError, setAnchorsError] = useState<string | null>(null);

  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [proofs, setProofs] = useState<Record<string, AnchorDetail>>({});
  const [proofLoadingDate, setProofLoadingDate] = useState<string | null>(null);
  const [proofErrorByDate, setProofErrorByDate] = useState<Record<string, string>>({});

  const loadReport = useCallback(async (showSpinner = true) => {
    if (showSpinner) setReportLoading(true);
    try {
      const payload = await apiFetch<ReportPayload>("/nb/report", {}, { retryOnUnauthorized: false });
      setReport(payload.money);
      setReportError(null);
      return true;
    } catch (error) {
      const message = getUserFacingErrorMessage(error, "Unable to load the live treasury report.");
      setReportError(message);
      return false;
    } finally {
      setReportLoading(false);
    }
  }, []);

  const loadAnchors = useCallback(async (showSpinner = true) => {
    if (showSpinner) setAnchorsLoading(true);
    try {
      const payload = await apiFetch<AnchorsPayload>(
        "/nb/anchors?limit=30",
        {},
        { retryOnUnauthorized: false },
      );
      setAnchors(Array.isArray(payload.anchors) ? payload.anchors : []);
      setAnchorsError(null);
      return true;
    } catch (error) {
      const message = getUserFacingErrorMessage(error, "Unable to load daily Merkle anchors.");
      setAnchorsError(message);
      return false;
    } finally {
      setAnchorsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadReport(), loadAnchors()]);
  }, [loadReport, loadAnchors]);

  async function handleRefresh() {
    const [reportOk, anchorsOk] = await Promise.all([loadReport(false), loadAnchors(false)]);
    if (reportOk && anchorsOk) {
      toast.success("Solvency data refreshed.");
    } else {
      toast.error("Some live data could not be refreshed.");
    }
  }

  async function toggleProof(date: string) {
    if (expandedDate === date) {
      setExpandedDate(null);
      return;
    }
    setExpandedDate(date);
    if (proofs[date]) {
      return;
    }
    setProofLoadingDate(date);
    setProofErrorByDate((current) => {
      const next = { ...current };
      delete next[date];
      return next;
    });
    try {
      const payload = await apiFetch<AnchorDetailPayload>(
        `/nb/anchors/${encodeURIComponent(date)}`,
        {},
        { retryOnUnauthorized: false },
      );
      setProofs((current) => ({ ...current, [date]: payload.anchor }));
    } catch (error) {
      const message = getUserFacingErrorMessage(error, "Unable to load the proof for this day.");
      setProofErrorByDate((current) => ({ ...current, [date]: message }));
    } finally {
      setProofLoadingDate((current) => (current === date ? null : current));
    }
  }

  const initialLoading = (reportLoading && !report) || (anchorsLoading && anchors.length === 0 && !anchorsError);
  const covered = report?.coverage.fullyCovered ?? false;
  const policy = report?.issuance.policy;

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/welcome" className="flex items-center gap-3">
            <Image src="/icon.svg" alt="" width={36} height={36} className="size-9 rounded-md" />
            <span className="font-bold">NotsipBook Solvency</span>
          </Link>
          <Button asChild variant="ghost" className="ml-auto">
            <Link href="/welcome">
              <ArrowLeft />
              Product site
            </Link>
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero */}
        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="gap-1.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Public transparency
              </Badge>
              {report ? (
                <Badge
                  variant={covered ? "default" : "destructive"}
                  className={cn("gap-1.5", covered && "bg-emerald-600 text-white dark:bg-emerald-600")}
                >
                  {covered ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                  {covered ? "Fully covered" : "Coverage shortfall"}
                </Badge>
              ) : null}
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Every notsipbook is backed by real francs.
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-base">
              NotsipBook runs a custodial e-money wallet: <strong>1 NB = 1 RWF</strong>, always. There is no token contract,
              no speculative market, and no floating price. Purchases sit 1:1 against cash float; work rewards are issued
              only against realized platform revenue. Every UTC day&apos;s earning ledger is rolled into a Merkle root and
              timestamped through OpenTimestamps on Bitcoin.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">
                  Fixed peg
                </div>
                <div className="mt-1 text-3xl font-bold tracking-tight">
                  1 NB = {report?.pegRwfPerNotsipbook ?? 1} RWF
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 p-2 text-emerald-600 dark:border-zinc-700 dark:text-emerald-400">
                <Landmark className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Fixed by policy, not by market makers. Redemptions pay whole francs at the peg, net of a 0.5% fee retained in
              the revenue reserve.
            </p>
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <span>
                {report?.computedAt ? `Ledger snapshot ${formatWhen(report.computedAt)}` : "Loading ledger snapshot..."}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleRefresh()}
                disabled={reportLoading || anchorsLoading}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", (reportLoading || anchorsLoading) && "animate-spin")} />
                Refresh
              </Button>
            </div>
          </div>
        </section>

        {initialLoading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-zinc-200 bg-white px-4 py-16 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Reading the live ledger report...
          </div>
        ) : (
          <>
            {reportError ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {reportError}
                </div>
                <Button size="sm" variant="outline" onClick={() => void loadReport()}>
                  Try again
                </Button>
              </div>
            ) : null}

            {report ? (
              <>
                {/* Headline stats */}
                <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard
                    icon={<Coins className="h-4 w-4" />}
                    label="Money in circulation"
                    value={`${formatNb(report.moneyInCirculation.total)} NB`}
                    hint={`${formatNb(report.moneyInCirculation.purchased)} purchased · ${formatNb(report.moneyInCirculation.earned)} earned · ${formatNb(report.moneyInCirculation.staked)} staked`}
                  />
                  <StatCard
                    icon={<Landmark className="h-4 w-4" />}
                    label="Total backing"
                    value={`${formatNb(report.backing.total)} RWF`}
                    hint={`${formatNb(report.backing.float)} cash float · ${formatNb(report.backing.revenueReserve)} revenue reserve`}
                  />
                  <StatCard
                    icon={<Scale className="h-4 w-4" />}
                    label="Coverage ratio"
                    value={`${(report.coverage.ratio * 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`}
                    hint={
                      report.coverage.fullyCovered
                        ? "Backing covers 100% of outstanding NB, staked included."
                        : `Shortfall: ${formatNb(report.coverage.shortfall)} RWF`
                    }
                    tone={report.coverage.fullyCovered ? "good" : "bad"}
                  />
                  <StatCard
                    icon={<Layers className="h-4 w-4" />}
                    label="Earned vs revenue"
                    value={`${report.coverage.earnedCoverageMonths.toFixed(2)} mo`}
                    hint={`Earned outstanding equals this many months of trailing 30-day realized revenue (policy cap ${policy?.coverageMonths ?? 6} mo).`}
                  />
                </section>

                {/* Backing + Policy */}
                <section className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Backing breakdown
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Two strictly separated buckets: customer cash backs purchased NB, and realized revenue backs earned NB.
                    </p>

                    <dl className="mt-4 space-y-3 text-sm">
                      <BackingRow
                        label="Cash float"
                        description="Held 1:1 against purchased outstanding NB"
                        value={`${formatNb(report.backing.float)} RWF`}
                      />
                      <BackingRow
                        label="Revenue reserve"
                        description="Retained fees and realized revenue backing earned NB"
                        value={`${formatNb(report.backing.revenueReserve)} RWF`}
                      />
                      <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                        <dt className="font-semibold">Total backing</dt>
                        <dd className="font-bold tabular-nums">{formatNb(report.backing.total)} RWF</dd>
                      </div>
                    </dl>

                    <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                      <MiniStat label="Purchased outstanding" value={`${formatNb(report.moneyInCirculation.purchased)} NB`} />
                      <MiniStat label="Earned outstanding" value={`${formatNb(report.moneyInCirculation.earned)} NB`} />
                      <MiniStat label="Staked (user-owned)" value={`${formatNb(report.moneyInCirculation.staked)} NB`} />
                      <MiniStat
                        label="Shortfall"
                        value={`${formatNb(report.coverage.shortfall)} RWF`}
                        tone={Number(report.coverage.shortfall) > 0 ? "bad" : "good"}
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <FileText className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Pilot monetary policy
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-300">
                      Hard caps enforced in the ledger. Changing them is a policy decision, not a market reaction.
                    </p>

                    <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                      <PolicyRow
                        label="Coverage cap"
                        value={`${fmtPolicy(report.issuance.policy.coverageMonths)} × 30-day revenue`}
                        hint="Earned outstanding may never exceed this."
                      />
                      <PolicyRow
                        label="Daily issuance cap"
                        value={`${formatNb(report.issuance.policy.dailyIssuanceCap)} NB`}
                        hint={`Available today: ${formatNb(report.issuance.entitlementToday)} NB`}
                      />
                      <PolicyRow
                        label="Per-user daily cap"
                        value={`${formatNb(report.issuance.policy.perUserDailyCap)} NB`}
                        hint="Maximum earned NB a person can receive per day."
                      />
                      <PolicyRow
                        label="Minimum activation stake"
                        value={`${formatNb(report.issuance.policy.minStake)} NB`}
                        hint="Locked from earned NB only."
                      />
                      <PolicyRow
                        label="Merchant settlement fee"
                        value={formatBps(report.issuance.policy.platformFeeBps)}
                        hint="Burned on settlement."
                      />
                      <PolicyRow
                        label="Redemption fee"
                        value={formatBps(report.issuance.policy.redemptionFeeBps)}
                        hint="Retained in the revenue reserve."
                      />
                    </dl>

                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-zinc-200 pt-4 text-xs dark:border-zinc-800">
                      <MiniStat label="Earned lifetime" value={`${formatNb(report.issuance.earnedLifetime)} NB`} />
                      <MiniStat label="Redeemed lifetime" value={`${formatNb(report.issuance.redeemedLifetime)} NB`} />
                      <MiniStat label="Fees burned" value={`${formatNb(report.issuance.feesBurned)} NB`} />
                    </div>
                  </div>
                </section>

                {/* Fees, mining and public stress tests */}
                <section className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Coins className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Published transfer fees
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Fixed sender-paid bands priced in NB at half of MTN Rwanda&apos;s published RWF transfer bands. The
                      recipient receives 100% of the amount.
                    </p>
                    {report.fees ? (
                      <>
                        <div className="mt-4 space-y-1.5">
                          {report.fees.schedule.map((tier) => (
                            <div
                              key={`${tier.min}-${tier.max}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800"
                            >
                              <span className="text-zinc-500 dark:text-zinc-400">
                                {formatNb(tier.min)}–{formatNb(tier.max)} NB
                              </span>
                              <span className="font-semibold tabular-nums">{formatNb(tier.fee)} NB fee</span>
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Send range {formatNb(report.fees.minSend)}–{formatNb(report.fees.maxSend)} NB; sender pays the fee
                          on top.
                        </p>
                        <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold">Realized transfer fees</span>
                            <span className="font-bold tabular-nums">{formatNb(report.fees.allocation.totalFees)} NB</span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                            <MiniStat
                              label={`Operations · ${formatBps(report.fees.allocation.bps.ops)}`}
                              value={`${formatNb(report.fees.allocation.ops)} NB`}
                            />
                            <MiniStat
                              label={`Community · ${formatBps(report.fees.allocation.bps.community)}`}
                              value={`${formatNb(report.fees.allocation.community)} NB`}
                            />
                            <MiniStat
                              label={`Owner · ${formatBps(report.fees.allocation.bps.owner)}`}
                              value={`${formatNb(report.fees.allocation.owner)} NB`}
                            />
                            <MiniStat
                              label={`Game bankroll · ${formatBps(report.fees.allocation.bps.gameBankroll)}`}
                              value={`${formatNb(report.fees.allocation.gameBankroll)} NB`}
                            />
                          </div>
                          <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                            Every fee is retired from circulation, recorded as realized revenue, and split by this published
                            rule. Purchased-NB fees move matching cash from float into the revenue reserve, keeping float equal
                            to purchased outstanding.
                          </p>
                        </div>
                      </>
                    ) : (
                      <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">Fee schedule is loading from a previous report version.</p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Useful-work mining
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      NotsipBooks are mined by verified useful work, not proof-of-work hashing. The schedule declines toward a
                      1 NB floor and is always bounded by the work pool and monetary policy.
                    </p>
                    {report.mining ? (
                      <>
                        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                          <PolicyRow
                            label="Formula"
                            value="min(25, pool, max(1, 8 − day × 0.08))"
                            hint={`Day ${report.mining.dayIndex} · decays ${formatNb(report.mining.decayPerDay)} NB/day`}
                          />
                          <PolicyRow
                            label="Current reward cap"
                            value={`${formatNb(report.mining.rewardCap)} NB`}
                            hint={`Base ${formatNb(report.mining.baseReward)} NB · floor ${formatNb(report.mining.minReward)} NB`}
                          />
                          <PolicyRow
                            label="Work pool remaining"
                            value={`${formatNb(report.mining.poolRemaining)} NB`}
                            hint="Rewards stop when this pool is exhausted."
                          />
                          <PolicyRow
                            label="Hard limits"
                            value={`${formatNb(report.mining.perUserDailyCap)} NB/day`}
                            hint={`Per member; also capped at ${formatNb(report.mining.maxReward)} NB per reward and platform daily issuance.`}
                          />
                        </dl>
                        <p className="mt-3 text-[11px] text-zinc-500 dark:text-zinc-400">{report.mining.formula}</p>
                      </>
                    ) : (
                      <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">Mining schedule is loading from a previous report version.</p>
                    )}
                  </div>
                </section>

                {report.stressTests && report.stressTests.length > 0 ? (
                  <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <Scale className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          Public stress tests
                        </div>
                        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                          Deterministic accounting scenarios on the live ledger — not forecasts. They show exactly where a
                          shortfall or policy breach would appear if backing or revenue moved against the platform.
                        </p>
                      </div>
                      <Badge variant="outline">What-if scenarios</Badge>
                    </div>
                    <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {report.stressTests.map((scenario) => (
                        <div
                          key={scenario.key}
                          className="rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-sm font-semibold">{scenario.label}</div>
                            <Badge
                              variant="outline"
                              className={cn(
                                "gap-1",
                                scenario.fullyCovered
                                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : "border-destructive/40 bg-destructive/10 text-destructive",
                              )}
                            >
                              {scenario.fullyCovered ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <AlertTriangle className="h-3 w-3" />
                              )}
                              {(scenario.coverageRatio * 100).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                              %
                            </Badge>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                            {scenario.description}
                          </p>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <div className="uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Assets</div>
                              <div className="font-semibold tabular-nums">{formatNb(scenario.assets)} RWF</div>
                            </div>
                            <div>
                              <div className="uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Liabilities</div>
                              <div className="font-semibold tabular-nums">{formatNb(scenario.liabilities)} RWF</div>
                            </div>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {Number(scenario.shortfall) > 0 ? (
                              <Badge variant="destructive">Shortfall {formatNb(scenario.shortfall)} RWF</Badge>
                            ) : (
                              <Badge variant="secondary">No shortfall</Badge>
                            )}
                            {scenario.policyBreach ? (
                              <Badge variant="destructive">Revenue-cap breach</Badge>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* Rules */}
                <section className="grid gap-4 md:grid-cols-3">
                  {BANKING_RULES.map((rule) => (
                    <div
                      key={rule.title}
                      className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        <rule.icon className="h-4 w-4" />
                      </div>
                      <h2 className="mt-3 text-sm font-semibold">{rule.title}</h2>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{rule.body}</p>
                    </div>
                  ))}
                </section>
              </>
            ) : null}

            {/* Anchors */}
            <section className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Bitcoin className="h-4 w-4 text-amber-500" />
                    Daily Merkle anchors
                  </div>
                  <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Each UTC day&apos;s earning events hash into one Merkle root, which is submitted to{" "}
                    <a
                      href="https://opentimestamps.org"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      OpenTimestamps
                      <ExternalLink className="h-3 w-3" />
                    </a>{" "}
                    calendars for Bitcoin timestamping. No login is needed to download and verify a receipt.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void loadAnchors()}
                  disabled={anchorsLoading}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", anchorsLoading && "animate-spin")} />
                  Refresh anchors
                </Button>
              </div>

              <div className="px-5 py-4">
                {anchorsError ? (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      {anchorsError}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void loadAnchors()}>
                      Try again
                    </Button>
                  </div>
                ) : null}

                {anchorsLoading && anchors.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500 dark:text-zinc-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading daily anchors...
                  </div>
                ) : anchors.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                    No daily anchors have been stamped yet. The scheduler anchors each completed UTC day automatically.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {anchors.map((anchor) => {
                      const meta = ANCHOR_STATUS_META[anchor.status] ?? ANCHOR_STATUS_META.PENDING;
                      const StatusIcon = meta.icon;
                      const isExpanded = expandedDate === anchor.date;
                      const detail = proofs[anchor.date];
                      const proof = detail?.proof ?? null;
                      const proofLoading = proofLoadingDate === anchor.date;
                      const proofError = proofErrorByDate[anchor.date];
                      return (
                        <div
                          key={anchor.id}
                          className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800"
                        >
                          <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold">{formatDay(anchor.date)}</span>
                                <Badge variant={meta.variant} className="gap-1">
                                  <StatusIcon className="h-3 w-3" />
                                  {meta.label}
                                </Badge>
                                {anchor.proofAvailable ? (
                                  <Badge variant="outline" className="gap-1">
                                    <FileText className="h-3 w-3" />
                                    Receipt saved
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                {anchor.entryCount} earning {anchor.entryCount === 1 ? "event" : "events"}
                                {anchor.anchoredAt ? ` · anchored ${formatWhen(anchor.anchoredAt)}` : ""}
                                {anchor.algorithm ? ` · ${anchor.algorithm}` : ""}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <code className="block max-w-full truncate rounded bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                                  {anchor.root}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => void copyText(anchor.root, "Merkle root")}
                                  className="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                                  title="Copy Merkle root"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  <span className="sr-only">Copy Merkle root for {anchor.date}</span>
                                </button>
                              </div>
                              {anchor.failureNote ? (
                                <div className="text-xs text-destructive">{anchor.failureNote}</div>
                              ) : null}
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="shrink-0"
                              onClick={() => void toggleProof(anchor.date)}
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? "Hide proof" : anchor.proofAvailable || anchor.status === "ANCHORED" ? "View proof" : "Inspect day"}
                            </Button>
                          </div>

                          {isExpanded ? (
                            <div className="border-t border-zinc-200 bg-zinc-50/70 px-4 py-4 text-xs dark:border-zinc-800 dark:bg-zinc-950/40">
                              {proofLoading ? (
                                <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  Loading {anchor.date} proof...
                                </div>
                              ) : proofError ? (
                                <div className="flex items-center gap-2 text-destructive">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  {proofError}
                                </div>
                              ) : proof ? (
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-zinc-600 dark:text-zinc-400">
                                    <span>
                                      Calendar:{" "}
                                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                        {proof.calendar ?? "unknown"}
                                      </span>
                                    </span>
                                    <span>
                                      Receipt type:{" "}
                                      <span className="font-mono text-[11px] text-zinc-900 dark:text-zinc-100">
                                        {proof.mediaType}
                                      </span>
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() =>
                                        downloadBase64(`notsipbooks-root-${anchor.date}.bin`, proof.rootFileBase64)
                                      }
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      Root file (.bin)
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        downloadBase64(`notsipbooks-root-${anchor.date}.bin.ots`, proof.base64)
                                      }
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      OpenTimestamps receipt (.ots)
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => void copyText(proof.base64, "Receipt base64")}
                                    >
                                      <Copy className="h-3.5 w-3.5" />
                                      Copy receipt
                                    </Button>
                                  </div>

                                  <p className="text-zinc-600 dark:text-zinc-400">{proof.verify}</p>

                                  <details className="rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                                    <summary className="cursor-pointer font-medium text-zinc-700 dark:text-zinc-300">
                                      Raw receipt base64
                                    </summary>
                                    <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                                      {proof.base64}
                                    </pre>
                                  </details>
                                </div>
                              ) : (
                                <div className="space-y-1.5 text-zinc-600 dark:text-zinc-400">
                                  <div>
                                    Status: <strong className="text-zinc-900 dark:text-zinc-100">{anchor.status}</strong>. This day&apos;s
                                    manifest exists as a Merkle root, but no OpenTimestamps receipt is stored for it yet.
                                  </div>
                                  {anchor.entryCount === 0 ? (
                                    <div>No earning events occurred on this UTC day, so there is nothing to timestamp.</div>
                                  ) : (
                                    <div>
                                      The anchor scheduler or operations can re-stamp this root. Check back shortly after the next
                                      hourly run.
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="border-t border-zinc-200 px-5 py-4 dark:border-zinc-800">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">
                  <LockKeyhole className="h-3.5 w-3.5" />
                  How to verify a receipt yourself
                </div>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {VERIFY_STEPS.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  The Merkle manifest is tamper-evidence only — not a token, not a consensus mechanism, and not an investment
                  product. Balances and backing come from the ledger report above.
                </p>
              </div>
            </section>
          </>
        )}

        <footer className="flex flex-col items-start justify-between gap-3 border-t border-zinc-200 pt-6 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            NotsipBook transparency report · 1 NB = 1 RWF · custodial e-money
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/manual" className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
              Manual
            </Link>
            <Link href="/login" className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
              Open wallet
            </Link>
            <Link href="/welcome" className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
              Product site
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  tone?: "good" | "bad";
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500 dark:text-zinc-400">{label}</div>
        <div
          className={cn(
            "rounded-lg border p-1.5 text-emerald-600 dark:text-emerald-400",
            tone === "bad"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-500/30 bg-emerald-500/10",
          )}
        >
          {icon}
        </div>
      </div>
      <div className="mt-3 text-2xl font-bold tabular-nums tracking-tight">{value}</div>
      <div className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">{hint}</div>
    </div>
  );
}

function BackingRow({
  label,
  description,
  value,
}: {
  label: string;
  description: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt>
        <div className="font-medium">{label}</div>
        <div className="text-xs text-zinc-500 dark:text-zinc-400">{description}</div>
      </dt>
      <dd className="shrink-0 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function PolicyRow({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 px-3 py-2.5 dark:border-zinc-800">
      <dt className="text-[11px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
      <dd className="mt-0.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">{hint}</dd>
    </div>
  );
}

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
}) {
  return (
    <div className="rounded-xl border border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <div className="text-[11px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</div>
      <div
        className={cn(
          "mt-0.5 text-sm font-semibold tabular-nums",
          tone === "bad" && "text-destructive",
          tone === "good" && "text-emerald-700 dark:text-emerald-400",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function fmtPolicy(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

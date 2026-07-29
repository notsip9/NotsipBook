"use client";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CircleDollarSign,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import type {
  AgentProfile,
  CommissionEntry,
  CommissionPlan,
  CustomerLookup,
  OperationsAccess,
  PaginationMeta,
  WalletOperation,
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

const permissions = {
  agentsView: "operations.agents.view",
  cashIn: "operations.wallet.cash_in",
  cashOut: "operations.wallet.cash_out",
  adjustLiquidity: "operations.wallet.adjust_liquidity",
  reverse: "operations.wallet.reverse",
  commissionsManage: "operations.commissions.manage",
};

export function CashOperationsPanel({
  access,
  onOperationComplete,
}: {
  access: OperationsAccess;
  onOperationComplete: () => void;
}) {
  const canCashIn = access.permissions.includes(permissions.cashIn);
  const canCashOut = access.permissions.includes(permissions.cashOut);
  const canAdjust = access.permissions.includes(permissions.adjustLiquidity);
  const isAgent = access.role === "AGENT";
  const agents = useOperationsResource<{ items: AgentProfile[]; meta: PaginationMeta }>(
    !isAgent && access.permissions.includes(permissions.agentsView)
      ? "/operations/agents?status=ACTIVE&limit=100"
      : null,
    "Unable to load agent accounts.",
  );
  const [operationType, setOperationType] = useState<"CASH_IN" | "CASH_OUT">(
    canCashIn ? "CASH_IN" : "CASH_OUT",
  );
  const [selectedAgentId, setSelectedAgentId] = useState(access.agent?.id ?? "");
  const [customerQuery, setCustomerQuery] = useState("");
  const deferredCustomerQuery = useDeferredValue(customerQuery);
  const [customerResults, setCustomerResults] = useState<CustomerLookup[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerLookup | null>(null);
  const [amountNotsip, setAmountNotsip] = useState("");
  const [cashAmountRwf, setCashAmountRwf] = useState("");
  const [externalReference, setExternalReference] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const clientRequestIdRef = useRef<string | null>(null);

  function resetClientRequestId() {
    clientRequestIdRef.current = null;
  }

  useEffect(() => {
    const query = deferredCustomerQuery.trim();
    if (query.length < 2 || selectedCustomer?.username === query) {
      setCustomerResults([]);
      return;
    }

    let cancelled = false;
    apiFetch<{ items: CustomerLookup[] }>(
      `/operations/customers/lookup?q=${encodeURIComponent(query)}`,
    )
      .then((payload) => {
        if (!cancelled) {
          setCustomerResults(payload.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCustomerResults([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [deferredCustomerQuery, selectedCustomer]);

  const selectedAgent = agents.data?.items.find((agent) => agent.id === selectedAgentId);
  const selectedAgentLiquidity = selectedAgent?.liquidityAccount;
  const operationAllowed =
    operationType === "CASH_IN" ? canCashIn : canCashOut;

  async function submitOperation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operationAllowed || !selectedCustomer || (!isAgent && !selectedAgentId)) {
      toast.error("Select an active agent and customer before continuing.");
      return;
    }

    setSubmitting(true);
    try {
      const clientRequestId =
        clientRequestIdRef.current ?? crypto.randomUUID();
      clientRequestIdRef.current = clientRequestId;
      const result = await apiFetch<{ operation: WalletOperation }>(
        `/operations/wallet/${operationType === "CASH_IN" ? "cash-in" : "cash-out"}`,
        {
          method: "POST",
          body: {
            agentId: isAgent ? undefined : selectedAgentId,
            customerId: selectedCustomer.id,
            clientRequestId,
            amountNotsip,
            cashAmountRwf,
            externalReference: externalReference.trim() || undefined,
            note: note.trim() || undefined,
          },
        },
      );
      toast.success(
        `${operationType === "CASH_IN" ? "Deposit" : "Withdrawal"} completed. Reference ${result.operation.reference}.`,
      );
      setSelectedCustomer(null);
      setCustomerQuery("");
      setAmountNotsip("");
      setCashAmountRwf("");
      setExternalReference("");
      setNote("");
      clientRequestIdRef.current = null;
      await agents.reload();
      onOperationComplete();
    } catch (requestError) {
      toast.error(
        getUserFacingErrorMessage(
          requestError,
          `The ${operationType === "CASH_IN" ? "deposit" : "withdrawal"} could not be completed.`,
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="space-y-6">
      <PanelHeader
        title="Cash operations"
        description="Process customer deposits and withdrawals against an active, verified agent account."
        action={
          canAdjust && selectedAgentId ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setAdjustOpen(true)}>
              <SlidersHorizontal className="h-4 w-4" />
              Adjust liquidity
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <form className="space-y-5" onSubmit={submitOperation}>
          <div className="grid grid-cols-2 gap-2">
            {canCashIn ? (
              <Button
                type="button"
                variant={operationType === "CASH_IN" ? "default" : "outline"}
                className="h-11"
                onClick={() => {
                  resetClientRequestId();
                  setOperationType("CASH_IN");
                }}
              >
                <ArrowDownToLine className="h-4 w-4" />
                Deposit
              </Button>
            ) : null}
            {canCashOut ? (
              <Button
                type="button"
                variant={operationType === "CASH_OUT" ? "default" : "outline"}
                className="h-11"
                onClick={() => {
                  resetClientRequestId();
                  setOperationType("CASH_OUT");
                }}
              >
                <ArrowUpFromLine className="h-4 w-4" />
                Withdrawal
              </Button>
            ) : null}
          </div>

          {!isAgent ? (
            <div className="space-y-2">
              <Label htmlFor="cash-agent">Agent account</Label>
              <Select
                value={selectedAgentId}
                onValueChange={(value) => {
                  resetClientRequestId();
                  setSelectedAgentId(value);
                }}
              >
                <SelectTrigger id="cash-agent" className="w-full">
                  <SelectValue placeholder="Select an active agent" />
                </SelectTrigger>
                <SelectContent>
                  {agents.data?.items.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>
                      {agent.agentCode} · {agent.businessName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="relative space-y-2">
            <Label htmlFor="cash-customer">Customer</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="cash-customer"
                value={customerQuery}
                onChange={(event) => {
                  resetClientRequestId();
                  setCustomerQuery(event.target.value);
                  if (selectedCustomer && event.target.value !== selectedCustomer.username) {
                    setSelectedCustomer(null);
                  }
                }}
                placeholder="Search username or email"
                className="pl-9"
                autoComplete="off"
              />
            </div>
            {customerResults.length > 0 ? (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto border bg-popover p-1 shadow-md">
                {customerResults.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      resetClientRequestId();
                      setSelectedCustomer(customer);
                      setCustomerQuery(customer.username);
                      setCustomerResults([]);
                    }}
                  >
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={customer.profilePictureUrl ?? undefined} />
                      <AvatarFallback>{customer.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1 truncate">@{customer.username}</span>
                    {selectedCustomer?.id === customer.id ? <Check className="h-4 w-4" /> : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="cash-notsip">NotsipBooks amount</Label>
              <Input
                id="cash-notsip"
                inputMode="decimal"
                value={amountNotsip}
                onChange={(event) => {
                  resetClientRequestId();
                  setAmountNotsip(event.target.value);
                }}
                placeholder="0.00"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cash-rwf">Cash amount (RWF)</Label>
              <Input
                id="cash-rwf"
                inputMode="decimal"
                value={cashAmountRwf}
                onChange={(event) => {
                  resetClientRequestId();
                  setCashAmountRwf(event.target.value);
                }}
                placeholder="0.00"
                required
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="cash-reference">External reference</Label>
              <Input
                id="cash-reference"
                value={externalReference}
                onChange={(event) => setExternalReference(event.target.value)}
                placeholder="Optional receipt reference"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cash-note">Operational note</Label>
              <Input
                id="cash-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Optional internal note"
              />
            </div>
          </div>

          <Button
            type="submit"
            className="w-full sm:w-auto"
            disabled={
              submitting ||
              !operationAllowed ||
              !selectedCustomer ||
              !amountNotsip ||
              !cashAmountRwf ||
              (!isAgent && !selectedAgentId)
            }
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDollarSign className="h-4 w-4" />}
            {submitting
              ? "Processing"
              : operationType === "CASH_IN"
                ? "Complete deposit"
                : "Complete withdrawal"}
          </Button>
        </form>

        <aside className="space-y-4 border-l-0 xl:border-l xl:pl-6">
          <div>
            <div className="text-sm font-medium">Selected account</div>
            <div className="mt-1 text-sm text-muted-foreground">
              {isAgent
                ? access.agent?.agentCode
                : selectedAgent
                  ? `${selectedAgent.agentCode} · ${selectedAgent.businessName}`
                  : "No agent selected"}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-1">
            <Metric
              label="Electronic float"
              value={formatAmount(
                isAgent ? "—" : selectedAgentLiquidity?.floatBalanceNotsip ?? "0",
              )}
            />
            <Metric
              label="Recorded cash"
              value={
                isAgent
                  ? "Current dashboard"
                  : formatAmount(selectedAgentLiquidity?.cashBalanceRwf ?? "0", "RWF")
              }
            />
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Completed operations cannot be edited or deleted. Authorized reversals create separate
            ledger entries and preserve the original record.
          </p>
        </aside>
      </div>

      <LiquidityAdjustmentDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        agentId={selectedAgentId}
        agentLabel={
          selectedAgent ? `${selectedAgent.agentCode} · ${selectedAgent.businessName}` : "agent account"
        }
        onComplete={async () => {
          await agents.reload();
          onOperationComplete();
        }}
      />
    </section>
  );
}

function LiquidityAdjustmentDialog({
  open,
  onOpenChange,
  agentId,
  agentLabel,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agentId: string;
  agentLabel: string;
  onComplete: () => void | Promise<void>;
}) {
  const [balanceType, setBalanceType] = useState<"CASH_RWF" | "FLOAT_NOTSIP">("FLOAT_NOTSIP");
  const [direction, setDirection] = useState<"CREDIT" | "DEBIT">("CREDIT");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const clientRequestIdRef = useRef<string | null>(null);

  function resetClientRequestId() {
    clientRequestIdRef.current = null;
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const clientRequestId =
        clientRequestIdRef.current ?? crypto.randomUUID();
      clientRequestIdRef.current = clientRequestId;
      await apiFetch("/operations/wallet/liquidity-adjustments", {
        method: "POST",
        body: { agentId, clientRequestId, balanceType, direction, amount, note },
      });
      toast.success("Liquidity adjustment recorded.");
      setAmount("");
      setNote("");
      clientRequestIdRef.current = null;
      onOpenChange(false);
      await onComplete();
    } catch (requestError) {
      toast.error(
        getUserFacingErrorMessage(requestError, "The liquidity adjustment could not be recorded."),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          resetClientRequestId();
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust agent liquidity</DialogTitle>
          <DialogDescription>
            Record an authorized balance change for {agentLabel}. This creates an immutable
            operation and liquidity ledger entry.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Balance</Label>
              <Select
                value={balanceType}
                onValueChange={(value) => {
                  resetClientRequestId();
                  setBalanceType(value as typeof balanceType);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FLOAT_NOTSIP">Electronic float</SelectItem>
                  <SelectItem value="CASH_RWF">Cash (RWF)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Direction</Label>
              <Select
                value={direction}
                onValueChange={(value) => {
                  resetClientRequestId();
                  setDirection(value as typeof direction);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CREDIT">Credit</SelectItem>
                  <SelectItem value="DEBIT">Debit</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="liquidity-amount">Amount</Label>
            <Input
              id="liquidity-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => {
                resetClientRequestId();
                setAmount(event.target.value);
              }}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="liquidity-note">Reason</Label>
            <Textarea
              id="liquidity-note"
              value={note}
              onChange={(event) => {
                resetClientRequestId();
                setNote(event.target.value);
              }}
              minLength={3}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !amount || note.trim().length < 3}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Record adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TransactionsPanel({
  access,
  refreshKey,
}: {
  access: OperationsAccess;
  refreshKey: number;
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const path = useMemo(() => {
    const search = new URLSearchParams({ limit: "50" });
    if (deferredQuery.trim()) {
      search.set("q", deferredQuery.trim());
    }
    search.set("refresh", String(refreshKey));
    return `/operations/transactions?${search.toString()}`;
  }, [deferredQuery, refreshKey]);
  const resource = useOperationsResource<{ items: WalletOperation[]; meta: PaginationMeta }>(
    path,
    "Unable to load transaction history.",
  );
  const [reverseOperation, setReverseOperation] = useState<WalletOperation | null>(null);

  return (
    <section className="space-y-5">
      <PanelHeader
        title="Transaction history"
        description="Immutable cash, liquidity, and reversal records. Search by reference, customer, or agent."
        action={<RefreshButton loading={resource.loading} onClick={() => void resource.reload()} />}
      />
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search transactions"
          className="pl-9"
        />
      </div>

      {resource.loading && !resource.data ? (
        <LoadingState label="Loading transactions" />
      ) : resource.error ? (
        <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No transactions found" description="Completed operations will appear here." />
      ) : (
        <div className="border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reference</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Agent / customer</TableHead>
                <TableHead className="text-right">NotsipBooks</TableHead>
                <TableHead className="text-right">Cash</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                {access.permissions.includes(permissions.reverse) ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data.items.map((operation) => (
                <TableRow key={operation.id}>
                  <TableCell className="font-mono text-xs">{operation.reference}</TableCell>
                  <TableCell>{titleCase(operation.type)}</TableCell>
                  <TableCell>
                    <div className="max-w-56 truncate font-medium">
                      {operation.agent?.businessName ?? operation.agent?.agentCode ?? "Platform"}
                    </div>
                    <div className="max-w-56 truncate text-xs text-muted-foreground">
                      {operation.customer ? `@${operation.customer.username}` : "No customer"}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(operation.amountNotsip)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(operation.cashAmountRwf, "RWF")}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={operation.status} />
                  </TableCell>
                  <TableCell>{formatDateTime(operation.createdAt)}</TableCell>
                  {access.permissions.includes(permissions.reverse) ? (
                    <TableCell>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Reverse transaction"
                        disabled={
                          operation.status !== "COMPLETED" ||
                          operation.type === "REVERSAL" ||
                          Boolean(operation.reversal)
                        }
                        onClick={() => setReverseOperation(operation)}
                      >
                        <RotateCcw className="h-4 w-4" />
                        <span className="sr-only">Reverse transaction</span>
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ReverseOperationDialog
        operation={reverseOperation}
        onOpenChange={(open) => {
          if (!open) {
            setReverseOperation(null);
          }
        }}
        onComplete={() => void resource.reload()}
      />
    </section>
  );
}

function ReverseOperationDialog({
  operation,
  onOpenChange,
  onComplete,
}: {
  operation: WalletOperation | null;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operation) {
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/operations/wallet/operations/${operation.id}/reverse`, {
        method: "POST",
        body: { reason },
      });
      toast.success(`Transaction ${operation.reference} was reversed.`);
      setReason("");
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The transaction could not be reversed."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(operation)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reverse transaction</DialogTitle>
          <DialogDescription>
            This creates a separate reversal operation and preserves the original transaction for
            audit. Reference: {operation?.reference}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="reversal-reason">Reason</Label>
            <Textarea
              id="reversal-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              minLength={3}
              required
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={submitting || reason.trim().length < 3}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              Confirm reversal
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CommissionsPanel({ access }: { access: OperationsAccess }) {
  const plans = useOperationsResource<{ items: CommissionPlan[] }>(
    "/operations/commission-plans",
    "Unable to load commission plans.",
  );
  const entries = useOperationsResource<{ items: CommissionEntry[]; meta: PaginationMeta }>(
    "/operations/commissions?limit=100",
    "Unable to load commission records.",
  );
  const [planOpen, setPlanOpen] = useState(false);

  return (
    <section className="space-y-6">
      <PanelHeader
        title="Commissions"
        description="Commission plans and immutable earnings generated by completed agent operations."
        action={
          access.permissions.includes(permissions.commissionsManage) ? (
            <Button type="button" size="sm" onClick={() => setPlanOpen(true)}>
              <CircleDollarSign className="h-4 w-4" />
              New plan
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {plans.data?.items.map((plan) => (
          <div key={plan.id} className="border p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="font-medium">{plan.name}</div>
              <StatusBadge value={plan.active ? "ACTIVE" : "DISABLED"} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Metric label="Deposit" value={`${plan.depositBps / 100}%`} />
              <Metric label="Withdrawal" value={`${plan.withdrawalBps / 100}%`} />
            </div>
          </div>
        ))}
      </div>

      {entries.loading && !entries.data ? (
        <LoadingState label="Loading commission records" />
      ) : entries.error ? (
        <ErrorState message={entries.error} onRetry={() => void entries.reload()} />
      ) : !entries.data?.items.length ? (
        <EmptyState title="No commission records" description="Agent earnings will appear after eligible operations." />
      ) : (
        <div className="border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                <TableHead>Transaction</TableHead>
                <TableHead className="text-right">Commission</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.data.items.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>
                    <div className="font-medium">{entry.agent.businessName}</div>
                    <div className="text-xs text-muted-foreground">{entry.agent.agentCode}</div>
                  </TableCell>
                  <TableCell>
                    <div className="font-mono text-xs">{entry.operation.reference}</div>
                    <div className="text-xs text-muted-foreground">{titleCase(entry.operation.type)}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatAmount(entry.amountNotsip)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={entry.status} />
                  </TableCell>
                  <TableCell>{formatDateTime(entry.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CommissionPlanDialog
        open={planOpen}
        onOpenChange={setPlanOpen}
        onComplete={() => void plans.reload()}
      />
    </section>
  );
}

function CommissionPlanDialog({
  open,
  onOpenChange,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
}) {
  const [name, setName] = useState("");
  const [depositPercent, setDepositPercent] = useState("");
  const [withdrawalPercent, setWithdrawalPercent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch("/operations/commission-plans", {
        method: "POST",
        body: {
          name,
          depositBps: Math.round(Number(depositPercent) * 100),
          withdrawalBps: Math.round(Number(withdrawalPercent) * 100),
          active: true,
        },
      });
      toast.success("Commission plan created.");
      setName("");
      setDepositPercent("");
      setWithdrawalPercent("");
      onOpenChange(false);
      onComplete();
    } catch (requestError) {
      toast.error(getUserFacingErrorMessage(requestError, "The commission plan could not be created."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New commission plan</DialogTitle>
          <DialogDescription>
            Define the percentage earned by agents for completed deposits and withdrawals.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-2">
            <Label htmlFor="plan-name">Plan name</Label>
            <Input id="plan-name" value={name} onChange={(event) => setName(event.target.value)} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="deposit-percent">Deposit commission (%)</Label>
              <Input
                id="deposit-percent"
                inputMode="decimal"
                value={depositPercent}
                onChange={(event) => setDepositPercent(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="withdrawal-percent">Withdrawal commission (%)</Label>
              <Input
                id="withdrawal-percent"
                inputMode="decimal"
                value={withdrawalPercent}
                onChange={(event) => setWithdrawalPercent(event.target.value)}
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                submitting ||
                name.trim().length < 2 ||
                !Number.isFinite(Number(depositPercent)) ||
                !Number.isFinite(Number(withdrawalPercent))
              }
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Create plan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

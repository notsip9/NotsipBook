"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  BookUser,
  CheckCircle2,
  Coins,
  ExternalLink,
  History,
  Landmark,
  Loader2,
  LockKeyhole,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useApiResource } from "@/hooks/use-api-resource";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type WalletStatusPayload = {
  wallet: {
    transferPinConfigured: boolean;
    transferPinSetAt: string | null;
  };
};

type WalletOverview = {
  wallet: {
    id: string;
    balanceNotsip: string;
    balanceNotsipText: string;
    earnedNotsip: string;
    purchasedNotsip: string;
    stakedNotsip: string;
    transferPinConfigured: boolean;
    transferPinSetAt: string | null;
  };
  buckets: {
    earned: string;
    purchased: string;
    staked: string;
    total: string;
  };
  peg: { currency: "RWF"; rwfPerNotsipbook: number };
  stake: {
    staked: string;
    status: "NONE" | "ACTIVE" | "RELEASED" | "SLASHED";
    minStake: string;
    lockedAt: string | null;
  };
  earning: {
    issuedToday: string;
    remainingToday: string;
    perUserDailyCap: string;
    dailyIssuanceCap: string;
    rules: Array<{ source: string; amount: string }>;
  };
  mining?: {
    dayIndex: number;
    rewardCap: string;
    baseReward: string;
    poolRemaining: string;
    formula: string;
    decayPerDay: string;
    minReward: string;
    maxReward: string;
    perUserDailyCap: string;
  };
  transferFees?: {
    minSend: string;
    maxSend: string;
    senderPaysFeeOnTop: boolean;
    allocationBps: { ops: number; community: number; owner: number; gameBankroll: number };
    schedule: Array<{ min: string; max: string; fee: string }>;
  };
  activity: Array<{
    id: string;
    direction: "CREDIT" | "DEBIT";
    entryType: string;
    amountNotsip: string;
    amount: string;
    balanceAfter: string;
    metadata?: Record<string, unknown> | null;
    transferId: string | null;
    operationId: string | null;
    createdAt: string;
  }>;
  redemptions: RedemptionItem[];
  earningEvents: Array<{
    id: string;
    source: string;
    workRef: string;
    status: "PENDING" | "GRANTED" | "PARTIAL" | "REFUSED";
    amountRequested: string;
    amountGranted: string;
    refusReason: string | null;
    issuedAt: string | null;
    createdAt: string;
  }>;
  contactsCount: number;
};

type RedemptionItem = {
  id: string;
  reference: string;
  status: "QUEUED" | "PENDING_PAYOUT" | "PAID" | "REJECTED";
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
  processedAt?: string | null;
  createdAt: string;
};

type WalletContact = {
  id: string;
  label: string;
  addressType: string;
  addressValue: string;
  handle: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  profile: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
    status: string;
  } | null;
};

type SendResult = {
  wallet: {
    id: string;
    balanceNotsip: string;
    earnedNotsip?: string;
    purchasedNotsip?: string;
  };
  transfer: {
    id: string;
    reference: string;
    amountNotsip: string;
    feeNotsip: string;
    totalDebitNotsip?: string;
    note: string | null;
    createdAt: string;
  };
  recipient: {
    id: string;
    username: string;
    profilePictureUrl: string | null;
  };
  idempotentReplay: boolean;
};

type RedeemResult = {
  redemption: {
    requestId: string;
    reference: string;
    status: "QUEUED" | "PENDING_PAYOUT";
    redeemedMinor: string;
    feeMinor: string;
    payoutRwf: string;
    balance: string;
    queued: boolean;
  };
  note: string;
};

type WalletStep = "unlock" | "setup" | "wallet";
type WalletTab = "send" | "redeem" | "stake" | "contacts" | "activity" | "earn";

const FALLBACK_TRANSFER_FEES = [
  { min: "1.00", max: "1000.00", fee: "10.00" },
  { min: "1000.01", max: "10000.00", fee: "50.00" },
  { min: "10000.01", max: "150000.00", fee: "125.00" },
  { min: "150000.01", max: "2000000.00", fee: "750.00" },
];

function quoteSendFee(
  amount: string,
  schedule: Array<{ min: string; max: string; fee: string }> = FALLBACK_TRANSFER_FEES,
) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 1 || value > 2_000_000) {
    return null;
  }
  return schedule.find((tier) => value <= Number(tier.max))?.fee ?? null;
}

const REDEMPTION_STATUS: Record<
  RedemptionItem["status"],
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; hint: string }
> = {
  QUEUED: {
    label: "Queued",
    variant: "secondary",
    hint: "The backing reserve is temporarily short. Nothing has left your wallet.",
  },
  PENDING_PAYOUT: {
    label: "Awaiting payout",
    variant: "outline",
    hint: "Approved. Operations will send the francs and mark it paid.",
  },
  PAID: { label: "Paid", variant: "default", hint: "Operations marked the payout as sent." },
  REJECTED: { label: "Rejected", variant: "destructive", hint: "Rejected without moving money." },
};

const EARNING_SOURCE_LABEL: Record<string, string> = {
  EARN_VERIFICATION: "Verification review",
  EARN_MODERATION: "Moderation",
  EARN_REFERRAL: "Referral",
  EARN_ANSWER: "Accepted answer",
  EARN_SERVICE: "Verified service",
  EARN_CONTENT: "Useful content",
};

const ENTRY_TYPE_LABEL: Record<string, string> = {
  NB_EARN: "Earned NB",
  NB_PURCHASE: "Purchased NB",
  NB_REDEEM: "Redemption",
  NB_STAKE: "Stake locked",
  NB_STAKE_RELEASE: "Stake released",
  NB_STAKE_SLASH: "Stake slashed",
  NB_FEE_BURN: "Fee burned",
  CHAT_TRANSFER: "Chat transfer",
  EXTERNAL_DEPOSIT: "Deposit",
  EXTERNAL_WITHDRAWAL: "Withdrawal",
  AGENT_FLOAT: "Agent float",
  AGENT_CASH: "Agent cash",
  PLATFORM_FEE: "Platform fee",
  REVERSAL: "Reversal",
  ADMIN_CREDIT: "Admin credit",
  ADMIN_DEBIT: "Admin debit",
};

const EARNING_SOURCE_LABEL_FALLBACK = "Work reward";

function newClientRequestId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `nb-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function parseWholeNb(value: string) {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function extractReference(metadata: Record<string, unknown> | null | undefined) {
  if (!metadata) return null;
  for (const key of ["reference", "transferReference", "externalReference"]) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return null;
}

function formatWhen(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export function WalletDialog() {
  const { walletOpen, setWalletOpen } = useAppShell();
  const { data: walletStatus, loading: walletStatusLoading, refresh: refreshWalletStatus } =
    useApiResource<WalletStatusPayload>("/wallet/status", {
      enabled: walletOpen,
    });

  const [step, setStep] = useState<WalletStep>("unlock");
  const [activeTab, setActiveTab] = useState<WalletTab>("send");
  const [unlockPin, setUnlockPin] = useState("");
  const [setupPin, setSetupPin] = useState("");
  const [setupConfirmPin, setSetupConfirmPin] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [overview, setOverview] = useState<WalletOverview | null>(null);
  const [contacts, setContacts] = useState<WalletContact[]>([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  // P2P send
  const [sendRecipient, setSendRecipient] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [sendNote, setSendNote] = useState("");
  const [sendPin, setSendPin] = useState("");
  const [sendSubmitting, setSendSubmitting] = useState(false);
  const [lastSend, setLastSend] = useState<SendResult | null>(null);
  const sendRequestIdRef = useRef<string | null>(null);

  // Redemption
  const [redeemAmount, setRedeemAmount] = useState("");
  const [redeemMethod, setRedeemMethod] = useState("");
  const [redeemDestination, setRedeemDestination] = useState("");
  const [redeemNote, setRedeemNote] = useState("");
  const [redeemSubmitting, setRedeemSubmitting] = useState(false);
  const [lastRedemption, setLastRedemption] = useState<RedeemResult | null>(null);

  // Stake
  const [stakeSubmitting, setStakeSubmitting] = useState(false);

  // Contacts
  const [contactLabel, setContactLabel] = useState("");
  const [contactAddress, setContactAddress] = useState("");
  const [contactNote, setContactNote] = useState("");
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [deletingContactId, setDeletingContactId] = useState<string | null>(null);

  useEffect(() => {
    if (!walletOpen) {
      setStep("unlock");
      setActiveTab("send");
      setUnlockPin("");
      setSetupPin("");
      setSetupConfirmPin("");
      setSubmitting(false);
      setOverview(null);
      setContacts([]);
      setWalletLoading(false);
      setWalletError(null);
      setSendRecipient("");
      setSendAmount("");
      setSendNote("");
      setSendPin("");
      setSendSubmitting(false);
      setLastSend(null);
      sendRequestIdRef.current = null;
      setRedeemAmount("");
      setRedeemMethod("");
      setRedeemDestination("");
      setRedeemNote("");
      setRedeemSubmitting(false);
      setLastRedemption(null);
      setStakeSubmitting(false);
      setContactLabel("");
      setContactAddress("");
      setContactNote("");
      setContactSubmitting(false);
      setDeletingContactId(null);
    }
  }, [walletOpen]);

  useEffect(() => {
    if (!walletOpen || walletStatusLoading || !walletStatus) {
      return;
    }
    if (step === "wallet") {
      return;
    }
    setStep(walletStatus.wallet.transferPinConfigured ? "unlock" : "setup");
  }, [walletOpen, walletStatus, walletStatusLoading, step]);

  async function loadWalletData(mode: "initial" | "refresh") {
    if (mode === "initial") {
      setWalletLoading(true);
      setWalletError(null);
    }
    try {
      const [nextOverview, nextContacts] = await Promise.all([
        apiFetch<WalletOverview>("/nb/wallet"),
        apiFetch<{ contacts: WalletContact[] }>("/nb/contacts"),
      ]);
      setOverview(nextOverview);
      setContacts(Array.isArray(nextContacts.contacts) ? nextContacts.contacts : []);
      setWalletError(null);
      return true;
    } catch (error) {
      const message = getUserFacingErrorMessage(error, "Unable to load your NotsipBooks wallet.");
      if (mode === "initial") {
        setWalletError(message);
      } else {
        toast.error(message);
      }
      return false;
    } finally {
      if (mode === "initial") {
        setWalletLoading(false);
      }
    }
  }

  async function handleUnlockWallet(pinValue = unlockPin) {
    if (pinValue.length !== 6) {
      toast.error("Enter your 6-digit wallet PIN.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/wallet/unlock", {
        method: "POST",
        body: { pin: pinValue },
      });
      setUnlockPin("");
      setActiveTab("send");
      await loadWalletData("initial");
      setStep("wallet");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to unlock your wallet."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateWalletPin() {
    if (setupPin.length !== 6 || setupConfirmPin.length !== 6) {
      toast.error("Enter and confirm the same 6-digit wallet PIN.");
      return;
    }

    if (setupPin !== setupConfirmPin) {
      toast.error("The two wallet PIN entries do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/wallet/pin", {
        method: "POST",
        body: {
          pin: setupPin,
          confirmPin: setupConfirmPin,
        },
      });
      await refreshWalletStatus();
      toast.success("Your wallet PIN is ready.");
      await handleUnlockWallet(setupPin);
      setSetupPin("");
      setSetupConfirmPin("");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to create your wallet PIN."));
      setSubmitting(false);
    }
  }

  function handleLockWallet() {
    setOverview(null);
    setContacts([]);
    setWalletError(null);
    setWalletLoading(false);
    setUnlockPin("");
    setActiveTab("send");
    setSendPin("");
    setStep("unlock");
  }

  function updateSendField(setter: (value: string) => void, value: string) {
    setter(value);
    sendRequestIdRef.current = null;
    setLastSend(null);
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipient = sendRecipient.trim();
    const amount = sendAmount.trim();

    if (recipient.length < 3) {
      toast.error("Enter a recipient username or handle.");
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      toast.error("Enter a positive NB amount with at most 2 decimals.");
      return;
    }
    if (Number(amount) < 1) {
      toast.error("The minimum transfer amount is 1 NB.");
      return;
    }
    if (Number(amount) > 2_000_000) {
      toast.error("The maximum transfer amount is 2,000,000 NB.");
      return;
    }
    if (!/^\d{6}$/.test(sendPin)) {
      toast.error("Enter your 6-digit wallet PIN to send.");
      return;
    }

    const quotedFee = quoteSendFee(amount, overview?.transferFees?.schedule ?? FALLBACK_TRANSFER_FEES);
    if (quotedFee !== null && overview) {
      const totalCents = Math.round(Number(amount) * 100 + Number(quotedFee) * 100);
      const balanceCents = Math.round(Number(overview.wallet.balanceNotsip) * 100);
      if (Number.isFinite(balanceCents) && totalCents > balanceCents) {
        toast.error(
          `Sending ${amount} NB needs ${(totalCents / 100).toFixed(2)} NB including the ${quotedFee} NB fee; your spendable balance is ${overview.wallet.balanceNotsip} NB.`,
        );
        return;
      }
    }

    if (!sendRequestIdRef.current) {
      sendRequestIdRef.current = newClientRequestId();
    }
    const requestId = sendRequestIdRef.current;

    setSendSubmitting(true);
    try {
      const result = await apiFetch<SendResult>("/nb/send", {
        method: "POST",
        headers: {
          "Idempotency-Key": requestId,
        },
        body: {
          recipient,
          amount,
          pin: sendPin,
          note: sendNote.trim() || undefined,
          clientRequestId: requestId,
        },
      });
      setLastSend(result);
      setSendAmount("");
      setSendNote("");
      setSendPin("");
      sendRequestIdRef.current = null;
      toast.success(
        `${result.idempotentReplay ? "Transfer already completed" : "Sent"} ${result.transfer.amountNotsip} NB to @${result.recipient.username}`,
      );
      await loadWalletData("refresh");
    } catch (error) {
      // Keep the same request id on failure so a retry cannot double-send.
      toast.error(getUserFacingErrorMessage(error, "Unable to send NotsipBooks."));
    } finally {
      setSendSubmitting(false);
    }
  }

  function handleUseAllSpendable() {
    if (!overview) return;
    const whole = Math.floor(Number(overview.wallet.balanceNotsip));
    if (!Number.isFinite(whole) || whole <= 0) {
      toast.error("You do not have a whole NotsipBook available to redeem yet.");
      return;
    }
    setRedeemAmount(String(whole));
  }

  async function handleRedeem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wholeNb = parseWholeNb(redeemAmount);
    if (wholeNb === null) {
      toast.error("Redemption takes a positive whole number of NotsipBooks.");
      return;
    }

    setRedeemSubmitting(true);
    try {
      const result = await apiFetch<RedeemResult>("/nb/redeem", {
        method: "POST",
        body: {
          amount: String(wholeNb),
          payoutMethod: redeemMethod.trim() || undefined,
          payoutDestination: redeemDestination.trim() || undefined,
          note: redeemNote.trim() || undefined,
        },
      });
      setLastRedemption(result);
      setRedeemAmount("");
      setRedeemNote("");
      toast.success(result.note);
      await loadWalletData("refresh");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to request a redemption."));
    } finally {
      setRedeemSubmitting(false);
    }
  }

  async function handleStakeLock() {
    setStakeSubmitting(true);
    try {
      const result = await apiFetch<{ stake: { staked: string; status: string; balance: string } }>("/nb/stake", {
        method: "POST",
        body: {},
      });
      toast.success(`Locked ${result.stake.staked} NB as your activation stake.`);
      await loadWalletData("refresh");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to lock your activation stake."));
    } finally {
      setStakeSubmitting(false);
    }
  }

  async function handleStakeRelease() {
    setStakeSubmitting(true);
    try {
      const result = await apiFetch<{ stake: { staked: string; status: string; balance: string } }>(
        "/nb/stake/release",
        {
          method: "POST",
        },
      );
      toast.success(`Released your stake. Spendable balance is now ${result.stake.balance} NB.`);
      await loadWalletData("refresh");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to release your activation stake."));
    } finally {
      setStakeSubmitting(false);
    }
  }

  async function handleSaveContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!contactLabel.trim()) {
      toast.error("Give this contact a label.");
      return;
    }
    if (contactAddress.trim().length < 3) {
      toast.error("Enter a NotsipBook username or handle.");
      return;
    }

    setContactSubmitting(true);
    try {
      await apiFetch<{ contact: WalletContact }>("/nb/contacts", {
        method: "POST",
        body: {
          label: contactLabel.trim(),
          address: contactAddress.trim(),
          note: contactNote.trim() || undefined,
        },
      });
      setContactLabel("");
      setContactAddress("");
      setContactNote("");
      toast.success("Contact saved in your address book.");
      await loadWalletData("refresh");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to save this contact."));
    } finally {
      setContactSubmitting(false);
    }
  }

  async function handleDeleteContact(contact: WalletContact) {
    setDeletingContactId(contact.id);
    try {
      await apiFetch<{ deleted: boolean }>(`/nb/contacts/${encodeURIComponent(contact.id)}`, {
        method: "DELETE",
      });
      toast.success(`Removed ${contact.label} from your address book.`);
      await loadWalletData("refresh");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Unable to remove this contact."));
    } finally {
      setDeletingContactId(null);
    }
  }

  function sendToContact(contact: WalletContact) {
    updateSendField(setSendRecipient, contact.handle);
    setActiveTab("send");
  }

  const transferFeeSchedule = overview?.transferFees?.schedule ?? FALLBACK_TRANSFER_FEES;
  const sendAmountText = sendAmount.trim();
  const sendAmountIsValid = /^\d+(\.\d{1,2})?$/.test(sendAmountText) && Number(sendAmountText) >= 1 && Number(sendAmountText) <= 2_000_000;
  const sendFee = sendAmountIsValid ? quoteSendFee(sendAmountText, transferFeeSchedule) : null;
  const sendTotal =
    sendFee !== null
      ? (Math.round(Number(sendAmountText) * 100 + Number(sendFee) * 100) / 100).toFixed(2)
      : null;

  return (
    <Dialog open={walletOpen} onOpenChange={setWalletOpen}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" />
            NotsipBooks wallet
          </DialogTitle>
          <DialogDescription>
            Custodial e-money pegged at 1 NB = 1 RWF. Published fixed send fees, no token, no speculation.
          </DialogDescription>
        </DialogHeader>

        {walletStatusLoading && !walletStatus ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border px-4 py-8 text-sm text-muted-foreground">
            <Spinner />
            Checking wallet security...
          </div>
        ) : step === "setup" ? (
          <div className="space-y-5">
            <div className="rounded-2xl border bg-muted/40 px-4 py-4 text-sm">
              <div className="flex items-center gap-2 font-medium">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Create your wallet PIN
              </div>
              <div className="mt-2 text-muted-foreground">
                This 6-digit code protects wallet access, peer sends, and redemptions. It is never stored in your
                address book.
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">New wallet PIN</div>
              <InputOTP
                maxLength={6}
                value={setupPin}
                onChange={(value) => setSetupPin(value.replace(/\D/g, "").slice(0, 6))}
                containerClassName="justify-center"
              >
                <InputOTPGroup>
                  {Array.from({ length: 6 }).map((_, index) => (
                    <InputOTPSlot key={`wallet-setup-${index}`} index={index} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Confirm wallet PIN
              </div>
              <InputOTP
                maxLength={6}
                value={setupConfirmPin}
                onChange={(value) => setSetupConfirmPin(value.replace(/\D/g, "").slice(0, 6))}
                containerClassName="justify-center"
              >
                <InputOTPGroup>
                  {Array.from({ length: 6 }).map((_, index) => (
                    <InputOTPSlot key={`wallet-confirm-${index}`} index={index} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>

            <Button className="w-full" onClick={() => void handleCreateWalletPin()} disabled={submitting}>
              {submitting ? "Saving wallet PIN..." : "Create wallet PIN"}
            </Button>
          </div>
        ) : step === "wallet" ? (
          <div className="space-y-5">
            {walletLoading && !overview ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border px-4 py-10 text-sm text-muted-foreground">
                <Spinner />
                Loading balances from the ledger...
              </div>
            ) : walletError && !overview ? (
              <div className="space-y-3 rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-5 text-sm">
                <div className="flex items-center gap-2 font-medium text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                  {walletError}
                </div>
                <Button variant="outline" onClick={() => void loadWalletData("initial")}>
                  <RefreshCw className="h-4 w-4" />
                  Try again
                </Button>
              </div>
            ) : overview ? (
              <>
                <div className="rounded-3xl border bg-gradient-to-br from-primary/20 via-primary/10 to-card px-5 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                      <Wallet className="h-4 w-4" />
                      Spendable balance
                    </div>
                    <Badge variant="secondary">1 NB = {overview.peg.rwfPerNotsipbook} RWF</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline gap-2">
                    <span className="text-3xl font-semibold">{overview.wallet.balanceNotsip}</span>
                    <span className="text-sm text-muted-foreground">NB spendable</span>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                    <div className="rounded-2xl border bg-background/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Earned</div>
                      <div className="font-semibold">{overview.buckets.earned} NB</div>
                    </div>
                    <div className="rounded-2xl border bg-background/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Purchased</div>
                      <div className="font-semibold">{overview.buckets.purchased} NB</div>
                    </div>
                    <div className="rounded-2xl border bg-background/70 px-3 py-2">
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Staked</div>
                      <div className="font-semibold">{overview.buckets.staked} NB</div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>Total incl. stake: {overview.buckets.total} NB</span>
                    <span>PIN protected {overview.wallet.transferPinSetAt ? `since ${formatWhen(overview.wallet.transferPinSetAt)}` : ""}</span>
                  </div>
                </div>

                <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as WalletTab)}>
                  <TabsList className="grid h-auto w-full grid-cols-3 gap-1 sm:grid-cols-6">
                    <TabsTrigger value="send" className="gap-1.5 text-xs sm:text-sm">
                      <Send className="h-4 w-4" />
                      Send
                    </TabsTrigger>
                    <TabsTrigger value="redeem" className="gap-1.5 text-xs sm:text-sm">
                      <Landmark className="h-4 w-4" />
                      Redeem
                    </TabsTrigger>
                    <TabsTrigger value="stake" className="gap-1.5 text-xs sm:text-sm">
                      <ShieldCheck className="h-4 w-4" />
                      Stake
                    </TabsTrigger>
                    <TabsTrigger value="contacts" className="gap-1.5 text-xs sm:text-sm">
                      <BookUser className="h-4 w-4" />
                      Contacts
                    </TabsTrigger>
                    <TabsTrigger value="activity" className="gap-1.5 text-xs sm:text-sm">
                      <History className="h-4 w-4" />
                      Activity
                    </TabsTrigger>
                    <TabsTrigger value="earn" className="gap-1.5 text-xs sm:text-sm">
                      <Sparkles className="h-4 w-4" />
                      Earn
                    </TabsTrigger>
                  </TabsList>

                  {/* ------------------------------------------------------ */}
                  {/* Send                                                    */}
                  {/* ------------------------------------------------------ */}
                  <TabsContent value="send" className="space-y-4 pt-2">
                    <form className="space-y-3" onSubmit={(event) => void handleSend(event)}>
                      <div className="space-y-2">
                        <Label htmlFor="nb-send-recipient">Recipient username or handle</Label>
                        <Input
                          id="nb-send-recipient"
                          value={sendRecipient}
                          onChange={(event) => updateSendField(setSendRecipient, event.target.value)}
                          placeholder="e.g. alice or alice@notsip.book"
                          autoComplete="off"
                          maxLength={80}
                        />
                      </div>

                      {contacts.length > 0 ? (
                        <div className="space-y-1.5">
                          <div className="text-xs text-muted-foreground">From your address book</div>
                          <div className="flex flex-wrap gap-1.5">
                            {contacts.slice(0, 8).map((contact) => (
                              <button
                                key={contact.id}
                                type="button"
                                onClick={() => updateSendField(setSendRecipient, contact.handle)}
                                className={cn(
                                  "rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-muted",
                                  sendRecipient === contact.handle && "border-primary bg-primary/10 text-primary",
                                )}
                              >
                                {contact.label} · @{contact.addressValue}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="nb-send-amount">Amount (NB)</Label>
                          <Input
                            id="nb-send-amount"
                            type="number"
                            inputMode="decimal"
                            min="1"
                            max="2000000"
                            step="0.01"
                            value={sendAmount}
                            onChange={(event) => updateSendField(setSendAmount, event.target.value)}
                            placeholder="0.00"
                          />
                          <div className="text-xs text-muted-foreground">Available to spend: {overview.wallet.balanceNotsip} NB</div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="nb-send-pin">6-digit wallet PIN</Label>
                          <Input
                            id="nb-send-pin"
                            type="password"
                            inputMode="numeric"
                            autoComplete="off"
                            value={sendPin}
                            onChange={(event) => updateSendField(setSendPin, event.target.value.replace(/\D/g, "").slice(0, 6))}
                            placeholder="••••••"
                            maxLength={6}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="nb-send-note">Note (optional)</Label>
                        <Input
                          id="nb-send-note"
                          value={sendNote}
                          onChange={(event) => updateSendField(setSendNote, event.target.value)}
                          placeholder="What is this for?"
                          maxLength={280}
                        />
                      </div>

                      <div className="rounded-2xl border bg-muted/30 px-4 py-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-muted-foreground">Transfer fee (sender pays, on top)</span>
                          <span className="font-semibold tabular-nums">{sendFee !== null ? `${sendFee} NB` : "1 to 2,000,000 NB"}</span>
                        </div>
                        {sendTotal !== null ? (
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">Total debit from your balance</span>
                            <span className="font-semibold tabular-nums">{sendTotal} NB</span>
                          </div>
                        ) : null}
                        <div className="mt-1.5 text-muted-foreground">
                          The recipient gets 100% of the amount. Every fee splits 40% operations · 30% community · 20% owner · 10% game bankroll.
                        </div>
                      </div>

                      <Button type="submit" className="w-full" disabled={sendSubmitting}>
                        {sendSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {sendSubmitting
                          ? "Sending..."
                          : sendTotal !== null
                            ? `Send NB · ${sendTotal} NB total`
                            : "Send NB"}
                      </Button>
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                          Published fixed transfer fees
                        </div>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {transferFeeSchedule.map((tier) => (
                            <div
                              key={`${tier.min}-${tier.max}`}
                              className="flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs"
                            >
                              <span className="text-muted-foreground">
                                {tier.min}–{tier.max} NB
                              </span>
                              <span className="font-semibold tabular-nums">{tier.fee} NB fee</span>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Fixed bands priced in NB at half of MTN Rwanda&apos;s published RWF transfer bands. Minimum send 1 NB,
                          maximum 2,000,000 NB; the sender pays the fee on top and the recipient gets the full amount. Sends
                          move earned NB first, then purchased NB, keeping each bucket intact.
                        </p>
                      </div>
                    </form>

                    {lastSend ? (
                      <div className="flex items-start gap-2 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <div>
                          <div className="font-medium">
                            Sent {lastSend.transfer.amountNotsip} NB to @{lastSend.recipient.username}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            Ref: {lastSend.transfer.reference} · Fee: {lastSend.transfer.feeNotsip} NB
                            {lastSend.transfer.totalDebitNotsip ? ` · Total debit: ${lastSend.transfer.totalDebitNotsip} NB` : ""}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </TabsContent>

                  {/* ------------------------------------------------------ */}
                  {/* Redeem                                                  */}
                  {/* ------------------------------------------------------ */}
                  <TabsContent value="redeem" className="space-y-4 pt-2">
                    <form className="space-y-3" onSubmit={(event) => void handleRedeem(event)}>
                      <div className="rounded-2xl border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                        Redeem whole NotsipBooks for RWF at 1:1. A 0.5% fee is retained in the revenue reserve and the
                        payout is rounded to whole francs. If the backing reserve is temporarily short, your request is
                        queued and nothing leaves your wallet.
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="nb-redeem-amount">Amount to redeem (whole NB)</Label>
                          <button
                            type="button"
                            onClick={handleUseAllSpendable}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Use all spendable
                          </button>
                        </div>
                        <Input
                          id="nb-redeem-amount"
                          type="number"
                          inputMode="numeric"
                          min="1"
                          step="1"
                          value={redeemAmount}
                          onChange={(event) => setRedeemAmount(event.target.value)}
                          placeholder="e.g. 500"
                        />
                        <div className="text-xs text-muted-foreground">Available to redeem: {overview.wallet.balanceNotsip} NB</div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="nb-redeem-method">Payout method (optional)</Label>
                          <Input
                            id="nb-redeem-method"
                            value={redeemMethod}
                            onChange={(event) => setRedeemMethod(event.target.value)}
                            placeholder="e.g. Mobile money"
                            maxLength={40}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="nb-redeem-destination">Payout destination (optional)</Label>
                          <Input
                            id="nb-redeem-destination"
                            value={redeemDestination}
                            onChange={(event) => setRedeemDestination(event.target.value)}
                            placeholder="Phone number or account"
                            maxLength={120}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="nb-redeem-note">Note for operations (optional)</Label>
                        <Input
                          id="nb-redeem-note"
                          value={redeemNote}
                          onChange={(event) => setRedeemNote(event.target.value)}
                          placeholder="Anything the payout team should know?"
                          maxLength={280}
                        />
                      </div>

                      <Button type="submit" className="w-full" disabled={redeemSubmitting}>
                        {redeemSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />}
                        {redeemSubmitting ? "Submitting request..." : "Request redemption"}
                      </Button>
                    </form>

                    {lastRedemption ? (
                      <div className="rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
                        <div className="flex items-center gap-2 font-medium">
                          <CheckCircle2 className="h-4 w-4 text-primary" />
                          {lastRedemption.redemption.status === "QUEUED" ? "Redemption queued" : "Redemption accepted"}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Ref: {lastRedemption.redemption.reference} · Payout: {lastRedemption.redemption.payoutRwf} RWF
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">{lastRedemption.note}</div>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        Recent redemption requests
                      </div>
                      {overview.redemptions.length === 0 ? (
                        <div className="rounded-2xl border px-4 py-6 text-center text-sm text-muted-foreground">
                          No redemption requests yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {overview.redemptions.map((redemption) => {
                            const meta = REDEMPTION_STATUS[redemption.status];
                            return (
                              <div key={redemption.id} className="rounded-2xl border px-4 py-3 text-sm">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="font-medium">
                                    {redemption.amount} NB → {redemption.payout} RWF
                                  </div>
                                  <Badge variant={meta.variant}>{meta.label}</Badge>
                                </div>
                                <div className="mt-1 text-xs text-muted-foreground">
                                  Ref: {redemption.reference} · Fee: {redemption.fee} RWF · {formatWhen(redemption.createdAt)}
                                </div>
                                {redemption.status === "QUEUED" || redemption.status === "PENDING_PAYOUT" ? (
                                  <div className="mt-1 text-xs text-muted-foreground">{meta.hint}</div>
                                ) : null}
                                {redemption.payoutMethod || redemption.payoutDestination ? (
                                  <div className="mt-1 text-xs text-muted-foreground">
                                    Payout: {[redemption.payoutMethod, redemption.payoutDestination].filter(Boolean).join(" · ")}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </TabsContent>

                  {/* ------------------------------------------------------ */}
                  {/* Stake                                                   */}
                  {/* ------------------------------------------------------ */}
                  <TabsContent value="stake" className="space-y-4 pt-2">
                    <div className="rounded-2xl border px-4 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-medium">
                          <ShieldCheck className="h-4 w-4 text-primary" />
                          Activation stake
                        </div>
                        <Badge
                          variant={
                            overview.stake.status === "ACTIVE"
                              ? "default"
                              : overview.stake.status === "SLASHED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {overview.stake.status === "NONE" ? "Not staked" : overview.stake.status}
                        </Badge>
                      </div>
                      <div className="mt-3 text-2xl font-semibold">{overview.stake.staked} NB</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Minimum stake: {overview.stake.minStake} NB, locked only from earned NB.
                        {overview.stake.lockedAt ? ` Last locked ${formatWhen(overview.stake.lockedAt)}.` : ""}
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">
                        The stake stays your money and remains part of your total balance, but it is not spendable while
                        locked. Releasing it returns it to your earned bucket. Proven fraud can be slashed by moderators.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Button
                        className="flex-1"
                        onClick={() => void handleStakeLock()}
                        disabled={stakeSubmitting}
                      >
                        {stakeSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
                        {overview.stake.status === "ACTIVE" ? "Add" : "Lock"} {overview.stake.minStake} NB stake
                      </Button>
                      {Number(overview.stake.staked) > 0 ? (
                        <Button
                          variant="outline"
                          className="flex-1"
                          onClick={() => void handleStakeRelease()}
                          disabled={stakeSubmitting}
                        >
                          Release stake
                        </Button>
                      ) : null}
                    </div>
                    <div className="rounded-2xl border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
                      Earned balance available to lock: {overview.buckets.earned} NB. You need earned NotsipBooks from
                      verified work to cover the minimum stake.
                    </div>
                  </TabsContent>

                  {/* ------------------------------------------------------ */}
                  {/* Contacts                                                */}
                  {/* ------------------------------------------------------ */}
                  <TabsContent value="contacts" className="space-y-4 pt-2">
                    <form className="space-y-3 rounded-2xl border px-4 py-4" onSubmit={(event) => void handleSaveContact(event)}>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Plus className="h-4 w-4 text-primary" />
                        Add a contact
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="nb-contact-label">Label</Label>
                          <Input
                            id="nb-contact-label"
                            value={contactLabel}
                            onChange={(event) => setContactLabel(event.target.value)}
                            placeholder="e.g. Alice (tailor)"
                            maxLength={60}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="nb-contact-address">Username or handle</Label>
                          <Input
                            id="nb-contact-address"
                            value={contactAddress}
                            onChange={(event) => setContactAddress(event.target.value)}
                            placeholder="alice or alice@notsip.book"
                            autoComplete="off"
                            maxLength={80}
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="nb-contact-note">Note (optional)</Label>
                        <Input
                          id="nb-contact-note"
                          value={contactNote}
                          onChange={(event) => setContactNote(event.target.value)}
                          placeholder="Why you saved this handle"
                          maxLength={300}
                        />
                      </div>
                      <Button type="submit" variant="outline" className="w-full" disabled={contactSubmitting}>
                        {contactSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                        {contactSubmitting ? "Saving contact..." : "Save contact"}
                      </Button>
                      <p className="text-xs text-muted-foreground">
                        Handles are in-app routing addresses, not email mailboxes. Your address book never stores PINs or
                        other secrets.
                      </p>
                    </form>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        {contacts.length} of 200 contacts
                      </div>
                      {contacts.length === 0 ? (
                        <div className="rounded-2xl border px-4 py-8 text-center text-sm text-muted-foreground">
                          No contacts yet. Save a handle above to send faster.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {contacts.map((contact) => (
                            <div key={contact.id} className="flex items-center gap-3 rounded-2xl border px-4 py-3">
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={contact.profile?.profilePictureUrl ?? undefined} />
                                <AvatarFallback>{contact.label.slice(0, 2).toUpperCase()}</AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium">{contact.label}</div>
                                <div className="truncate text-xs text-muted-foreground">@{contact.addressValue}</div>
                                <div className="truncate text-xs text-muted-foreground">{contact.handle}</div>
                                {contact.note ? (
                                  <div className="mt-1 truncate text-xs text-muted-foreground">{contact.note}</div>
                                ) : null}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => sendToContact(contact)}
                                >
                                  <ArrowRightLeft className="h-3.5 w-3.5" />
                                  Send
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => void handleDeleteContact(contact)}
                                  disabled={deletingContactId === contact.id}
                                  title="Remove contact"
                                >
                                  {deletingContactId === contact.id ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                  <span className="sr-only">Remove {contact.label}</span>
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </TabsContent>

                  {/* ------------------------------------------------------ */}
                  {/* Activity                                                */}
                  {/* ------------------------------------------------------ */}
                  <TabsContent value="activity" className="space-y-3 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        Recent ledger activity
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void loadWalletData("refresh")}
                        disabled={walletLoading}
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", walletLoading && "animate-spin")} />
                        Refresh
                      </Button>
                    </div>
                    {overview.activity.length === 0 ? (
                      <div className="rounded-2xl border px-4 py-8 text-center text-sm text-muted-foreground">
                        No ledger activity yet. Earn NB by verified work or purchase from an agent.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {overview.activity.map((entry) => {
                          const reference = extractReference(entry.metadata);
                          const credit = entry.direction === "CREDIT";
                          const activityKind =
                            entry.metadata && typeof entry.metadata.kind === "string" ? entry.metadata.kind : null;
                          const activityLabel =
                            activityKind === "TRANSFER_FEE"
                              ? "Transfer fee"
                              : ENTRY_TYPE_LABEL[entry.entryType] ?? entry.entryType.replaceAll("_", " ");
                          return (
                            <div key={entry.id} className="flex items-start gap-3 rounded-2xl border px-4 py-3">
                              <div
                                className={cn(
                                  "mt-0.5 rounded-full border p-1.5",
                                  credit ? "text-primary" : "text-muted-foreground",
                                )}
                              >
                                {credit ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-medium">{activityLabel}</div>
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {formatWhen(entry.createdAt)} · Balance after: {entry.balanceAfter} NB
                                </div>
                                {reference ? (
                                  <div className="mt-0.5 truncate text-xs text-muted-foreground">Ref: {reference}</div>
                                ) : null}
                              </div>
                              <div className={cn("shrink-0 font-semibold", credit ? "text-primary" : "text-foreground")}>
                                {credit ? "+" : "-"}
                                {entry.amountNotsip} NB
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </TabsContent>

                  {/* ------------------------------------------------------ */}
                  {/* Earn                                                    */}
                  {/* ------------------------------------------------------ */}
                  <TabsContent value="earn" className="space-y-4 pt-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-2xl border px-4 py-3">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <Coins className="h-4 w-4 text-primary" />
                          Earned today
                        </div>
                        <div className="mt-1 text-2xl font-semibold">
                          {overview.earning.issuedToday} <span className="text-sm font-normal text-muted-foreground">NB</span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Remaining for you today: {overview.earning.remainingToday} NB (limit {overview.earning.perUserDailyCap} NB)
                        </div>
                      </div>
                      <div className="rounded-2xl border px-4 py-3">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <Sparkles className="h-4 w-4 text-primary" />
                          Platform daily issuance cap
                        </div>
                        <div className="mt-1 text-2xl font-semibold">
                          {overview.earning.dailyIssuanceCap} <span className="text-sm font-normal text-muted-foreground">NB</span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Earned issuance is also capped at 6× trailing 30-day realized revenue.
                        </div>
                      </div>
                    </div>

                    {overview.mining ? (
                      <div className="rounded-2xl border px-4 py-3">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          <Sparkles className="h-4 w-4 text-primary" />
                          Useful-work mining schedule
                        </div>
                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span className="text-2xl font-semibold">{overview.mining.rewardCap} NB</span>
                          <span className="text-xs text-muted-foreground">current reward cap · day {overview.mining.dayIndex}</span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Formula: {overview.mining.formula}. Work pool remaining: {overview.mining.poolRemaining} NB. Rewards still
                          require verified work and respect the {overview.mining.perUserDailyCap} NB member/day cap,
                          the {overview.earning.dailyIssuanceCap} NB platform/day cap, and revenue coverage.
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        Verified work reward rules
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {overview.earning.rules.map((rule) => (
                          <div key={rule.source} className="flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-sm">
                            <span>{EARNING_SOURCE_LABEL[rule.source] ?? EARNING_SOURCE_LABEL_FALLBACK}</span>
                            <span className="font-semibold">{rule.amount} NB</span>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Rewards are for useful work verified by the platform, not for speculative hashing. If coverage
                        headroom runs low, rewards scale down; the 1 NB = 1 RWF peg never changes.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                        Recent earning events
                      </div>
                      {overview.earningEvents.length === 0 ? (
                        <div className="rounded-2xl border px-4 py-6 text-center text-sm text-muted-foreground">
                          No earning events yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {overview.earningEvents.map((event) => (
                            <div key={event.id} className="flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm">
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-medium">
                                  {EARNING_SOURCE_LABEL[event.source] ?? EARNING_SOURCE_LABEL_FALLBACK}
                                </div>
                                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                                  Ref: {event.workRef} · {formatWhen(event.issuedAt ?? event.createdAt)}
                                </div>
                                {event.refusReason ? (
                                  <div className="mt-0.5 text-xs text-muted-foreground">{event.refusReason}</div>
                                ) : null}
                              </div>
                              <div className="shrink-0 text-right">
                                <div className="font-semibold">{event.amountGranted} NB</div>
                                <Badge variant={event.status === "GRANTED" ? "default" : event.status === "REFUSED" ? "destructive" : "secondary"}>
                                  {event.status}
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </TabsContent>
                </Tabs>
              </>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <a
                href="/solvency"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Public solvency & daily Merkle anchors
                <ExternalLink className="h-3 w-3" />
              </a>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={handleLockWallet}>
                  Lock wallet
                </Button>
                <Button size="sm" onClick={() => setWalletOpen(false)}>
                  Done
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="rounded-2xl border bg-muted/40 px-4 py-4 text-sm">
              <div className="flex items-center gap-2 font-medium">
                <LockKeyhole className="h-4 w-4 text-primary" />
                Unlock wallet
              </div>
              <div className="mt-2 text-muted-foreground">
                Enter your 6-digit wallet PIN to open your balances, send NotsipBooks, and manage redemptions.
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Wallet PIN</div>
              <InputOTP
                maxLength={6}
                value={unlockPin}
                onChange={(value) => setUnlockPin(value.replace(/\D/g, "").slice(0, 6))}
                containerClassName="justify-center"
              >
                <InputOTPGroup>
                  {Array.from({ length: 6 }).map((_, index) => (
                    <InputOTPSlot key={`wallet-unlock-${index}`} index={index} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>

            <Button className="w-full" onClick={() => void handleUnlockWallet()} disabled={submitting}>
              {submitting ? "Unlocking wallet..." : "Open wallet"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, LockKeyhole, ShieldCheck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useApiResource } from "@/hooks/use-api-resource";
import { apiFetch } from "@/lib/api/client";
import { getUserFacingErrorMessage } from "@/lib/errors/user-facing";
import { useAppShell } from "@/components/providers/app-shell-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";

type WalletStatusPayload = {
  wallet: {
    transferPinConfigured: boolean;
    transferPinSetAt: string | null;
  };
};

type WalletSummaryPayload = {
  wallet: {
    id: string;
    balanceNotsip: string;
    balanceNotsipText: string;
    transferPinConfigured: boolean;
    transferPinSetAt: string | null;
  };
  recentTransfers: Array<{
    id: string;
    reference: string;
    amountNotsip: string;
    amountNotsipText: string;
    direction: "OUTGOING" | "INCOMING";
    peer: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
    };
    chatId: string | null;
    createdAt: string;
    note: string | null;
  }>;
};

type WalletStep = "unlock" | "setup" | "wallet";

export function WalletDialog() {
  const { walletOpen, setWalletOpen } = useAppShell();
  const { data: walletStatus, loading: walletStatusLoading, refresh: refreshWalletStatus } = useApiResource<WalletStatusPayload>(
    "/wallet/status",
    {
      enabled: walletOpen,
    },
  );

  const [step, setStep] = useState<WalletStep>("unlock");
  const [unlockPin, setUnlockPin] = useState("");
  const [setupPin, setSetupPin] = useState("");
  const [setupConfirmPin, setSetupConfirmPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [walletSummary, setWalletSummary] = useState<WalletSummaryPayload | null>(null);

  useEffect(() => {
    if (!walletOpen) {
      setStep("unlock");
      setUnlockPin("");
      setSetupPin("");
      setSetupConfirmPin("");
      setWalletSummary(null);
      setSubmitting(false);
    }
  }, [walletOpen]);

  useEffect(() => {
    if (!walletOpen || walletStatusLoading || !walletStatus) {
      return;
    }

    if (walletSummary) {
      setStep("wallet");
      return;
    }

    setStep(walletStatus.wallet.transferPinConfigured ? "unlock" : "setup");
  }, [walletOpen, walletStatus, walletStatusLoading, walletSummary]);

  async function handleUnlockWallet(pinValue = unlockPin) {
    if (pinValue.length !== 6) {
      toast.error("Enter your 6-digit wallet PIN.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = await apiFetch<WalletSummaryPayload>("/wallet/unlock", {
        method: "POST",
        body: {
          pin: pinValue,
        },
      });
      setWalletSummary(payload);
      setUnlockPin("");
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

  return (
    <Dialog open={walletOpen} onOpenChange={setWalletOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Wallet</DialogTitle>
          <DialogDescription>Manage your NotsipBooks from the same secure NotsipBook identity.</DialogDescription>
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
                This 6-digit code protects wallet access and chat transfers on this device.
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
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Confirm wallet PIN</div>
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
        ) : step === "wallet" && walletSummary ? (
          <div className="space-y-5">
            <div className="rounded-3xl border bg-gradient-to-br from-primary/20 via-primary/10 to-card px-5 py-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                <Wallet className="h-4 w-4" />
                NotsipBooks balance
              </div>
              <div className="mt-4 text-3xl font-semibold">{walletSummary.wallet.balanceNotsipText} NB</div>
              <div className="mt-2 text-xs text-muted-foreground">
                Wallet PIN protected {walletSummary.wallet.transferPinSetAt ? `since ${new Date(walletSummary.wallet.transferPinSetAt).toLocaleString()}` : ""}
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Recent transfers</div>
              <div className="space-y-2">
                {walletSummary.recentTransfers.map((transfer) => (
                  <div key={transfer.id} className="flex items-center gap-3 rounded-2xl border px-4 py-3">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={transfer.peer.profilePictureUrl ?? undefined} />
                      <AvatarFallback>{transfer.peer.username.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">@{transfer.peer.username}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {transfer.direction === "OUTGOING" ? "Sent" : "Received"} · {new Date(transfer.createdAt).toLocaleString()}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">FT Id: {transfer.reference}</div>
                    </div>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1 font-semibold">
                        {transfer.direction === "OUTGOING" ? (
                          <ArrowUpRight className="h-4 w-4 text-destructive" />
                        ) : (
                          <ArrowDownLeft className="h-4 w-4 text-primary" />
                        )}
                        <span>{transfer.amountNotsipText} NB</span>
                      </div>
                    </div>
                  </div>
                ))}

                {walletSummary.recentTransfers.length === 0 && (
                  <div className="rounded-2xl border px-4 py-8 text-center text-sm text-muted-foreground">
                    No wallet transfers yet.
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setWalletSummary(null);
                  setUnlockPin("");
                  setStep("unlock");
                }}
              >
                Lock wallet
              </Button>
              <Button onClick={() => setWalletOpen(false)}>Done</Button>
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
                Enter your 6-digit wallet PIN to open your NotsipBooks dashboard.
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

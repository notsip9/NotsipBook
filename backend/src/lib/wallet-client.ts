import { AppError } from "./errors";
import { env } from "./env";

async function walletServiceFetch<T>(path: string, init?: RequestInit) {
  const response = await fetch(new URL(path, env.WALLET_SERVICE_URL), {
    ...init,
    headers: {
      Authorization: `Bearer ${env.INTERNAL_SERVICE_TOKEN}`,
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: string; message?: string; details?: unknown }
      | null;
    throw new AppError(
      payload?.message ?? "Wallet service request failed.",
      response.status,
      payload?.error ?? "WALLET_SERVICE_ERROR",
      payload?.details,
    );
  }

  return (await response.json()) as T;
}

export function getWalletSummaryForUser(userId: string) {
  return walletServiceFetch<{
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
  }>(`/internal/users/${userId}/wallet`);
}

export function getWalletStatusForUser(userId: string) {
  return walletServiceFetch<{
    wallet: {
      transferPinConfigured: boolean;
      transferPinSetAt: string | null;
    };
  }>(`/internal/users/${userId}/wallet/status`);
}

export function setWalletTransferPinForUser(input: {
  userId: string;
  pin: string;
  confirmPin?: string;
  currentPin?: string;
}) {
  return walletServiceFetch<{
    wallet: {
      id: string;
      balanceNotsip: string;
      balanceNotsipText: string;
      transferPinConfigured: boolean;
      transferPinSetAt: string | null;
    };
  }>(`/internal/users/${input.userId}/wallet/pin`, {
    method: "POST",
    body: JSON.stringify({
      pin: input.pin,
      confirmPin: input.confirmPin,
      currentPin: input.currentPin,
    }),
  });
}

export function unlockWalletForUser(input: {
  userId: string;
  pin: string;
}) {
  return walletServiceFetch<{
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
  }>(`/internal/users/${input.userId}/wallet/unlock`, {
    method: "POST",
    body: JSON.stringify({
      pin: input.pin,
    }),
  });
}

export function createWalletChatTransfer(input: {
  senderId: string;
  chatId: string;
  amount: string | number;
  pin: string;
}) {
  return walletServiceFetch<{
    wallet: {
      id: string;
      balanceNotsip: string;
      balanceNotsipText: string;
      transferPinConfigured: boolean;
      transferPinSetAt: string | null;
    };
    transfer: {
      id: string;
      reference: string;
      amountNotsip: string;
      senderId: string;
      recipientId: string;
      createdAt: string;
    };
    recipient: {
      id: string;
      username: string;
      profilePictureUrl: string | null;
    };
  }>("/internal/transfers/chat", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

import { AppError } from "./errors";
import { env } from "./env";

const WALLET_REQUEST_TIMEOUT_MS = 5000;

async function walletServiceFetch<T>(path: string, init?: RequestInit) {
  let response: Response;

  try {
    response = await fetch(new URL(path, env.WALLET_SERVICE_URL), {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(WALLET_REQUEST_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${env.INTERNAL_SERVICE_TOKEN}`,
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    // Network failure, connection refused, DNS failure, or timeout/abort.
    throw new AppError(
      "Wallet is temporarily unavailable. Please try again later.",
      503,
      "WALLET_UNAVAILABLE",
    );
  }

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
  clientRequestId?: string | null;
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

export type AgentOperationResult = {
  operation: {
    id: string;
    reference: string;
    type: "CASH_IN" | "CASH_OUT" | "FLOAT_ADJUSTMENT" | "CASH_ADJUSTMENT" | "REVERSAL";
    status: "COMPLETED" | "REVERSED";
    agentId: string | null;
    customerId: string | null;
    initiatedById: string;
    originalOperationId: string | null;
    amountNotsip: string;
    cashAmountRwf: string;
    feeNotsip: string;
    commissionNotsip: string;
    externalReference: string | null;
    note: string | null;
    reversedAt: string | null;
    createdAt: string;
  };
  customer?: {
    id: string;
    username: string;
  };
  customerWallet?: {
    id: string;
    balanceNotsip: string;
  };
  agentLiquidity: {
    cashBalanceRwf: string;
    floatBalanceNotsip: string;
  };
};

export function getAgentOperationsDashboard(agentId: string) {
  return walletServiceFetch<{
    agent: {
      id: string;
      agentCode: string;
      businessName: string;
      shopName: string | null;
      tier: "STANDARD" | "SILVER" | "GOLD" | "DISTRIBUTOR";
      status: "PENDING" | "ACTIVE" | "SUSPENDED" | "CLOSED";
      kycStatus: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
      user: {
        id: string;
        username: string;
        profilePictureUrl: string | null;
      };
      liquidity: {
        cashBalanceRwf: string;
        floatBalanceNotsip: string;
      };
      commissionPlan: {
        id: string;
        name: string;
        depositBps: number;
        withdrawalBps: number;
      } | null;
    };
    today: Array<{
      type: string;
      count: number;
      amountNotsip: string;
      cashAmountRwf: string;
      commissionNotsip: string;
    }>;
    pendingCommissionNotsip: string;
    recentOperations: Array<AgentOperationResult["operation"] & {
      customer: {
        id: string;
        username: string;
      } | null;
    }>;
  }>(`/internal/agents/${agentId}/dashboard`);
}

export function createAgentWalletOperation(input: {
  type: "CASH_IN" | "CASH_OUT";
  agentId: string;
  customerId: string;
  initiatedById: string;
  clientRequestId: string;
  amountNotsip: string | number;
  cashAmountRwf: string | number;
  externalReference?: string;
  note?: string;
}) {
  return walletServiceFetch<AgentOperationResult>("/internal/agent-operations", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function adjustAgentWalletLiquidity(input: {
  agentId: string;
  initiatedById: string;
  clientRequestId: string;
  balanceType: "CASH_RWF" | "FLOAT_NOTSIP";
  direction: "DEBIT" | "CREDIT";
  amount: string | number;
  note: string;
}) {
  return walletServiceFetch<AgentOperationResult>("/internal/agent-liquidity/adjust", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function reverseAgentWalletOperation(input: {
  operationId: string;
  reversedById: string;
  reason: string;
}) {
  return walletServiceFetch<AgentOperationResult>(
    `/internal/agent-operations/${input.operationId}/reverse`,
    {
      method: "POST",
      body: JSON.stringify({
        reversedById: input.reversedById,
        reason: input.reason,
      }),
    },
  );
}

export function creditWalletForMobileMoney(input: {
  userId: string;
  amountNotsip: string | number;
  reference: string;
  provider?: string;
  metadata?: Record<string, unknown>;
}) {
  return walletServiceFetch<{
    credited: boolean;
    alreadyProcessed: boolean;
    operationId: string;
    wallet: {
      id: string;
      balanceNotsip: string;
      balanceNotsipText: string;
      transferPinConfigured: boolean;
      transferPinSetAt: string | null;
    };
  }>("/internal/momo/credit", {
    method: "POST",
    body: JSON.stringify({
      userId: input.userId,
      amountNotsip: input.amountNotsip,
      reference: input.reference,
      provider: input.provider ?? "MTN_MOMO",
      metadata: input.metadata,
    }),
  });
}

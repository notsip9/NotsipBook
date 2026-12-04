import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env";
import { AppError } from "../errors";

export type ProviderTransactionStatus = "PENDING" | "SUCCESSFUL" | "FAILED";

export interface RequestToPayInput {
  referenceId: string;
  amount: string;
  currency: string;
  payerMsisdn: string;
  payerMessage?: string;
  payeeNote?: string;
  callbackUrl?: string;
}

export interface RequestToPayResult {
  referenceId: string;
  status: "PENDING";
  raw: unknown;
}

export interface ProviderTransactionState {
  referenceId: string;
  status: ProviderTransactionStatus;
  providerStatus: string | null;
  reason: string | null;
  raw: unknown;
}

export interface PaymentProviderAdapter {
  readonly provider: string;
  isConfigured(): boolean;
  requestToPay(input: RequestToPayInput): Promise<RequestToPayResult>;
  getTransactionStatus(referenceId: string): Promise<ProviderTransactionState>;
}

export class ProviderRequestError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 502, "PAYMENT_PROVIDER_ERROR", details);
  }
}

export function isMomoConfigured(config: {
  enabled: boolean;
  subscriptionKey?: string;
  apiUserId?: string;
  apiKey?: string;
}) {
  return (
    config.enabled &&
    Boolean(config.subscriptionKey && config.apiUserId && config.apiKey)
  );
}

type TokenCache = {
  accessToken: string;
  expiresAt: number;
};

const TOKEN_SAFETY_WINDOW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

function requireProviderConfig() {
  if (!env.MTN_SUBSCRIPTION_KEY || !env.MTN_API_USER_ID || !env.MTN_API_KEY) {
    throw new ProviderRequestError(
      "Mobile money payments are not configured yet. Please try again later.",
    );
  }

  return {
    subscriptionKey: env.MTN_SUBSCRIPTION_KEY,
    apiUserId: env.MTN_API_USER_ID,
    apiKey: env.MTN_API_KEY,
    baseUrl: env.MTN_MOMO_BASE_URL.replace(/\/+$/, ""),
    targetEnvironment: env.MTN_TARGET_ENVIRONMENT,
  };
}

export function normalizeMsisdn(rawMsisdn: string) {
  const digits = String(rawMsisdn ?? "").replace(/\D/g, "");
  if (!digits) {
    return "";
  }

  if (digits.startsWith("0") && digits.length === 10) {
    return `${env.MTN_DEFAULT_COUNTRY_CODE}${digits.slice(1)}`;
  }

  return digits;
}

export function buildCallbackSignature(referenceId: string) {
  const secret = env.MTN_CALLBACK_SECRET ?? env.INTERNAL_SERVICE_TOKEN;
  return createHmac("sha256", secret).update(referenceId).digest("hex");
}

export function verifyCallbackSignature(referenceId: string, signature: string) {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  const expected = Buffer.from(buildCallbackSignature(referenceId), "hex");
  const provided = Buffer.from(signature, "hex");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export function buildCallbackUrl(referenceId: string) {
  const baseUrl = env.MTN_CALLBACK_BASE_URL ?? env.MTN_CALLBACK_HOST;
  if (!baseUrl) {
    return undefined;
  }

  const normalizedBase = /^https?:\/\//.test(baseUrl) ? baseUrl : `https://${baseUrl}`;
  return `${normalizedBase.replace(/\/+$/, "")}/v1/payments/momo/callback/${referenceId}/${buildCallbackSignature(referenceId)}`;
}

function mapProviderStatus(rawStatus: string | null | undefined): ProviderTransactionStatus {
  const normalized = String(rawStatus ?? "").trim().toUpperCase();
  if (normalized === "SUCCESSFUL" || normalized === "SUCCESS") {
    return "SUCCESSFUL";
  }

  if (normalized === "FAILED" || normalized === "REJECTED" || normalized === "TIMEOUT") {
    return "FAILED";
  }

  return "PENDING";
}

async function parseProviderResponse(response: Response) {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function extractProviderMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of ["message", "error", "reason", "code"]) {
      if (typeof record[key] === "string" && record[key]) {
        return String(record[key]);
      }
    }
  }

  return fallback;
}

export class MomoCollectionsAdapter implements PaymentProviderAdapter {
  readonly provider = "MTN_MOMO";

  private tokenCache: TokenCache | null = null;

  isConfigured() {
    return isMomoConfigured({
      enabled: env.MTN_MOMO_ENABLED,
      subscriptionKey: env.MTN_SUBSCRIPTION_KEY,
      apiUserId: env.MTN_API_USER_ID,
      apiKey: env.MTN_API_KEY,
    });
  }

  private async getAccessToken() {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now() + TOKEN_SAFETY_WINDOW_MS) {
      return this.tokenCache.accessToken;
    }

    const config = requireProviderConfig();
    const basicAuth = Buffer.from(`${config.apiUserId}:${config.apiKey}`).toString("base64");
    let response: Response;

    try {
      response = await fetch(`${config.baseUrl}/collection/token/`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Ocp-Apim-Subscription-Key": config.subscriptionKey,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new ProviderRequestError(
        "Could not reach the mobile money provider. Please try again shortly.",
        { cause: error instanceof Error ? error.message : String(error) },
      );
    }

    const payload = await parseProviderResponse(response);

    if (!response.ok) {
      throw new ProviderRequestError(
        "Mobile money authentication failed. Please try again later.",
        { status: response.status, payload },
      );
    }

    const token =
      payload && typeof payload === "object" && "access_token" in payload
        ? String((payload as { access_token?: unknown }).access_token ?? "")
        : "";
    const expiresIn =
      payload && typeof payload === "object" && "expires_in" in payload
        ? Number((payload as { expires_in?: unknown }).expires_in ?? 0)
        : 0;

    if (!token) {
      throw new ProviderRequestError("Mobile money provider did not return an access token.");
    }

    this.tokenCache = {
      accessToken: token,
      expiresAt: Date.now() + Math.max(expiresIn, 60) * 1000,
    };

    return token;
  }

  async requestToPay(input: RequestToPayInput): Promise<RequestToPayResult> {
    const config = requireProviderConfig();
    const accessToken = await this.getAccessToken();
    const callbackUrl = input.callbackUrl ?? buildCallbackUrl(input.referenceId);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": config.subscriptionKey,
      "X-Reference-Id": input.referenceId,
      "X-Target-Environment": config.targetEnvironment,
    };

    if (callbackUrl) {
      headers["X-Callback-Url"] = callbackUrl;
    }

    let response: Response;

    try {
      response = await fetch(`${config.baseUrl}/collection/v1_0/requesttopay`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          amount: Number(input.amount).toFixed(2),
          currency: input.currency,
          externalId: input.referenceId,
          payer: {
            partyIdType: "MSISDN",
            partyId: normalizeMsisdn(input.payerMsisdn),
          },
          payerMessage: input.payerMessage ?? "NotsipBook deposit",
          payeeNote: input.payeeNote ?? "NotsipBook wallet deposit",
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new ProviderRequestError(
        "Could not reach the mobile money provider. Please try again shortly.",
        { cause: error instanceof Error ? error.message : String(error) },
      );
    }

    const payload = await parseProviderResponse(response);

    // 202 Accepted means the request was queued. 409 means the reference id already exists,
    // which is safe to treat as pending because our own reference ids are unique.
    if (response.status === 202 || response.status === 409) {
      return {
        referenceId: input.referenceId,
        status: "PENDING",
        raw: payload,
      };
    }

    throw new ProviderRequestError(
      extractProviderMessage(payload, "The mobile money provider rejected this deposit."),
      { status: response.status, payload },
    );
  }

  async getTransactionStatus(referenceId: string): Promise<ProviderTransactionState> {
    const config = requireProviderConfig();
    const accessToken = await this.getAccessToken();
    let response: Response;

    try {
      response = await fetch(
        `${config.baseUrl}/collection/v1_0/requesttopay/${encodeURIComponent(referenceId)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Ocp-Apim-Subscription-Key": config.subscriptionKey,
            "X-Target-Environment": config.targetEnvironment,
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
    } catch (error) {
      throw new ProviderRequestError(
        "Could not reach the mobile money provider. Please try again shortly.",
        { cause: error instanceof Error ? error.message : String(error) },
      );
    }

    const payload = await parseProviderResponse(response);

    if (!response.ok) {
      throw new ProviderRequestError(
        extractProviderMessage(payload, "Could not verify the mobile money transaction."),
        { status: response.status, payload },
      );
    }

    const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
    const providerStatus = typeof record.status === "string" ? record.status : null;
    const reason =
      typeof record.reason === "string"
        ? record.reason
        : typeof record.financialTransactionId === "string"
          ? null
          : null;

    return {
      referenceId,
      status: mapProviderStatus(providerStatus),
      providerStatus,
      reason,
      raw: payload,
    };
  }
}

export const momoProvider: PaymentProviderAdapter = new MomoCollectionsAdapter();

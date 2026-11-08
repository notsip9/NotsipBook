# MTN MoMo Collections Integration

NotsipBook collects mobile money deposits through the MTN MoMo Collections API and
credits them to the user's NotsipBook wallet after the provider confirms a successful
transaction.

The implementation lives in:

- `backend/src/lib/momo/adapter.ts` — `PaymentProviderAdapter` and `MomoCollectionsAdapter`.
- `backend/src/modules/payments/routes.ts` — deposit, status, refresh, and callback routes.
- `wallet-service/src/lib/wallet-ledger.ts` — idempotent `creditExternalDeposit`.
- `prisma/schema.prisma` — `MobileMoneyTransaction`.

## Environment map (Railway service `NotsipBook-api`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `MTN_MOMO_ENABLED` | yes | Feature flag for the integration. |
| `MTN_MOMO_BASE_URL` | yes | `https://sandbox.momodeveloper.mtn.com` for sandbox, production proxy host when live. |
| `MTN_TARGET_ENVIRONMENT` | yes | `sandbox` for testing; the Rwanda production target after go-live approval. |
| `MTN_SUBSCRIPTION_KEY` | yes | Collections product subscription key (`Ocp-Apim-Subscription-Key`). |
| `MTN_API_USER_ID` | yes | API user UUID created for this integration. |
| `MTN_API_KEY` | yes | API key issued for that API user. |
| `MTN_CALLBACK_HOST` | yes | Hostname registered as `providerCallbackHost` when the API user was created. |
| `MTN_CALLBACK_BASE_URL` | recommended | Public HTTPS origin used to build `X-Callback-Url`. |
| `MTN_CALLBACK_SECRET` | recommended | HMAC secret for transaction-specific callback URLs. |
| `MTN_CALLBACK_IP_ALLOWLIST` | optional | Comma-separated MTN callback IPs. Empty means no IP filter (sandbox). |
| `MTN_DEFAULT_CURRENCY` | yes | `EUR` in the global sandbox; `RWF` for Rwanda production. |
| `MTN_DEFAULT_COUNTRY_CODE` | yes | `250` for Rwanda. |
| `MTN_BUSINESS_NUMBER` | optional | Business MSISDN used for reconciliation/reporting. |

Credentials are stored only in Railway variables and in a local private temp file used
during provisioning. Never commit them to this repository or to the shared workspace.

## API routes

- `POST /v1/payments/momo/deposits` — authenticated; creates a `MobileMoneyTransaction`
  in `PENDING`, then calls MTN `requesttopay`. Accepts an optional `Idempotency-Key`
  header. Body: `amount`, optional `currency`, `payerMsisdn`, optional messages.
- `GET /v1/payments/momo/deposits/:id` — authenticated owner lookup.
- `POST /v1/payments/momo/deposits/:id/refresh` — authenticated owner lookup; polls the
  provider status and applies the wallet credit when successful.
- `POST /v1/payments/momo/callback/:referenceId/:signature` — public MTN callback.
  The signature is an HMAC-SHA256 of the reference id. The callback is acknowledged
  immediately and the provider status endpoint remains the source of truth.

## Security checklist

- Credentials are read from environment variables and never logged.
- Access tokens are cached only for their lifetime; token values are never logged.
- Callback URLs carry a transaction-specific HMAC path parameter.
- Optional IP allowlist for MTN callback sources.
- Callback payloads are not trusted; every status is re-checked against MTN.
- `X-Reference-Id` is generated server-side as a UUID and persisted before the request.
- Wallet credit is idempotent by transaction reference, using `WalletOperation.clientRequestId`.
- `202 Accepted` is treated as pending, never success.

## Sandbox verification

MTN's global sandbox uses EUR and test MSISDNs such as `46733123450`. The deposit flow
should be tested with one of those numbers until the Rwanda production target is enabled.
A successful sandbox request returns `202`, and the transaction remains `PENDING` until
the provider status endpoint reports `SUCCESSFUL`.

## Go-live checklist

1. Complete MTN Rwanda go-live approval for the Collections product.
2. Replace sandbox credentials with production credentials in Railway.
3. Set `MTN_TARGET_ENVIRONMENT` to the Rwanda production environment and
   `MTN_DEFAULT_CURRENCY=RWF`.
4. Register the production callback URL with MTN and populate
   `MTN_CALLBACK_IP_ALLOWLIST` with MTN's published ranges.
5. Run a small live deposit, verify the wallet ledger, and reconcile against the MTN
   statement before enabling the feature for all users.
6. Schedule daily reconciliation and alert on stuck `PENDING` transactions.

## Revenue-share note

Recruitment revenue-share agreements are calculated only from **net collected revenue**
after provider fees, refunds, chargebacks, and documented direct costs. The written
agreement must define attribution, expense deductions, payment timing, dispute
resolution, and termination before any work begins. No guaranteed earnings are promised.

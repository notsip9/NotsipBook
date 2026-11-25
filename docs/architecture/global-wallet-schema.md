# Global Wallet Database Schema and Additive Migration Design

**Status:** Proposed architecture; approval required before schema/code migration  
**Parent:** https://github.com/notsip9/NotsipBook/issues/61  
**Decisions:** Global-first; no launch country selected; full wallet and agent platform; hybrid ownership; NotsipBooks are separate internal credits, not fiat.

## 1. Non-negotiable value boundary

NotsipBook has two distinct value domains:

1. **Fiat funds** — actual currency-denominated customer funds (RWF, USD, EUR, etc.). Each currency has separate accounts. Custody, safeguarding and regulated payment services are provided by an appropriately authorized NotsipBook entity or regulated partner as required.
2. **NotsipBooks credits** — a platform-specific internal credit asset. It is not fiat, not an e-money balance by default, has no implicit exchange rate, and cannot be described as cash, a bank deposit or withdrawable money. Issuance, sale, redemption, expiry, transferability, promotional credits and consumer terms require separate policy and legal review.

Never store both value types in the same account or journal. Never convert credits to fiat implicitly. Any future conversion product must be a separate authorized transaction with explicit policy, quote, pricing, limits, disclosures and accounting entries.

## 2. Monetary representation

- Store amounts as integer minor units using PostgreSQL NUMERIC(38,0) / Prisma Decimal(38,0), never binary floating point.
- Each asset definition carries its scale. Fiat scale follows maintained ISO 4217 metadata; currencies may have 0, 2 or 3 fractional digits.
- Internal credits use a separate asset code, proposed as NTSIP_CREDIT, scale 2 to preserve current display precision. This does not imply redeemability.
- Every ledger account and journal entry belongs to exactly one asset.
- Journal amounts are positive; DEBIT or CREDIT conveys direction.
- FX uses an explicit quote and execution record with source/target assets, amounts, rate, provider, fees, expiry and execution reference. Each currency leg balances separately through FX clearing accounts.
- Currency rounding rules belong in the asset/provider policy, not UI code.

## 3. Target logical schema

The following is a logical model, not yet compile-ready Prisma syntax. Exact relation syntax, indexes, constraints and SQL are finalized in a reviewed schema PR.

### A. Asset catalogue

**AssetDefinition**
- id UUID primary key
- code VARCHAR(32) unique: RWF, USD, EUR, NTSIP_CREDIT
- kind: FIAT or INTERNAL_CREDIT
- currencyCode CHAR(3), nullable; required only for fiat
- scale SMALLINT, validated per asset policy
- displayName, symbol, status, transferable, redeemable, metadata, timestamps
- Fiat assets require a valid ISO 4217 code and explicit scale.
- Internal credits have no ISO currency code and no implied fiat parity.
- Retired assets remain queryable; never delete assets referenced by historical journals.

Seed only NTSIP_CREDIT initially. Currency definitions are reference data; they do not activate any country or payment capability.

### B. Jurisdiction and product policy

**Jurisdiction**
- id, countryCode CHAR(2) unique (ISO 3166-1 alpha-2), name, status, timestamps.

**JurisdictionProductPolicy**
- id, jurisdictionId, productCode
- status: DISABLED, DESIGN, PARTNER_REQUIRED, APPROVED, SUSPENDED
- policyVersion, effectiveFrom, effectiveTo
- legalEntityId, licensedPartnerId
- config JSONB: KYC tiers, limits, fees, disclosures, payroll rules, data residency/retention and agent requirements
- Enforce one active policy per jurisdiction/product/version.

A country record does not mean NotsipBook is authorized there. Products default to disabled.

### C. Partner and payment routing

**FinancialPartner**
- legal counterparty identity, type (BANK, PSP, EMI, ACQUIRER, FX_PROVIDER, PAYROLL_PROVIDER, CASH_NETWORK), registered jurisdiction, legal entity, due-diligence status, contract status, approved product scopes, settlement arrangements and audit metadata.

**ProviderConnection**
- partner, jurisdiction, provider code, environment (SANDBOX or PRODUCTION), supported capabilities/currencies/directions, status, external account references, webhook secret reference, timeout/retry policy and effective dates
- Unique partner + jurisdiction + provider code + environment.
- Store secret-manager references only, never raw credentials.
- Production connections require explicit approval and default disabled.

**PaymentRoute**
- product/capability + jurisdiction + asset + provider connection + priority + limits + status.
- Routing validates jurisdiction policy, partner status, currency, transaction type, customer tier and amount.

### D. Wallet ownership and pockets

Retain existing WalletAccount during transition as the legacy NotsipBooks-credit account and PIN owner. Do not repurpose balanceNotsip for fiat.

**WalletPocket**
- id, userId, assetId, ledgerAccountId unique
- status ACTIVE, FROZEN or CLOSED; timestamps
- Unique userId + assetId for one pocket per customer per asset unless a later product requires named pockets.
- A customer can have one Notsip credit pocket and separate RWF/USD/etc. fiat pockets.

**LegacyWalletMapping**
- id, walletAccountId unique, walletPocketId unique
- migrationState PENDING, RECONCILED or CUTOVER
- legacyBalanceSnapshot, snapshotAt, openingJournalTransactionId, reconciledAt, migrationRunId
- Provides explicit, auditable mapping from old wallet_accounts to the NTSIP_CREDIT pocket.

Keep transfer PIN hashes in the existing wallet account initially. Do not copy authentication secrets into accounting records.

### E. Accounting core — source of truth

**LedgerAccount**
- id, unique code, name, assetId, accountType, normalSide DEBIT/CREDIT
- optional owner references via explicit nullable foreign keys or a validated owner table; avoid unvalidated polymorphic IDs
- status OPEN, FROZEN or CLOSED; timestamps
- Account types include customer available liability, customer held liability, partner settlement, safeguarding control, agent cash-on-hand, agent electronic float, commission payable, platform fee revenue, partner fee expense, FX clearing, migration clearing and internal-credit issuance/contra accounts.

**JournalTransaction**
- id, unique reference, transactionType, status DRAFT/POSTED/REVERSED
- businessTransactionId, idempotencyScope, idempotencyKey, description, actorUserId, jurisdictionId, policyVersion
- postedAt, reversalOfId, metadata, timestamps
- Unique idempotencyScope + idempotencyKey when present.
- Posted journals are immutable. Corrections use a linked reversing journal, never UPDATE/DELETE.

**JournalEntry**
- id, journalTransactionId, ledgerAccountId, assetId
- side DEBIT/CREDIT
- amountMinor NUMERIC(38,0), CHECK greater than zero
- sequence, memo, metadata, createdAt
- At least two entries per posted journal.
- All entries in one journal must use one asset and sum of debits must equal sum of credits.
- Enforce through a single posting service plus PostgreSQL deferred constraint trigger or controlled stored procedure; an ordinary row CHECK cannot enforce a cross-row sum.
- Unique journalTransactionId + sequence.

**LedgerAccountBalance** — derived projection, not independent truth
- ledgerAccountId primary key, postedBalanceMinor NUMERIC(38,0), version BIGINT, updatedAt
- Updated atomically with posting under row locks or optimistic version checks.
- Scheduled reconciliation recomputes from posted entries and raises exceptions on drift.
- Customer available and held funds use separate ledger accounts; do not derive spendable balance from a mutable UI field.

### F. Transaction orchestration

**FinancialTransaction**
- id, unique reference, type: P2P, CASH_IN, CASH_OUT, BANK_TRANSFER, MOBILE_MONEY, PAYROLL, MERCHANT_PAYMENT, REFUND, REVERSAL, FX, INTERNAL_CREDIT_TRANSFER, INTERNAL_CREDIT_ISSUANCE, etc.
- assetId, amountMinor, feeMinor, status: CREATED, REQUIRES_ACTION, AUTHORIZED, SUBMITTED, PENDING, UNKNOWN, SETTLED, FAILED, CANCELLED, REVERSED, PARTIALLY_REVERSED
- sourceWalletPocketId, destinationWalletPocketId, jurisdictionId, policyVersion, providerConnectionId
- idempotencyScope, idempotencyKey, requestHash, timestamps, completedAt
- Unique idempotencyScope + idempotencyKey. Same key with different request hash is a conflict.
- Explicit state transitions. A timeout becomes UNKNOWN until status inquiry/callback resolves it; never automatically FAILED.

**PaymentAttempt**
- financialTransactionId, providerConnectionId, attemptNumber, providerReference, status, request/response hashes, timestamps, failure code, settlement reference.
- Do not store full PAN, credentials or unnecessary sensitive payloads.

**ProviderEventInbox**
- providerConnectionId, externalEventId, eventType, payloadHash, normalized safe payload, receivedAt, processedAt, processingStatus
- Unique providerConnectionId + externalEventId; validate signatures and replay protection before processing.

**FXQuote / FXExecution**
- sourceAsset, targetAsset, sourceAmountMinor, targetAmountMinor, exact rate representation, fees, provider, quote reference, expiry, acceptedAt, executedAt, linked transaction IDs.
- Two separately balanced asset journals linked to one FX execution. No floating-point arithmetic.

Reuse AppOutboxEvent where appropriate for transactional outbound events. Add a separate provider-event inbox; an outbox is not a webhook inbox.

### G. Agent network

Retain AgentProfile as the user/agent identity and onboarding root during transition.

**AgentOutlet**
- id, agentProfileId, jurisdictionId, legal business identity, trading name, structured address, optional coordinates, operating hours, outlet type, registration/licence identifiers, approval state, contract state, partner approval reference, opened/closed timestamps.
- One agent identity may manage multiple outlets. Every outlet is jurisdiction-scoped.
- Restrict access to sensitive location and identity data.

**AgentAssetAccount**
- id, agentOutletId, assetId, cashLedgerAccountId, electronicFloatLedgerAccountId, status, timestamps.
- Cash-on-hand and electronic float are separate ledger accounts in the same fiat asset/currency. They are not Notsip credits and cannot be interchanged without a recorded transaction.

**AgentApproval**
- outlet, approving principal/partner/regulator reference, approved services, limits profile, agreement version, due-diligence state, effective/expiry dates, evidence references and reviewer audit.
- No cash service until required approvals are active.

**AgentLimitProfile / AgentLimitCounter**
- per country/product/agent tier: single transaction, daily, monthly, velocity, cash inventory, float and customer-tier limits.
- Counters update atomically; limits are enforced server-side before posting. No agent/client override.

**AgentCommissionAccrual**
- agent/outlet, operation, asset, amountMinor, status, payable journal reference and payout transaction reference.
- Commission is an accounting liability until validly paid.

### H. Compliance and audit

Add linked records for KYC cases and evidence references, risk decisions and policy versions, monitoring alerts/cases, consent/disclosure versions, complaints/disputes/refunds, maker-checker approvals and immutable admin audit. Do not copy raw KYC documents, secrets, complete provider payloads or card data into generic JSON metadata.

## 4. Relationship overview

~~~text
User
 ├── Legacy WalletAccount ── LegacyWalletMapping ── WalletPocket (NTSIP_CREDIT)
 └── WalletPocket (one per asset)
        └── LedgerAccount
              └── LedgerAccountBalance (projection)

AssetDefinition
 ├── WalletPocket
 ├── LedgerAccount
 ├── JournalEntry
 ├── FinancialTransaction
 ├── AgentAssetAccount
 └── FXQuote

JournalTransaction
 └── JournalEntry (2+; balanced by asset)

FinancialTransaction
 ├── PaymentAttempt ── ProviderConnection ── FinancialPartner
 ├── ProviderEventInbox
 ├── JournalTransaction(s)
 └── FXExecution

Jurisdiction
 ├── JurisdictionProductPolicy
 ├── ProviderConnection / PaymentRoute
 └── AgentOutlet ── AgentAssetAccount ── LedgerAccount

AgentProfile
 └── AgentOutlet
      ├── AgentApproval
      ├── AgentLimitProfile / AgentLimitCounter
      ├── AgentAssetAccount
      └── AgentCommissionAccrual
~~~

## 5. Additive migration plan — no destructive migration

This design does not authorize production schema changes.

### M0 — baseline and backup
- Pin schema commit and Prisma version.
- Verify production backup/restore and point-in-time recovery.
- Inventory row counts, nullability, constraints, indexes and foreign keys.
- Capture read-only balances and counts by legacy wallet, transfer, operation and agent liquidity.
- Reconcile legacy balances to legacy ledger history and transfer/operation records. Classify discrepancies; no silent correction.
- Confirm NotsipBooks issuance, transfer and redemption terms.

**Exit:** signed baseline snapshot, backup restore evidence, discrepancy register and approved opening-balance method.

### M1 — additive asset and jurisdiction tables
- Add AssetKind and status enums.
- Create AssetDefinition and Jurisdiction.
- Seed exactly one internal asset NTSIP_CREDIT, scale 2, explicitly non-fiat.
- Do not seed or activate any country product.
- No existing table or API behavior changes.

**Exit:** migration succeeds on a production-sized restored copy.

### M2 — add ledger/accounting tables
- Create LedgerAccount, JournalTransaction, JournalEntry and LedgerAccountBalance.
- Implement posting service with per-asset balancing and immutability.
- Add WalletPocket and LegacyWalletMapping.
- Seed chart-of-account templates for internal credit and fiat asset types, but do not create live customer fiat accounts.
- Do not drop, rename or reinterpret existing balance columns.

**Exit:** tests prove journal balance, immutable posting, reversal, concurrency, uniqueness and projection reconciliation.

### M3 — legacy credit mapping and controlled shadow ledger
- Generate one NTSIP_CREDIT pocket per existing WalletAccount.
- Create corresponding customer-credit liability ledger account.
- Snapshot balanceNotsip and create an opening journal against internal-credit migration clearing/issuance control only after source balance reconciliation and issuance policy approval.
- Record migration run ID, snapshot hash, opening journal and reconciliation result.
- Legacy WalletLedgerEntry may be imported as reference/audit history; do not pretend incomplete entries are balanced double-entry journals.
- New credit transfers dual-write legacy projection and new journal in one database transaction. Fiat flows must not use this compatibility path.

**Exit:** every legacy account maps exactly once; opening journal matches approved balance snapshot; daily old/new parity is exact; no unexplained differences.

### M4 — transaction and provider tables
- Add FinancialTransaction, PaymentAttempt, ProviderConnection, PaymentRoute and ProviderEventInbox.
- Keep MobileMoneyTransaction as legacy provider-specific record; add nullable mapping to FinancialTransaction and ProviderConnection.
- Backfill only stable references and known fields. Do not infer currency or settlement success from legacy defaults.
- Sandbox only; production provider connections disabled.

**Exit:** idempotency, callback signature/replay, timeout/UNKNOWN, status inquiry and settlement matching tests pass.

### M5 — generalized agent model
- Add AgentOutlet, AgentApproval, AgentAssetAccount, AgentLimitProfile, AgentLimitCounter and AgentCommissionAccrual.
- Keep AgentProfile, AgentLiquidityAccount, WalletOperation, AgentLiquidityEntry and AgentCommissionEntry intact.
- Add optional mappings from legacy agent profiles/liquidity to new outlets and asset accounts.
- Initial mappings are unverified, with no live limits or permission to transact.
- RWF and Notsip liquidity fields remain legacy values; never auto-convert them or assume 1:1 parity.
- Replace Rwanda-specific fields only after all consumers migrate and a separate destructive-migration approval.

**Exit:** mapped agent balances reconcile; cash and e-float are separate accounts by currency; approvals and server-side limits pass tests.

### M6 — read cutover and legacy retirement (separate approval)
- Enable new ledger reads for internal credits behind a feature flag after parity evidence.
- If mismatch exceeds zero minor units, stop cutover, revert reads and open an incident.
- After a stable period and complete consumer inventory, stop legacy writes.
- Keep old columns/tables read-only for an agreed retention window.
- Drop/rename legacy schema only in a later separately reviewed and approved migration.

## 6. Required accounting invariants

1. Every posted journal has at least two entries.
2. Debits equal credits for each asset within each journal.
3. Journal-entry asset matches ledger-account asset.
4. Posted entries cannot be edited/deleted; reversals are new linked journals.
5. Idempotency scope/key is unique; changed request hash conflicts.
6. Timeout never causes an automatic second payment.
7. Customer available funds cannot become negative absent a separately approved credit facility.
8. Held funds are not spendable.
9. Fiat and internal credits never share an account or journal.
10. No implicit FX, rounding or 1:1 parity.
11. Agent cash and e-float are separate and reconcile to cash counts/partner statements.
12. Fees and commissions have explicit balanced counterpart entries.
13. Every external settlement has a partner reference and reconciliation state.
14. Balance projections equal journal-derived balances.
15. Administrative adjustments require maker-checker approval and audit.

## 7. Required test matrix

- Zero-, two- and three-decimal currencies and rounding boundaries.
- Internal-credit transfer cannot target a fiat pocket and vice versa.
- Duplicate idempotency key with same payload returns same result; changed payload conflicts.
- Concurrent debits cannot overspend.
- Callback replay and invalid signature rejected.
- Provider timeout remains UNKNOWN until status query/callback.
- Partial and full reversals preserve original journals.
- FX quote expiry, precision, fees and both asset legs balance.
- Cash-in/out moves agent cash and electronic float correctly and reconciles.
- Expired/suspended KYC, contract, approval or limit denies agent transaction.
- Missing treasury configuration fails closed; no fee debit without matching credit.
- Legacy opening-balance mapping is exact and rerunnable without duplicate journals.
- Projection parity and recovery after interrupted migration.
- Backup restore and migration rehearsal on production-sized copy.

## 8. Operations and security

- DB transactions, row locks/optimistic versions, unique constraints and transactional outbox.
- Managed secret storage; DB stores secret references only.
- Encryption in transit/at rest, restricted staff access and audit of high-risk reads.
- Signed webhooks, replay protection, rate limits, agent device binding and MFA.
- No direct SQL balance edits or agent-side overrides.
- Daily settlement/safeguarding and agent-liquidity reconciliation; alert on unexplained differences.
- Dual control for treasury, manual journals, limit changes, agent float funding and high-risk reversals.
- Incident, dispute, mistaken-payment, complaint, cash-loss and continuity procedures.

## 9. Decisions still required before implementation

1. NotsipBooks issuance: purchased, earned/promotional, admin-issued or controlled combination; expiry, transferability and refund policy; is redemption prohibited?
2. Accounting treatment and legal terms for credits, reviewed by qualified counsel/accounting advisers.
3. Whether fiat pockets are custodial sub-ledgers of a licensed partner or accounts issued by an authorized NotsipBook entity in each market.
4. Asset-catalogue governance and ISO 4217 metadata source.
5. Customer/agent ownership and outlet hierarchy.
6. Retention period for legacy wallet tables.

## 10. Explicit non-goals

This design does not authorize production schema changes, money movement, live provider connections, agent recruitment/activation, partner/regulator outreach, launch-country selection, public financial-service advertising, wallet-only payroll or NotsipBooks redemption. Those require separate founder approvals and applicable legal/partner authorization.

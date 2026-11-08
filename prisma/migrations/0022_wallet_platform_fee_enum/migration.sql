-- Allow the ledger to record the platform's 0.1% transfer fee.
ALTER TYPE "WalletLedgerEntryType" ADD VALUE 'PLATFORM_FEE';

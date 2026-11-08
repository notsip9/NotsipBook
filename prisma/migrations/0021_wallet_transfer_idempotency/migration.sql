-- Add idempotency key for chat wallet transfers.
ALTER TABLE "wallet_transfers" ADD COLUMN "client_request_id" TEXT;

CREATE UNIQUE INDEX "wallet_transfers_sender_id_client_request_id_key"
  ON "wallet_transfers"("sender_id", "client_request_id");

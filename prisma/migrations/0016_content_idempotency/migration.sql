ALTER TABLE "messages" ADD COLUMN "client_request_id" TEXT;
ALTER TABLE "posts" ADD COLUMN "client_request_id" TEXT;
ALTER TABLE "updates" ADD COLUMN "client_request_id" TEXT;

CREATE UNIQUE INDEX "messages_sender_id_client_request_id_key"
ON "messages"("sender_id", "client_request_id");

CREATE UNIQUE INDEX "posts_user_id_client_request_id_key"
ON "posts"("user_id", "client_request_id");

CREATE UNIQUE INDEX "updates_user_id_client_request_id_key"
ON "updates"("user_id", "client_request_id");

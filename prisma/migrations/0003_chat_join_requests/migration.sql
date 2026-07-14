CREATE TYPE "JoinRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "chat_join_requests" (
    "id" TEXT NOT NULL,
    "chat_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_id" TEXT,

    CONSTRAINT "chat_join_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_join_requests_chat_id_user_id_key" ON "chat_join_requests"("chat_id", "user_id");
CREATE INDEX "chat_join_requests_chat_id_status_idx" ON "chat_join_requests"("chat_id", "status");
CREATE INDEX "chat_join_requests_user_id_status_idx" ON "chat_join_requests"("user_id", "status");

ALTER TABLE "chat_join_requests" ADD CONSTRAINT "chat_join_requests_chat_id_fkey" FOREIGN KEY ("chat_id") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_join_requests" ADD CONSTRAINT "chat_join_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_join_requests" ADD CONSTRAINT "chat_join_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

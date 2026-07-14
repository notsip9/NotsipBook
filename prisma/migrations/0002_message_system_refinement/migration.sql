-- Chat preference persistence
ALTER TABLE "chat_members"
ADD COLUMN "pinned_at" TIMESTAMP(3),
ADD COLUMN "muted_at" TIMESTAMP(3);

-- Message lifecycle metadata
ALTER TABLE "messages"
ADD COLUMN "expires_at" TIMESTAMP(3),
ADD COLUMN "forwarded_count" INTEGER NOT NULL DEFAULT 0;

-- Delete for me support
CREATE TABLE "hidden_messages" (
  "message_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "hidden_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "hidden_messages_pkey" PRIMARY KEY ("message_id", "user_id"),
  CONSTRAINT "hidden_messages_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "hidden_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Starred messages
CREATE TABLE "message_stars" (
  "message_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "message_stars_pkey" PRIMARY KEY ("message_id", "user_id"),
  CONSTRAINT "message_stars_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "message_stars_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "messages_expires_at_idx" ON "messages"("expires_at");
CREATE INDEX "hidden_messages_user_id_hidden_at_idx" ON "hidden_messages"("user_id", "hidden_at");
CREATE INDEX "message_stars_user_id_created_at_idx" ON "message_stars"("user_id", "created_at");

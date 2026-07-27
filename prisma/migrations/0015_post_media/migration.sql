-- Preserve the legacy columns during rollout while adding ordered post media.
CREATE TABLE "post_media" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "media_url" TEXT NOT NULL,
    "media_type" "PostMediaType" NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_media_pkey" PRIMARY KEY ("id")
);

INSERT INTO "post_media" ("id", "post_id", "media_url", "media_type", "position", "created_at")
SELECT "id", "id", "media_url", "media_type", 0, "created_at"
FROM "posts"
WHERE "media_url" IS NOT NULL
  AND "media_type" <> 'TEXT';

CREATE UNIQUE INDEX "post_media_post_id_position_key" ON "post_media"("post_id", "position");
CREATE INDEX "post_media_post_id_idx" ON "post_media"("post_id");
CREATE INDEX "post_media_media_url_idx" ON "post_media"("media_url");

ALTER TABLE "post_media"
ADD CONSTRAINT "post_media_post_id_fkey"
FOREIGN KEY ("post_id") REFERENCES "posts"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

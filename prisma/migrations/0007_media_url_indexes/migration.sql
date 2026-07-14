CREATE INDEX IF NOT EXISTS media_objects_public_url_idx
  ON media_objects (public_url)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS media_objects_streaming_url_idx
  ON media_objects (streaming_url)
  WHERE deleted_at IS NULL AND streaming_url IS NOT NULL;

CREATE INDEX IF NOT EXISTS media_objects_thumbnail_url_idx
  ON media_objects (thumbnail_url)
  WHERE deleted_at IS NULL AND thumbnail_url IS NOT NULL;

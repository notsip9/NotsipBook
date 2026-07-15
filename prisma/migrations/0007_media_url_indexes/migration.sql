CREATE INDEX IF NOT EXISTS media_objects_public_url_idx
  ON media_objects (public_url)
  WHERE deleted_at IS NULL;

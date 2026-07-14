ALTER TABLE reels
  ADD COLUMN IF NOT EXISTS share_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS reel_bookmarks (
  reel_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT reel_bookmarks_pkey PRIMARY KEY (reel_id, user_id),
  CONSTRAINT reel_bookmarks_reel_id_fkey FOREIGN KEY (reel_id) REFERENCES reels(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT reel_bookmarks_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS reel_bookmarks_user_id_idx
  ON reel_bookmarks(user_id);

CREATE TABLE IF NOT EXISTS reel_reposts (
  reel_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT reel_reposts_pkey PRIMARY KEY (reel_id, user_id),
  CONSTRAINT reel_reposts_reel_id_fkey FOREIGN KEY (reel_id) REFERENCES reels(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT reel_reposts_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS reel_reposts_user_id_created_at_idx
  ON reel_reposts(user_id, created_at);

CREATE INDEX IF NOT EXISTS reel_reposts_reel_id_created_at_idx
  ON reel_reposts(reel_id, created_at);

CREATE TABLE IF NOT EXISTS post_reposts (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT post_reposts_pkey PRIMARY KEY (post_id, user_id),
  CONSTRAINT post_reposts_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT post_reposts_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS post_reposts_user_id_created_at_idx
  ON post_reposts(user_id, created_at);

CREATE INDEX IF NOT EXISTS post_reposts_post_id_created_at_idx
  ON post_reposts(post_id, created_at);

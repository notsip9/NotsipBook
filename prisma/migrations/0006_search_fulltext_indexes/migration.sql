CREATE INDEX IF NOT EXISTS users_search_vector_idx
ON users
USING GIN (to_tsvector('simple', coalesce(username, '') || ' ' || coalesce(email, '') || ' ' || coalesce(bio, '')));

CREATE INDEX IF NOT EXISTS communities_search_vector_idx
ON communities
USING GIN (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, '')));

CREATE INDEX IF NOT EXISTS posts_search_vector_idx
ON posts
USING GIN (to_tsvector('simple', coalesce(caption, '')));

CREATE INDEX IF NOT EXISTS messages_search_vector_idx
ON messages
USING GIN (to_tsvector('simple', coalesce(content, '')));

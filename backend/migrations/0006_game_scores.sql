CREATE TABLE game_scores (
  auth_user_id TEXT PRIMARY KEY REFERENCES users(auth_user_id),
  best_score INTEGER NOT NULL CHECK (best_score BETWEEN 0 AND 2147483647),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

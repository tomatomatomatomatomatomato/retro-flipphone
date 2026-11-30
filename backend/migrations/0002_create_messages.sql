CREATE TABLE messages (
  id INTEGER PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES users(auth_user_id),
  recipient_id TEXT NOT NULL REFERENCES users(auth_user_id),
  content TEXT NOT NULL CHECK (
    instr(content, char(0)) = 0 AND length(content) BETWEEN 1 AND 100
  ),
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX messages_inbox ON messages (recipient_id, sent_at DESC, id DESC);
CREATE INDEX messages_outbox ON messages (sender_id, sent_at DESC, id DESC);

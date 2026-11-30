CREATE TABLE users (
  auth_user_id TEXT PRIMARY KEY NOT NULL,
  user_number TEXT NOT NULL UNIQUE
    CHECK (
      length(user_number) = 8
      AND user_number NOT GLOB '*[^0-9]*'
      AND substr(user_number, 1, 1) <> '0'
    ),
  credit_balance INTEGER NOT NULL DEFAULT 0
    CHECK (typeof(credit_balance) = 'integer' AND credit_balance >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

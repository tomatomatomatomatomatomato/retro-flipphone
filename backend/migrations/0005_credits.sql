-- Change policy with a subsequent migration. Never replay the opening grant.
CREATE TABLE credit_policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  initial_amount INTEGER NOT NULL CHECK (initial_amount > 0),
  message_cost INTEGER NOT NULL CHECK (message_cost > 0)
) STRICT;
INSERT INTO credit_policy VALUES (1, 100, 1);

ALTER TABLE messages ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX message_request ON messages(sender_id, request_id);

CREATE TABLE credit_transactions (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('initial','gift','message')),
  owner_id TEXT NOT NULL REFERENCES users(auth_user_id),
  recipient_id TEXT REFERENCES users(auth_user_id),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 9007199254740991),
  request_id TEXT NOT NULL,
  message_id INTEGER UNIQUE REFERENCES messages(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(owner_id, kind, request_id),
  CHECK ((kind = 'message') = (message_id IS NOT NULL)),
  CHECK ((kind = 'gift') = (recipient_id IS NOT NULL)),
  CHECK (owner_id <> recipient_id),
  CHECK (kind <> 'initial' OR request_id = 'initial')
) STRICT;
CREATE INDEX credit_owner ON credit_transactions(owner_id, id);
CREATE INDEX credit_recipient ON credit_transactions(recipient_id, id);

-- AFTER INSERT only runs for a new request. ABORT also rolls back the outer INSERT.
CREATE TRIGGER apply_credit AFTER INSERT ON credit_transactions
BEGIN
  SELECT RAISE(ABORT, 'INSUFFICIENT_CREDITS')
    WHERE NEW.kind <> 'initial' AND
      (SELECT credit_balance FROM users WHERE auth_user_id = NEW.owner_id) < NEW.amount;
  UPDATE users SET credit_balance = credit_balance +
    CASE WHEN NEW.kind = 'initial' THEN NEW.amount ELSE -NEW.amount END
    WHERE auth_user_id = NEW.owner_id;
  UPDATE users SET credit_balance = credit_balance + NEW.amount
    WHERE auth_user_id = NEW.recipient_id;
  SELECT RAISE(ABORT, 'CREDIT_OVERFLOW') WHERE EXISTS (
    SELECT 1 FROM users WHERE auth_user_id = NEW.recipient_id AND credit_balance > 9007199254740991
  );
END;

CREATE TRIGGER grant_initial AFTER INSERT ON users WHEN NEW.credit_balance = 0
BEGIN
  INSERT INTO credit_transactions(kind,owner_id,amount,request_id)
    SELECT 'initial', NEW.auth_user_id, initial_amount, 'initial' FROM credit_policy;
END;

INSERT INTO credit_transactions(kind,owner_id,amount,request_id)
  SELECT 'initial', auth_user_id, initial_amount, 'initial'
  FROM users CROSS JOIN credit_policy WHERE credit_balance = 0;

CREATE TRIGGER charge_message AFTER INSERT ON messages
BEGIN
  INSERT INTO credit_transactions(kind,owner_id,amount,request_id,message_id)
    SELECT 'message', NEW.sender_id, message_cost, coalesce(NEW.request_id, lower(hex(randomblob(16)))), NEW.id
    FROM credit_policy;
END;

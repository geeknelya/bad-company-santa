-- BAD COMPANY | Secret Santa: private anonymous conversations.
-- Execute ONCE in Cloudflare D1 database console (Production).
-- No existing tables or participant data are modified.
CREATE TABLE IF NOT EXISTS santa_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  giver_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (giver_id) REFERENCES participants(telegram_id),
  FOREIGN KEY (sender_id) REFERENCES participants(telegram_id)
);
CREATE INDEX IF NOT EXISTS idx_santa_messages_thread
  ON santa_messages (giver_id, id);
CREATE INDEX IF NOT EXISTS idx_santa_messages_sender_time
  ON santa_messages (sender_id, created_at);

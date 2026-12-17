-- D1 schema for cloudflare/qa-worker.js. a IS NULL means pending (never shown on the site)
CREATE TABLE IF NOT EXISTS questions (
  id       INTEGER PRIMARY KEY,
  q        TEXT    NOT NULL,
  a        TEXT,
  ip       TEXT,     -- salted hash, for the rate limit
  tg_msg   INTEGER,  -- id of the bot's message, so a reply finds its question
  created  INTEGER NOT NULL,
  answered INTEGER
);
CREATE INDEX IF NOT EXISTS questions_tg ON questions (tg_msg);
CREATE INDEX IF NOT EXISTS questions_ip ON questions (ip, created);

-- D1 schema for cloudflare/qa-worker.js. a IS NULL means pending (never shown on the site)
CREATE TABLE IF NOT EXISTS questions (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,  -- ids are never reused: the asker's browser keeps them
  q        TEXT    NOT NULL,
  a        TEXT,
  ip       TEXT,     -- salted hash, for the rate limit and /ban
  tg_msg   INTEGER,  -- id of the bot's message, so a reply finds its question
  created  INTEGER NOT NULL,
  answered INTEGER,
  deleted  INTEGER,  -- set by /del: hidden from the wall, the asker sees the reason
  reason   TEXT
);
CREATE INDEX IF NOT EXISTS questions_tg ON questions (tg_msg);
CREATE INDEX IF NOT EXISTS questions_ip ON questions (ip, created);
-- /ban: this ip hash can no longer ask. Safe to run this whole file again on a live db
CREATE TABLE IF NOT EXISTS bans (
  ip      TEXT PRIMARY KEY,
  reason  TEXT,
  created INTEGER NOT NULL
);

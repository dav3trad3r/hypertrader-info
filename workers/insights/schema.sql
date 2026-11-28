-- Who looks at hypertrader.info/bots (D1 database hypertrader-insights).
-- No IPs and no cookies are stored. A visitor is a hash of IP + browser + a salt
-- that changes every UTC day and is deleted after two days, so a visitor can be
-- counted within a day but not followed across days or traced back to an address.
-- Apply: npx wrangler d1 execute hypertrader-insights --remote --file workers/insights/schema.sql

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  day TEXT NOT NULL,                 -- UTC date
  event TEXT NOT NULL,               -- view | filter | day | leave | notify (waitlist form opened)
  path TEXT NOT NULL,
  bot TEXT,                          -- bot slug, for 'day' (heatmap looked at)
  value TEXT,                        -- filter picked, for 'filter'
  seconds INTEGER,                   -- time the page was visible, for 'leave'
  scroll INTEGER,                    -- deepest scroll in %, for 'leave'
  visitor TEXT NOT NULL,             -- daily-salted hash, see above
  session TEXT,                      -- random per page load
  country TEXT,                      -- from Cloudflare, two letters
  device TEXT,                       -- mobile | tablet | desktop
  referrer TEXT,                     -- host of the page they came from
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  internal INTEGER NOT NULL DEFAULT 0 -- our own scripted checks
);
CREATE INDEX IF NOT EXISTS events_day ON events (day);
CREATE INDEX IF NOT EXISTS events_visitor_day ON events (visitor, day);

CREATE TABLE IF NOT EXISTS salts (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);

-- Bots waitlist: people who asked to be emailed when bots finish their 90 days.
-- Kept apart from the anonymous page events. Removal: the unsubscribe link in any
-- email (unsub_token) or the form on /privacy, which deletes the row.
CREATE TABLE IF NOT EXISTS waitlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,        -- lower-cased
  bots TEXT NOT NULL DEFAULT '',     -- comma-separated bot slugs they ticked; empty = any bot
  source TEXT,                       -- page | card
  consent TEXT NOT NULL,             -- the exact words they agreed to
  consent_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  country TEXT,
  unsub_token TEXT NOT NULL UNIQUE,
  unsubscribed_at TEXT
);

-- Sign-up and removal attempts, for a per-visitor hourly limit (daily-salted hash, no IPs).
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  visitor TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS attempts_visitor_at ON attempts (visitor, at);

-- Who looks at hypertrader.info/bots (D1 database hypertrader-insights).
-- No IPs and no cookies are stored. A visitor is a hash of IP + browser + a salt
-- that changes every UTC day and is deleted after two days, so a visitor can be
-- counted within a day but not followed across days or traced back to an address.
-- Apply: npx wrangler d1 execute hypertrader-insights --remote --file workers/insights/schema.sql

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  day TEXT NOT NULL,                 -- UTC date
  event TEXT NOT NULL,               -- view | filter | day | leave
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

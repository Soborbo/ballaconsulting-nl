-- Webinar seat requests from /webinar. One row per (webinar, email); re-submitting updates the row.
CREATE TABLE IF NOT EXISTS webinar_applications (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  webinar_id        TEXT    NOT NULL,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  name              TEXT    NOT NULL,
  email             TEXT    NOT NULL,
  organisation      TEXT,
  country           TEXT,
  investor_type     TEXT    NOT NULL,
  interests         TEXT    NOT NULL, -- comma-separated keys, see src/lib/webinar.ts
  ticket_size       TEXT    NOT NULL,
  timeline          TEXT    NOT NULL,
  topics            TEXT,
  marketing_consent INTEGER NOT NULL DEFAULT 0,
  status            TEXT    NOT NULL DEFAULT 'new', -- new | approved | declined | attended
  source            TEXT,             -- utm_source / referrer, for later CRM
  UNIQUE (webinar_id, email)
);

CREATE INDEX IF NOT EXISTS idx_webinar_applications_webinar ON webinar_applications (webinar_id, created_at);

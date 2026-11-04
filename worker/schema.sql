-- Orkin D1 schema. Apply with: wrangler d1 execute orkin --file=schema.sql
CREATE TABLE IF NOT EXISTS sightings (
  id TEXT PRIMARY KEY,
  observed_at TEXT NOT NULL,
  report TEXT NOT NULL,        -- normalized SightingReport JSON
  raw TEXT NOT NULL,           -- the source record, kept for provenance
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sightings_observed ON sightings (observed_at);

CREATE TABLE IF NOT EXISTS subscriptions (
  endpoint TEXT PRIMARY KEY,
  subscription TEXT NOT NULL,  -- PushSubscription JSON (endpoint + keys)
  rules TEXT NOT NULL,         -- BeachAlertRule[] JSON
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sent (
  key TEXT PRIMARY KEY,        -- endpoint|group@beach
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);

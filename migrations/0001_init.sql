-- Repo Cockpit v2.0 (Track C) — Cloudflare D1 Schema
-- Apply locally:  npx wrangler d1 migrations apply repo-cockpit-db --local
-- Apply remotely: npx wrangler d1 migrations apply repo-cockpit-db --remote

CREATE TABLE IF NOT EXISTS cockpit_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  selected_repos_json TEXT NOT NULL DEFAULT '[]',
  custom_stack_map_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repos_cache (
  full_name TEXT PRIMARY KEY,
  is_public INTEGER NOT NULL DEFAULT 0,
  is_private INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL,
  pushed_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_repos_cache_public
  ON repos_cache (is_public, is_private, pushed_at DESC);

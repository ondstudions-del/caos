-- CAOS Global Persistent Universe Schema (Cloudflare D1)
-- Desarrollado por OND-S | Cero NPCs, Cero Zombis — 100% Jugadores Reales

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  birth_date TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  session_token TEXT,
  phone_number TEXT NOT NULL UNIQUE,
  reputation INTEGER NOT NULL DEFAULT 100,
  credits INTEGER NOT NULL DEFAULT 120,
  privacy_json TEXT NOT NULL DEFAULT '{"allowFriendRequests":true,"showOnlineStatus":true,"allowPhoneCalls":true,"proximityVoice":true}',
  stats_json TEXT NOT NULL DEFAULT '{"kills":0,"deaths":0,"brWins":0,"brMatches":0,"tradesCompleted":0,"jobsCompleted":0,"kmTravelled":0,"hoursSurvived":0,"buildingsClaimed":0,"betrayals":0}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS characters (
  account_id TEXT PRIMARY KEY,
  gender TEXT NOT NULL DEFAULT 'male',
  appearance_json TEXT NOT NULL,
  vitals_json TEXT NOT NULL,
  position_json TEXT NOT NULL,
  backpack_id TEXT NOT NULL DEFAULT 'gear_daypack',
  inventory_json TEXT NOT NULL DEFAULT '[]',
  equipped_json TEXT NOT NULL DEFAULT '{}',
  radio_freq TEXT NOT NULL DEFAULT '104.5',
  group_id TEXT,
  is_online INTEGER NOT NULL DEFAULT 0,
  game_mode TEXT NOT NULL DEFAULT 'open_world',
  last_seen_ms INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (account_id) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS world_vehicles (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  name TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  z REAL NOT NULL,
  yaw REAL NOT NULL DEFAULT 0,
  fuel_liters REAL NOT NULL DEFAULT 0,
  max_fuel REAL NOT NULL DEFAULT 50,
  health REAL NOT NULL DEFAULT 100,
  driver_account_id TEXT,
  updated_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS loot_drops (
  id TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  z REAL NOT NULL,
  items_json TEXT NOT NULL,
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS scavenged_containers (
  container_id TEXT PRIMARY KEY,
  looted_by TEXT,
  looted_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS world_properties (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  region_id TEXT NOT NULL,
  property_type TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  z REAL NOT NULL,
  radius REAL NOT NULL DEFAULT 16,
  owner_account_id TEXT,
  owner_name TEXT,
  tenant_account_id TEXT,
  tenant_name TEXT,
  rent_price INTEGER NOT NULL DEFAULT 0,
  sale_price INTEGER NOT NULL DEFAULT 0,
  is_locked INTEGER NOT NULL DEFAULT 1,
  lock_code TEXT DEFAULT '',
  integrity REAL NOT NULL DEFAULT 72,
  structures_json TEXT NOT NULL DEFAULT '[]',
  disputed_until_ms INTEGER NOT NULL DEFAULT 0,
  updated_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_market (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  listing_type TEXT NOT NULL,
  business_name TEXT DEFAULT '',
  offered_item_json TEXT NOT NULL,
  requested_item_id TEXT DEFAULT '',
  requested_qty INTEGER NOT NULL DEFAULT 0,
  price_credits INTEGER NOT NULL DEFAULT 0,
  negotiable INTEGER NOT NULL DEFAULT 1,
  region_id TEXT NOT NULL DEFAULT 'ciudad_capital',
  notes TEXT DEFAULT '',
  counter_offers_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open',
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_jobs (
  id TEXT PRIMARY KEY,
  employer_id TEXT NOT NULL,
  employer_name TEXT NOT NULL,
  worker_id TEXT,
  worker_name TEXT,
  job_category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  origin_region TEXT NOT NULL,
  target_region TEXT NOT NULL,
  reward_credits INTEGER NOT NULL DEFAULT 50,
  reward_items_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open',
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS social_relations (
  id TEXT PRIMARY KEY,
  from_account_id TEXT NOT NULL,
  to_account_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  leader_id TEXT NOT NULL,
  alliance_type TEXT NOT NULL DEFAULT 'squad',
  invite_code TEXT NOT NULL UNIQUE,
  members_json TEXT NOT NULL DEFAULT '[]',
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS encounters (
  id TEXT PRIMARY KEY,
  account_a TEXT NOT NULL,
  name_a TEXT NOT NULL,
  account_b TEXT NOT NULL,
  name_b TEXT NOT NULL,
  region_id TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'avistamiento',
  distance_m REAL NOT NULL DEFAULT 25,
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  reported_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS comms_messages (
  id TEXT PRIMARY KEY,
  channel_type TEXT NOT NULL,
  channel_key TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_phone TEXT DEFAULT '',
  x REAL DEFAULT 0,
  z REAL DEFAULT 0,
  content TEXT NOT NULL,
  audio_b64 TEXT DEFAULT '',
  created_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS br_matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  max_players INTEGER NOT NULL DEFAULT 50,
  safe_x REAL NOT NULL DEFAULT 0,
  safe_z REAL NOT NULL DEFAULT 0,
  safe_radius REAL NOT NULL DEFAULT 1150,
  next_radius REAL NOT NULL DEFAULT 800,
  phase INTEGER NOT NULL DEFAULT 1,
  started_ms INTEGER NOT NULL DEFAULT 0,
  updated_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS br_participants (
  match_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  team_id TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  z REAL NOT NULL,
  yaw REAL NOT NULL DEFAULT 0,
  health REAL NOT NULL DEFAULT 100,
  armor REAL NOT NULL DEFAULT 0,
  weapon_id TEXT DEFAULT 'fists',
  alive INTEGER NOT NULL DEFAULT 1,
  kills INTEGER NOT NULL DEFAULT 0,
  appearance_json TEXT NOT NULL DEFAULT '{}',
  updated_ms INTEGER NOT NULL,
  PRIMARY KEY (match_id, account_id)
);

CREATE TABLE IF NOT EXISTS world_events_override (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_ms INTEGER NOT NULL
);

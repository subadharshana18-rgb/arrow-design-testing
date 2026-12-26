PRAGMA foreign_keys = ON;

-- Registered accounts and play-as-guest players.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  name_change TEXT CHECK (name_change IS NULL OR length(name_change) BETWEEN 2 AND 40),
  email TEXT UNIQUE CHECK (email IS NULL OR length(email) BETWEEN 3 AND 80),
  password_salt TEXT,
  password_hash TEXT,
  is_guest INTEGER NOT NULL DEFAULT 0 CHECK (is_guest IN (0, 1)),
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  is_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
  block_reason TEXT,
  last_seen TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'password',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (
    (
      is_guest = 1
      AND email IS NULL
      AND password_salt IS NULL
      AND password_hash IS NULL
      AND id GLOB 'G-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789][ABCDEFGHJKLMNPQRSTUVWXYZ23456789][ABCDEFGHJKLMNPQRSTUVWXYZ23456789][ABCDEFGHJKLMNPQRSTUVWXYZ23456789][ABCDEFGHJKLMNPQRSTUVWXYZ23456789][ABCDEFGHJKLMNPQRSTUVWXYZ23456789]'
    )
    OR (
      is_guest = 0
      AND email IS NOT NULL
      AND password_salt IS NOT NULL
      AND password_hash IS NOT NULL
    )
  )
);

-- Signed-in session for an account or a guest.
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Solo progress: level, hints, coins, streak, theme, and settings.
CREATE TABLE IF NOT EXISTS progress (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  hints INTEGER NOT NULL DEFAULT 3 CHECK (hints >= 0),
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  streak INTEGER NOT NULL DEFAULT 1 CHECK (streak >= 1),
  theme TEXT NOT NULL DEFAULT 'paper' CHECK (theme IN ('paper', 'ink', 'sage')),
  sound_enabled INTEGER NOT NULL DEFAULT 1 CHECK (sound_enabled IN (0, 1)),
  haptics_enabled INTEGER NOT NULL DEFAULT 1 CHECK (haptics_enabled IN (0, 1)),
  colorblind_enabled INTEGER NOT NULL DEFAULT 0 CHECK (colorblind_enabled IN (0, 1)),
  reminders_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reminders_enabled IN (0, 1)),
  daily_completed_on TEXT NOT NULL DEFAULT '',
  gift_claimed_on TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One-time Google AdMob rewarded-ad sessions verified by server-side callbacks.
CREATE TABLE IF NOT EXISTS admob_reward_sessions (
  nonce TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'earned', 'claimed')),
  transaction_id TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  earned_at INTEGER,
  claimed_at INTEGER
);

-- Stars earned on each of the 40 solo levels.
CREATE TABLE IF NOT EXISTS level_stars (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 40),
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 3),
  PRIMARY KEY (user_id, level)
);

-- Online room modes and supported move clocks.
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  seed INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('rocket', 'rocket3', 'duel', 'race')),
  move_seconds INTEGER NOT NULL CHECK (move_seconds IN (0, 8, 10, 12)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'playing', 'finished')),
  winner_seat INTEGER CHECK (winner_seat IS NULL OR winner_seat IN (1, 2)),
  win_reason TEXT CHECK (win_reason IS NULL OR win_reason IN ('rocket', 'clear', 'hearts', 'stuck', 'leave', 'draw')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  finished_at TEXT
);

-- The two seats in an online match.
CREATE TABLE IF NOT EXISTS match_players (
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  seat INTEGER NOT NULL CHECK (seat IN (1, 2)),
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 16),
  emoji TEXT NOT NULL,
  PRIMARY KEY (match_id, seat)
);

-- Devices that opted in to a one-time alert when a room starts.
CREATE TABLE IF NOT EXISTS live_stream_subscriptions (
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  push_token TEXT NOT NULL CHECK (length(push_token) BETWEEN 1 AND 512),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (match_id, push_token)
);

-- Usernames claimed across devices. The key is stored in lowercase.
CREATE TABLE IF NOT EXISTS usernames (
  name_key TEXT PRIMARY KEY CHECK (length(name_key) BETWEEN 6 AND 20),
  user_id TEXT NOT NULL
);

-- Permanent sign-in history for admin analytics.
CREATE TABLE IF NOT EXISTS login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- System switches such as maintenance mode.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- In-app notices for guests. They expire after about 7 days.
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  audience TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL
);

-- A direct match invite from an admin.
CREATE TABLE IF NOT EXISTS invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  to_user_id TEXT NOT NULL,
  from_name TEXT NOT NULL,
  code TEXT NOT NULL,
  delivered INTEGER NOT NULL DEFAULT 0 CHECK (delivered IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Pending email codes for new password registrations.
CREATE TABLE IF NOT EXISTS email_verifications (
  email TEXT PRIMARY KEY CHECK (length(email) BETWEEN 3 AND 80),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 6 AND 20),
  code TEXT NOT NULL CHECK (length(code) = 6),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS login_events_user_id ON login_events (user_id, created_at);
CREATE INDEX IF NOT EXISTS matches_code ON matches (code);
CREATE INDEX IF NOT EXISTS matches_created_at ON matches (created_at, status);
CREATE INDEX IF NOT EXISTS match_players_user_id ON match_players (user_id);

-- Player-to-player friendships (stored canonically with user_id < friend_id).
CREATE TABLE IF NOT EXISTS friendships (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  requested_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

-- Unique GPay-style referral code per user (e.g., DD-A7K2M9).
CREATE TABLE IF NOT EXISTS referral_codes (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- One-time referral relationship (each referee can redeem at most one code).
CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referrer_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  referee_id TEXT UNIQUE NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qualified', 'rewarded')),
  referrer_rewarded INTEGER NOT NULL DEFAULT 0 CHECK (referrer_rewarded IN (0, 1)),
  referee_rewarded INTEGER NOT NULL DEFAULT 0 CHECK (referee_rewarded IN (0, 1)),
  reward_coins INTEGER NOT NULL DEFAULT 100 CHECK (reward_coins > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  qualified_at TEXT,
  rewarded_at TEXT,
  CHECK (referrer_id <> referee_id)
);

CREATE INDEX IF NOT EXISTS friendships_friend_id ON friendships (friend_id, status);
CREATE INDEX IF NOT EXISTS referrals_referrer_id ON referrals (referrer_id, status);

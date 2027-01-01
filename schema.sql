-- 가족 바둑 플랫폼 데이터베이스 (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS rooms (
  room_number INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL DEFAULT 'playing' CHECK (status IN ('playing', 'archived')),
  play_mode TEXT NOT NULL DEFAULT 'remote' CHECK (play_mode IN ('remote', 'local')),
  handicap INTEGER NOT NULL DEFAULT 0 CHECK (handicap BETWEEN 0 AND 9),
  black_player_id INTEGER NOT NULL REFERENCES players(id),
  black_player_name TEXT NOT NULL,
  white_player_id INTEGER NOT NULL REFERENCES players(id),
  white_player_name TEXT NOT NULL,
  turn INTEGER NOT NULL DEFAULT 1 CHECK (turn IN (1, 2)),
  moves_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_rooms_status_updated ON rooms(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_number INTEGER,
  played_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  handicap INTEGER NOT NULL DEFAULT 0 CHECK (handicap BETWEEN 0 AND 9),
  play_mode TEXT NOT NULL DEFAULT 'remote' CHECK (play_mode IN ('remote', 'local')),
  black_player_id INTEGER NOT NULL,
  black_player_name TEXT NOT NULL,
  white_player_id INTEGER NOT NULL,
  white_player_name TEXT NOT NULL,
  winner_id INTEGER NOT NULL,
  winner_name TEXT NOT NULL,
  winner_color INTEGER NOT NULL CHECK (winner_color IN (1, 2)),
  finish_type TEXT NOT NULL DEFAULT 'resign' CHECK (finish_type IN ('resign', 'count', 'manual')),
  result_text TEXT NOT NULL DEFAULT '불계',
  moves_count INTEGER NOT NULL DEFAULT 0,
  black_seconds INTEGER NOT NULL DEFAULT 0,
  white_seconds INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  moves_json TEXT,
  winner_ack INTEGER NOT NULL DEFAULT 1,
  resigned_by_name TEXT
);

CREATE INDEX IF NOT EXISTS idx_games_played_at ON games(played_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_games_winner_ack ON games(winner_id, winner_ack);

INSERT OR IGNORE INTO players (name) VALUES ('김연성');
INSERT OR IGNORE INTO players (name) VALUES ('김철호');

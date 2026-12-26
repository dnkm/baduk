-- 평생 바둑 로그 기록실 (Cloudflare D1 / SQLite)
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  handicap INTEGER NOT NULL DEFAULT 0 CHECK (handicap BETWEEN 0 AND 9),
  winner TEXT NOT NULL CHECK (winner IN ('dad', 'me')),
  result_text TEXT NOT NULL DEFAULT '불계',
  moves_count INTEGER NOT NULL DEFAULT 0,
  moves_json TEXT,
  mode TEXT NOT NULL DEFAULT 'local' CHECK (mode IN ('local', 'remote')),
  memo TEXT
);

CREATE INDEX IF NOT EXISTS idx_games_played_at ON games(played_at DESC);

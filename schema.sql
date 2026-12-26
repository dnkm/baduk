-- 평생 바둑 로그 기록실 (Cloudflare D1 / SQLite)
-- winner / white_player: 'dad' = 김연성(아빠), 'me' = 김철호(나)
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  handicap INTEGER NOT NULL DEFAULT 0 CHECK (handicap BETWEEN 0 AND 9),
  winner TEXT NOT NULL CHECK (winner IN ('dad', 'me')),
  white_player TEXT CHECK (white_player IN ('dad', 'me')),
  result_text TEXT NOT NULL DEFAULT '불계',
  moves_count INTEGER NOT NULL DEFAULT 0,
  dad_seconds INTEGER NOT NULL DEFAULT 0,
  me_seconds INTEGER NOT NULL DEFAULT 0,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  moves_json TEXT,
  mode TEXT NOT NULL DEFAULT 'local' CHECK (mode IN ('local', 'remote')),
  memo TEXT
);

CREATE INDEX IF NOT EXISTS idx_games_played_at ON games(played_at DESC);

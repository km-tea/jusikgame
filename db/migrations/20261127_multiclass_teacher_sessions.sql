-- 기존 게임 및 거래 기록은 삭제하지 않고 새 관리용 정보만 추가합니다.
CREATE TABLE IF NOT EXISTS teacher_sessions (
  token TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ
);
ALTER TABLE games ADD COLUMN IF NOT EXISTS teacher_session_id TEXT REFERENCES teacher_sessions(token);
ALTER TABLE games ADD COLUMN IF NOT EXISTS school_name TEXT;
ALTER TABLE games ADD COLUMN IF NOT EXISTS grade TEXT;
ALTER TABLE games ADD COLUMN IF NOT EXISTS class_name TEXT;
CREATE INDEX IF NOT EXISTS idx_games_teacher_session_created ON games(teacher_session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_players_game_id ON players(game_id);
CREATE INDEX IF NOT EXISTS idx_trades_game_round_stock ON trades(game_id, round_no, stock_id);
CREATE INDEX IF NOT EXISTS idx_secrets_game_stock_round ON secrets(game_id, stock_id, starts_round, ends_round);
CREATE INDEX IF NOT EXISTS idx_stock_history_game_round ON stock_history(game_id, round_no);

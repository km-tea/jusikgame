CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS teacher_accounts (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS teacher_sessions (
  token TEXT PRIMARY KEY,
  teacher_id BIGINT REFERENCES teacher_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ DEFAULT (now() + interval '30 days')
);
CREATE TABLE IF NOT EXISTS games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT UNIQUE NOT NULL,
  teacher_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','running','paused','finished','cancelled')),
  total_rounds INTEGER NOT NULL CHECK (total_rounds IN (15,24)),
  round_minutes INTEGER NOT NULL CHECK (round_minutes BETWEEN 1 AND 5),
  current_round INTEGER NOT NULL DEFAULT 0,
  round_started_at TIMESTAMPTZ,
  remaining_seconds INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  teacher_session_id TEXT REFERENCES teacher_sessions(token),
  teacher_id BIGINT REFERENCES teacher_accounts(id),
  school_name TEXT,
  grade TEXT,
  class_name TEXT,
  rule_config JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE games ADD COLUMN IF NOT EXISTS rule_config JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token TEXT UNIQUE NOT NULL,
  cash BIGINT NOT NULL DEFAULT 100000,
  secret_used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(game_id,name)
);
CREATE TABLE IF NOT EXISTS stocks (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS game_stocks (
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  price BIGINT NOT NULL DEFAULT 10000 CHECK(price >= 100),
  previous_price BIGINT NOT NULL DEFAULT 10000,
  change_amount BIGINT NOT NULL DEFAULT 0,
  alt_deltas JSONB NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY(game_id,stock_id)
);
CREATE TABLE IF NOT EXISTS portfolios (
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0),
  PRIMARY KEY(player_id,stock_id)
);
CREATE TABLE IF NOT EXISTS rounds (
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  PRIMARY KEY(game_id,round_no)
);
CREATE TABLE IF NOT EXISTS trades (
  id BIGSERIAL PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  round_no INTEGER NOT NULL,
  side TEXT NOT NULL CHECK(side IN ('buy','sell')),
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  unit_price BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS secrets (
  id BIGSERIAL PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  used_round INTEGER NOT NULL,
  starts_round INTEGER NOT NULL,
  ends_round INTEGER NOT NULL,
  UNIQUE(game_id,player_id)
);
CREATE TABLE IF NOT EXISTS stock_history (
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  price BIGINT NOT NULL,
  change_amount BIGINT NOT NULL,
  buy_volume INTEGER NOT NULL DEFAULT 0,
  sell_volume INTEGER NOT NULL DEFAULT 0,
  total_held INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(game_id,round_no,stock_id)
);
CREATE TABLE IF NOT EXISTS asset_history (
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  cash BIGINT NOT NULL,
  stock_value BIGINT NOT NULL,
  total_asset BIGINT NOT NULL,
  rank INTEGER NOT NULL,
  PRIMARY KEY(game_id,round_no,player_id)
);

INSERT INTO stocks(name) VALUES
 ('맛소금융'),('무조건설'),('방어제철'),('알트엔터'),('열림보안'),('코요테크'),('후자전자'),
 ('새싹에너지'),('한결유통'),('별빛미디어')
ON CONFLICT(name) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_games_teacher_session_created ON games(teacher_session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_teacher_owner_created ON games(teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_teacher_sessions_teacher_id ON teacher_sessions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_players_game_id ON players(game_id);
CREATE INDEX IF NOT EXISTS idx_trades_game_round_stock ON trades(game_id, round_no, stock_id);
CREATE INDEX IF NOT EXISTS idx_secrets_game_stock_round ON secrets(game_id, stock_id, starts_round, ends_round);
CREATE INDEX IF NOT EXISTS idx_stock_history_game_round ON stock_history(game_id, round_no);


CREATE TABLE IF NOT EXISTS rule_clue_purchases (
  id BIGSERIAL PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  stock_id INTEGER NOT NULL REFERENCES stocks(id),
  reveal_round INTEGER NOT NULL,
  clue_text TEXT NOT NULL,
  cost BIGINT NOT NULL DEFAULT 5000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(player_id,stock_id,reveal_round)
);

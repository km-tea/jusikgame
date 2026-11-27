CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS games (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT UNIQUE NOT NULL,
  teacher_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','running','paused','finished')),
  total_rounds INTEGER NOT NULL CHECK (total_rounds IN (15,24)),
  round_minutes INTEGER NOT NULL CHECK (round_minutes BETWEEN 1 AND 5),
  current_round INTEGER NOT NULL DEFAULT 0,
  round_started_at TIMESTAMPTZ,
  remaining_seconds INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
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
 ('맛소금융'),('무조건설'),('방어제철'),('알트엔터'),('열림보안'),('코요테크'),('후자전자')
ON CONFLICT(name) DO NOTHING;

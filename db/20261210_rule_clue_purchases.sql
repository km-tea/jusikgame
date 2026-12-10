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

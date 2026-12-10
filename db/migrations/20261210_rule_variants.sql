-- 기존 게임 기록을 보존하면서 게임별 규칙 설정을 저장하는 열을 추가합니다.
ALTER TABLE games
  ADD COLUMN IF NOT EXISTS rule_config JSONB NOT NULL DEFAULT '{}'::jsonb;

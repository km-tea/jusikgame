-- 기존 게임 데이터는 유지하고 게임 상태에 'cancelled'를 추가합니다.
ALTER TABLE games DROP CONSTRAINT IF EXISTS games_status_check;
ALTER TABLE games
  ADD CONSTRAINT games_status_check
  CHECK (status IN ('waiting', 'running', 'paused', 'finished', 'cancelled'));

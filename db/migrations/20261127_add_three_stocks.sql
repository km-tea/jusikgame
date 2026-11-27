-- 신규 게임에서 사용할 종목 카탈로그 3개를 추가합니다.
-- 기존 게임의 game_stocks에는 추가하지 않아 진행 중인/과거 게임을 변경하지 않습니다.
INSERT INTO stocks(name) VALUES
  ('새싹에너지'),
  ('한결유통'),
  ('별빛미디어')
ON CONFLICT (name) DO NOTHING;

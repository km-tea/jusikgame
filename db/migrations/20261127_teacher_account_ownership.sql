-- 교사 공용 PIN은 교사 자격 확인에만 사용하고, 학급 게임방은 개인 교사 계정에 귀속합니다.
-- 기존 게임/학생/거래 데이터는 삭제하지 않습니다.
CREATE TABLE IF NOT EXISTS teacher_accounts (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE teacher_sessions
  ADD COLUMN IF NOT EXISTS teacher_id BIGINT REFERENCES teacher_accounts(id);
ALTER TABLE teacher_sessions
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 days');

ALTER TABLE games
  ADD COLUMN IF NOT EXISTS teacher_id BIGINT REFERENCES teacher_accounts(id);

CREATE INDEX IF NOT EXISTS idx_teacher_sessions_teacher_id ON teacher_sessions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_games_teacher_owner_created ON games(teacher_id, created_at DESC);

-- 기존 공용 교사 세션은 개인 계정에 연결하지 않습니다.
-- 최초 교사 계정 등록 시 teacher_id가 NULL인 기존 게임을 한 번만 해당 계정에 귀속합니다.

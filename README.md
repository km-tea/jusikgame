# 미스터리 거래소

Neon PostgreSQL + Netlify Functions + React/Vite 기반의 초기 실행 프로젝트입니다.

## 1. 준비물
- GitHub 계정
- Netlify 계정
- Neon 프로젝트와 PostgreSQL 연결 문자열
- Node.js 20 이상

## 2. Neon 데이터베이스 준비
1. Neon에서 새 프로젝트를 만듭니다.
2. SQL Editor를 엽니다.
3. `db/schema.sql` 전체를 실행합니다.
4. Neon의 pooled 또는 direct connection string을 복사합니다. Netlify 환경 변수에는 SSL이 활성화된 연결 문자열을 사용합니다.

## 3. 로컬 실행
```bash
npm install
cp .env.example .env
# .env의 DATABASE_URL, TEACHER_PIN을 실제 값으로 수정
npm run dev
```
Netlify Functions를 로컬에서 함께 실행하려면 Netlify CLI를 설치한 뒤 `netlify dev`를 사용하세요.
```bash
npm install -g netlify-cli
netlify dev
```

## 4. GitHub / Netlify 배포
1. 압축을 풀고 새 GitHub 저장소에 파일을 올립니다.
2. Netlify에서 **Add new site → Import an existing project**를 선택합니다.
3. GitHub 저장소를 연결합니다.
4. Build command: `npm run build`, Publish directory: `dist`
5. Netlify Site configuration → Environment variables에 아래 값을 등록합니다.
   - `DATABASE_URL`: Neon 연결 문자열
   - `TEACHER_PIN`: 교사용 인증 번호
   - `APP_ORIGIN`: 배포한 사이트 주소(예: https://your-site.netlify.app)
6. 재배포합니다.

## 5. 현재 구현 범위
- 교사 게임방 생성 및 PIN 인증
- 학생 게임방 입장, 초기 현금 100,000원
- 7개 주식 초기 가격 10,000원\n- 라운드 전환 시 직전 라운드의 매수·매도량 및 보유 총량 스냅샷 공개
- 매수/매도 트랜잭션 및 잔액/보유량 검증
- 교사 시작/일시정지/재개/라운드 강제 종료
- 규칙 공개 화면의 기본 골격
- 시크릿 사용 기록 및 비공개 처리 (같은 라운드 첫 사용만 효과 적용, 사용자는 모두 소모)\n- 게임방마다 독립적인 주가 데이터
- 라운드별 주가/자산 이력 테이블

## 6. 주가 엔진 수정 및 자동 테스트
- 7개 종목의 계산을 `netlify/functions/engine.js`의 단일 순수 함수로 통합했습니다. 실제 라운드 처리와 테스트 버튼이 같은 계산 함수를 사용합니다.
- 방어제철은 현재 라운드 시작 스냅샷(`stock_history.round_no = current_round`)과 라운드 종료 시점의 보유 총량을 비교합니다.
- 무조건설은 방어제철의 최저가 제한까지 적용한 실제 주가가 상승했는지 판정합니다.
- 맛소금융은 나머지 6개 종목의 최저가 제한 적용 후 상승·하락 종목 수를 판정합니다. 정확히 4개 상승이면 +20%, 4개 이상 하락이면 -10%입니다.
- 열림보안은 다음 라운드에 후자전자 시크릿이 활성화되는지를 기준으로 계산합니다. 마지막 라운드에는 시크릿을 사용할 수 없도록 제한했습니다.
- 알트엔터 변동 배열은 `engine.js`의 `ALT_DELTAS`를 게임 생성과 테스트가 함께 사용합니다.
- 교사용 관리실의 **주가 변동 엔진 점검 → 테스트 실행** 버튼은 실제 게임 데이터에 손대지 않고 13개 회귀 테스트를 실행합니다.
- 개발 환경에서는 `npm test`로 같은 회귀 테스트를 실행할 수 있습니다.

## 7. 반드시 확인할 개발 보완 사항
이 파일은 첫 번째 실행 가능한 개발 기반이며, 실제 수업에서 사용하기 전 다음 작업이 필요합니다.
- 라운드 시간 만료 시 학생·교사의 상태 조회를 통한 자동 종료는 적용되어 있으며, 별도 예약 작업을 통한 무접속 자동 종료는 미구현
- 시크릿 동시 사용의 전역 1회 효과는 적용되어 있으며, 실제 다중 접속 환경에서 경합 테스트 필요
- 15라운드 규칙 공개 문구/시점의 세부 검수
- 알트엔터 로고 그래프의 실제 디자인과 가격 배열 최종 대조
- 게임방 참가자 비밀번호/교사 계정 보안, 관리자 세션 만료
- 서버 응답에서 시크릿 종목의 보유량/거래 기록/가격 정보가 우회 노출되지 않는지 검증
- 실시간 거래 화면의 오류·접속 끊김 복구와 동시 접속 부하 테스트
- 게임 종료 시 최종 자산·수익률 결과 화면

## 8. 게임 규칙의 초기 해석
- 맛소금융은 다른 6개 종목 중 상승/하락이 각각 4개 이상일 때 해당 변동률을 적용하고, 어느 조건도 충족하지 않으면 변동 없음으로 처리합니다.
- 후자전자의 보유 총량 10~30주는 양 끝값을 포함합니다.
- 코요테크의 매수량은 해당 라운드 총매수량입니다.
- 방어제철의 보유 총량 변화는 직전 라운드 종료 기록과 비교합니다.
- 알트엔터는 24개 변화값 중 상승을 3회 배치한 기본 배열을 넣었습니다. 그래프 확정 후 교체해야 합니다.

## 9. API
- `POST /api/create`
- `POST /api/join`
- `POST /api/start`
- `POST /api/pause`
- `POST /api/resume`
- `POST /api/trade`
- `POST /api/secret`
- `POST /api/advance`
- `GET /api/state`
- `POST /api/engine-test` (교사 전용, 실제 데이터 변경 없이 주가 엔진 회귀 테스트 실행)

교사용 PIN은 Netlify 환경 변수에 저장하고, 클라이언트 소스에 하드코딩하지 마세요.

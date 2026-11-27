import { db, json, tokenOf, auth } from "./_shared.js";
import { LEGACY_STOCK_NAMES, STOCK_NAMES } from "./engine.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const user = await auth(client, tokenOf(event));
    if (!user || user.type !== "teacher") {
      await client.query("ROLLBACK");
      return json(403, { error: "교사 권한이 필요합니다. 교사 화면에서 다시 로그인해 주세요." });
    }

    // 상태 확인과 시작 처리를 한 트랜잭션으로 묶어 상태 조회와 시작 요청이
    // 동시에 들어와도 중복 시작 또는 초기 기록 누락이 생기지 않도록 한다.
    const gameResult = await client.query("SELECT * FROM games WHERE id=$1 FOR UPDATE", [user.game.id]);
    const game = gameResult.rows[0];
    if (!game) {
      await client.query("ROLLBACK");
      return json(404, { error: "게임방 정보를 찾을 수 없습니다." });
    }
    if (game.status !== "waiting") {
      await client.query("ROLLBACK");
      return json(409, { error: `현재 게임 상태(${game.status})에서는 시작할 수 없습니다.` });
    }

    const count = await client.query("SELECT count(*)::int AS n FROM players WHERE game_id=$1", [game.id]);
    if (!count.rows[0].n) {
      await client.query("ROLLBACK");
      return json(400, { error: "참가 학생이 없습니다. 학생이 게임방에 입장한 뒤 시작해 주세요." });
    }

    // 예전 7종목 게임방은 하위 호환하고, 신규 10종목 게임방도 정상 시작되도록
    // 숫자만 비교하지 않고 실제 종목 이름 구성이 올바른지 확인한다.
    const stockRows = await client.query(`SELECT s.name
      FROM game_stocks gs JOIN stocks s ON s.id=gs.stock_id
      WHERE gs.game_id=$1 ORDER BY s.id`, [game.id]);
    const actualNames = stockRows.rows.map(row => row.name);
    const actualSet = new Set(actualNames);
    const isLegacySet = actualNames.length === LEGACY_STOCK_NAMES.length
      && LEGACY_STOCK_NAMES.every(name => actualSet.has(name));
    const isCurrentSet = actualNames.length === STOCK_NAMES.length
      && STOCK_NAMES.every(name => actualSet.has(name));
    if (!isLegacySet && !isCurrentSet) {
      const expectedNames = actualNames.length >= STOCK_NAMES.length ? STOCK_NAMES : LEGACY_STOCK_NAMES;
      const missing = expectedNames.filter(name => !actualSet.has(name));
      await client.query("ROLLBACK");
      return json(500, {
        error: `게임 종목 데이터가 완전하지 않습니다. 현재 ${actualNames.length}개 종목이 확인되었습니다.${missing.length ? ` 누락: ${missing.join(", ")}` : " 중복되거나 알 수 없는 종목이 포함되어 있습니다."} 관리자에게 문의해 주세요.`,
      });
    }
    const expectedStockCount = actualNames.length;

    const started = await client.query("UPDATE games SET status='running',current_round=1,round_started_at=now(),remaining_seconds=round_minutes*60 WHERE id=$1 AND status='waiting'", [game.id]);
    if (!started.rowCount) {
      await client.query("ROLLBACK");
      return json(409, { error: "게임 상태가 변경되었습니다. 화면을 새로고침한 뒤 다시 확인해 주세요." });
    }
    const round = await client.query("UPDATE rounds SET status='running',started_at=now() WHERE game_id=$1 AND round_no=1", [game.id]);
    if (!round.rowCount) throw new Error("1라운드 초기 데이터가 없습니다.");
    await client.query(`INSERT INTO stock_history(game_id,round_no,stock_id,price,change_amount,total_held)
      SELECT $1,1,stock_id,price,0,0 FROM game_stocks WHERE game_id=$1
      ON CONFLICT(game_id,round_no,stock_id) DO NOTHING`, [game.id]);
    // ON CONFLICT로 이미 기록된 종목이 있어도 전체 기록 수를 기준으로 검증한다.
    const history = await client.query("SELECT count(*)::int n FROM stock_history WHERE game_id=$1 AND round_no=1", [game.id]);
    if (history.rows[0].n !== expectedStockCount) {
      throw new Error(`1라운드 주가 초기 기록이 완전하지 않습니다. ${history.rows[0].n}/${expectedStockCount}개 종목이 기록되었습니다.`);
    }

    await client.query("COMMIT");
    return json(200, { ok: true, status: "running", current_round: 1, player_count: count.rows[0].n });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return json(500, { error: `게임 시작 처리 중 오류가 발생했습니다: ${error.message}` });
  } finally {
    client.release();
  }
}

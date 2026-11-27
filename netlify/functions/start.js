import { db, json, tokenOf, auth } from "./_shared.js";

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

    const stocks = await client.query("SELECT count(*)::int AS n FROM game_stocks WHERE game_id=$1", [game.id]);
    if (stocks.rows[0].n !== 7) {
      await client.query("ROLLBACK");
      return json(500, { error: "게임 종목 데이터가 완전하지 않습니다. 새 게임방을 만들거나 관리자에게 문의해 주세요." });
    }

    const started = await client.query("UPDATE games SET status='running',current_round=1,round_started_at=now(),remaining_seconds=round_minutes*60 WHERE id=$1 AND status='waiting'", [game.id]);
    if (!started.rowCount) {
      await client.query("ROLLBACK");
      return json(409, { error: "게임 상태가 변경되었습니다. 화면을 새로고침한 뒤 다시 확인해 주세요." });
    }
    const round = await client.query("UPDATE rounds SET status='running',started_at=now() WHERE game_id=$1 AND round_no=1", [game.id]);
    if (!round.rowCount) throw new Error("1라운드 초기 데이터가 없습니다.");
    const history = await client.query(`INSERT INTO stock_history(game_id,round_no,stock_id,price,change_amount,total_held)
      SELECT $1,1,stock_id,price,0,0 FROM game_stocks WHERE game_id=$1
      ON CONFLICT(game_id,round_no,stock_id) DO NOTHING`, [game.id]);
    if (history.rowCount + 0 !== 7) {
      const existing = await client.query("SELECT count(*)::int n FROM stock_history WHERE game_id=$1 AND round_no=1", [game.id]);
      if (existing.rows[0].n !== 7) throw new Error("1라운드 주가 초기 기록을 만들지 못했습니다.");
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

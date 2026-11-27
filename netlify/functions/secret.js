import { secretWindow } from "./engine.js";
import { db, json, bodyOf, tokenOf, auth } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const stockId = Number(bodyOf(event).stock_id);
  if (!Number.isInteger(stockId) || stockId < 1) return json(400, { error: "시크릿을 적용할 종목을 선택해 주세요." });
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const user = await auth(client, tokenOf(event));
    if (!user || user.type !== "player") {
      await client.query("ROLLBACK");
      return json(403, { error: "학생 권한이 필요합니다." });
    }
    const game = (await client.query("SELECT * FROM games WHERE id=$1 FOR UPDATE", [user.player.game_id])).rows[0];
    if (!game || game.status !== "running") {
      await client.query("ROLLBACK");
      return json(409, { error: "게임이 진행 중일 때만 시크릿을 사용할 수 있습니다." });
    }
    const player = (await client.query("SELECT id,secret_used FROM players WHERE id=$1 AND game_id=$2 FOR UPDATE", [user.player.id, game.id])).rows[0];
    if (!player || player.secret_used) {
      await client.query("ROLLBACK");
      return json(409, { error: "시크릿은 한 게임에서 한 번만 사용할 수 있습니다." });
    }
    const window = secretWindow(game.current_round, game.total_rounds);
    if (!window) {
      await client.query("ROLLBACK");
      return json(409, { error: "마지막 라운드에서는 시크릿을 사용할 수 없습니다." });
    }
    const stock = await client.query("SELECT 1 FROM game_stocks WHERE game_id=$1 AND stock_id=$2", [game.id, stockId]);
    if (!stock.rowCount) {
      await client.query("ROLLBACK");
      return json(404, { error: "종목을 찾을 수 없습니다." });
    }

    const already = await client.query("SELECT 1 FROM secrets WHERE game_id=$1 AND used_round=$2 LIMIT 1", [game.id, game.current_round]);
    await client.query("UPDATE players SET secret_used=true WHERE id=$1", [player.id]);
    if (!already.rowCount) {
      await client.query(`INSERT INTO secrets(game_id,player_id,stock_id,used_round,starts_round,ends_round)
        VALUES($1,$2,$3,$4,$5,$6)`, [game.id, player.id, stockId, game.current_round, window.starts, window.ends]);
    }
    await client.query("COMMIT");
    return json(200, { ok: true, applied: !already.rowCount, starts_round: window.starts, ends_round: window.ends,
      message: already.rowCount ? "이번 라운드의 시크릿 효과는 이미 적용되었습니다. 사용 기회는 소모되었습니다." : `시크릿이 등록되었습니다. ${window.starts}~${window.ends}라운드에 적용됩니다.` });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return json(500, { error: error.message });
  } finally {
    client.release();
  }
}

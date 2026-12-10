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
    if (!player) {
      await client.query("ROLLBACK");
      return json(404, { error: "참가자 정보를 찾을 수 없습니다." });
    }
    // 이전 버전에서 같은 라운드에 이미 시크릿이 등록된 경우, 두 번째 사용자의
    // 사용 기회까지 소모하던 오류가 있었다. 기존에 시크릿 기록이 없는 사용자는
    // 이 잘못된 secret_used 상태를 복구해 다시 사용할 수 있게 한다.
    const ownSecret = await client.query(`SELECT stock_id,used_round,starts_round,ends_round
      FROM secrets WHERE game_id=$1 AND player_id=$2 ORDER BY used_round DESC LIMIT 1`, [game.id, player.id]);
    if (ownSecret.rowCount) {
      const prior = ownSecret.rows[0];
      await client.query("UPDATE players SET secret_used=true WHERE id=$1", [player.id]);
      await client.query("COMMIT");
      return json(200, { ok: true, applied: true, already_applied: true, starts_round: Number(prior.starts_round), ends_round: Number(prior.ends_round),
        message: `이미 ${prior.used_round}라운드에 시크릿을 등록했습니다. ${prior.starts_round}~${prior.ends_round}라운드에 적용됩니다.` });
    }
    const recoverLegacyUsedFlag = Boolean(player.secret_used);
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

    // 게임 행을 FOR UPDATE로 잠근 상태에서 같은 사용 라운드의 선등록을 확인하므로
    // 동시에 여러 학생이 눌러도 한 건만 등록된다. 이미 차지된 경우 사용권은 소모하지 않는다.
    const already = await client.query("SELECT 1 FROM secrets WHERE game_id=$1 AND used_round=$2 LIMIT 1", [game.id, game.current_round]);
    if (already.rowCount) {
      if (recoverLegacyUsedFlag) {
        // 이전 버전의 잘못된 소모 상태만 복구해 두고, 시크릿 등록은 하지 않는다.
        await client.query("UPDATE players SET secret_used=false WHERE id=$1", [player.id]);
        await client.query("COMMIT");
      } else {
        await client.query("ROLLBACK");
      }
      return json(409, { error: "이번 라운드에는 이미 다른 학생이 시크릿을 등록했습니다. 사용 기회는 소모되지 않았으니 다음 라운드에 다시 시도해 주세요." });
    }
    await client.query(`INSERT INTO secrets(game_id,player_id,stock_id,used_round,starts_round,ends_round)
      VALUES($1,$2,$3,$4,$5,$6)`, [game.id, player.id, stockId, game.current_round, window.starts, window.ends]);
    await client.query("UPDATE players SET secret_used=true WHERE id=$1", [player.id]);
    await client.query("COMMIT");
    return json(200, { ok: true, applied: true, starts_round: window.starts, ends_round: window.ends,
      message: `시크릿이 등록되었습니다. ${window.starts}~${window.ends}라운드에 적용됩니다.` });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return json(500, { error: error.message });
  } finally {
    client.release();
  }
}

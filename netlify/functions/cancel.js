import { db, json, tokenOf, auth } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const user = await auth(client, tokenOf(event));
    if (!user || user.type !== "teacher") {
      await client.query("ROLLBACK");
      return json(403, { error: "교사 권한이 필요합니다." });
    }

    const result = await client.query("SELECT * FROM games WHERE id=$1 FOR UPDATE", [user.game.id]);
    const game = result.rows[0];
    if (!game) {
      await client.query("ROLLBACK");
      return json(404, { error: "게임방을 찾을 수 없습니다." });
    }
    if (!["waiting", "running", "paused"].includes(game.status)) {
      await client.query("ROLLBACK");
      return json(409, { error: "대기·진행·일시 정지 상태의 게임만 취소할 수 있습니다." });
    }

    await client.query("UPDATE games SET status='cancelled', remaining_seconds=0 WHERE id=$1", [game.id]);
    await client.query("UPDATE rounds SET status='cancelled', ended_at=COALESCE(ended_at, now()) WHERE game_id=$1 AND status IN ('pending','running')", [game.id]);
    await client.query("COMMIT");
    return json(200, { ok: true, status: "cancelled", message: "게임이 취소되었습니다. 기존 게임 기록은 보존됩니다." });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return json(500, { error: `게임 취소 처리 중 오류가 발생했습니다: ${error.message}` });
  } finally {
    client.release();
  }
}

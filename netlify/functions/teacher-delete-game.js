import { db, json, bodyOf, tokenOf, authTeacherSession } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const { game_id } = bodyOf(event);
  if (!game_id) return json(400, { error: "삭제할 게임방 정보가 없습니다." });
  const client = await db().connect();
  try {
    const session = await authTeacherSession(client, tokenOf(event));
    if (!session) return json(403, { error: "교사 계정 인증이 만료되었습니다. 다시 로그인해 주세요." });
    await client.query("BEGIN");
    const result = await client.query(
      "DELETE FROM games WHERE id=$1 AND teacher_id=$2 RETURNING id,room_code",
      [game_id, session.teacher_id]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return json(404, { error: "해당 게임방을 찾을 수 없거나 관리 권한이 없습니다." });
    }
    await client.query("COMMIT");
    return json(200, { ok: true, deleted_game_id: result.rows[0].id, room_code: result.rows[0].room_code, message: "게임방을 강제 종료하고 관련 기록을 모두 삭제했습니다." });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return json(500, { error: `게임방 삭제 중 오류가 발생했습니다: ${error.message}` });
  } finally {
    client.release();
  }
}

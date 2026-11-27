import { db, json, tokenOf, authTeacherSession } from "./_shared.js";
export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const c = await db().connect();
  try {
    const session = await authTeacherSession(c, tokenOf(event));
    if (!session) return json(403, { error: "교사 계정 인증이 만료되었습니다. 다시 로그인해 주세요." });
    const rows = (await c.query(`SELECT id,room_code,teacher_token,status,total_rounds,round_minutes,current_round,school_name,grade,class_name,created_at
      FROM games WHERE teacher_id=$1 ORDER BY created_at DESC`, [session.teacher_id])).rows;
    return json(200, { games: rows });
  } catch (error) { return json(500, { error: error.message }); }
  finally { c.release(); }
}

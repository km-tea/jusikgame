import { db, json, bodyOf, makeToken } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const { room_code, player_name } = bodyOf(event);
  const roomCode = String(room_code || "").trim().toUpperCase();
  // 앞뒤 공백을 제거하고 연속된 공백을 하나로 통일해 재접속 시
  // 이름 입력의 사소한 공백 차이 때문에 신규 참가자가 생기지 않도록 한다.
  const playerName = String(player_name || "").trim().replace(/\s+/g, " ");
  if (!roomCode || !playerName || playerName.length > 24) {
    return json(400, { error: "게임방 코드와 이름을 확인해 주세요." });
  }

  const c = await db().connect();
  try {
    await c.query("BEGIN");
    const g = await c.query(
      "SELECT id,status FROM games WHERE room_code=$1 FOR UPDATE",
      [roomCode]
    );
    if (!g.rowCount) {
      await c.query("ROLLBACK");
      return json(404, { error: "게임방을 찾을 수 없습니다." });
    }
    const game = g.rows[0];

    // 같은 게임방·닉네임이면 신규 참가자를 만들지 않고 기존 참가자의 인증 토큰을 복구한다.
    const existing = await c.query(
      `SELECT token FROM players
       WHERE game_id=$1
         AND lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))=lower($2)
       ORDER BY created_at ASC LIMIT 1`,
      [game.id, playerName]
    );
    if (existing.rowCount) {
      if (!["waiting", "running", "paused"].includes(game.status)) {
        await c.query("ROLLBACK");
        return json(409, { error: "종료되거나 취소된 게임에는 재접속할 수 없습니다." });
      }
      await c.query("COMMIT");
      return json(200, { token: existing.rows[0].token, reconnected: true, player_name: playerName });
    }

    if (game.status !== "waiting") {
      await c.query("ROLLBACK");
      return json(409, { error: "이미 시작된 게임방입니다. 기존에 사용한 닉네임을 입력해 재접속해 주세요." });
    }

    const token = makeToken();
    const p = await c.query(
      "INSERT INTO players(game_id,name,token) VALUES($1,$2,$3) RETURNING id",
      [game.id, playerName, token]
    );
    await c.query(
      "INSERT INTO portfolios(player_id,stock_id,quantity) SELECT $1,id,0 FROM stocks",
      [p.rows[0].id]
    );
    await c.query("COMMIT");
    return json(200, { token, reconnected: false, player_name: playerName });
  } catch (e) {
    try { await c.query("ROLLBACK"); } catch {}
    return json(500, { error: e.code === "23505" ? "같은 이름의 참가자가 이미 있습니다." : e.message });
  } finally {
    c.release();
  }
}

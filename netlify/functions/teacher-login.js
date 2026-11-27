import { db, json, bodyOf, makeToken } from "./_shared.js";
import crypto from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(crypto.scrypt);

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(derived).toString("hex")}`;
}
async function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const { pin, action = "login", username = "", password = "", display_name = "" } = bodyOf(event);
  if (!process.env.TEACHER_PIN || String(pin || "") !== process.env.TEACHER_PIN) {
    return json(403, { error: "교사 공용 인증 번호가 올바르지 않습니다." });
  }
  const user = String(username).trim().toLowerCase();
  const pass = String(password);
  if (!/^[a-z0-9가-힣._-]{3,30}$/i.test(user)) return json(400, { error: "교사 계정 아이디는 한글·영문·숫자와 . _ -를 사용해 3~30자로 입력해 주세요." });
  if (pass.length < 10) return json(400, { error: "개인 비밀번호는 10자 이상으로 설정해 주세요." });

  const c = await db().connect();
  try {
    let account;
    if (action === "register") {
      const passwordHash = await hashPassword(pass);
      const display = String(display_name || username).trim().slice(0, 60) || user;
      try {
        const created = await c.query(
          "INSERT INTO teacher_accounts(username,display_name,password_hash) VALUES($1,$2,$3) RETURNING id,username,display_name",
          [user, display, passwordHash]
        );
        account = created.rows[0];
      } catch (error) {
        if (error.code === "23505") return json(409, { error: "이미 사용 중인 교사 계정 아이디입니다. 다른 아이디를 사용해 주세요." });
        throw error;
      }
      // 이전 공용 PIN 버전에서 만들어진 게임은 소유자를 판별할 수 없으므로,
      // 새 계정이 처음 만들어질 때 한 번만 기존 게임을 최초 계정에 귀속한다.
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(72190427)");
      await c.query("UPDATE games SET teacher_id=$1 WHERE teacher_id IS NULL", [account.id]);
      await c.query("COMMIT");
    } else if (action === "login") {
      const found = await c.query("SELECT id,username,display_name,password_hash FROM teacher_accounts WHERE username=$1", [user]);
      if (!found.rowCount || !(await verifyPassword(pass, found.rows[0].password_hash))) {
        return json(403, { error: "교사 계정 아이디 또는 개인 비밀번호가 올바르지 않습니다." });
      }
      account = found.rows[0];
    } else {
      return json(400, { error: "요청한 인증 방식을 확인해 주세요." });
    }

    const sessionToken = makeToken();
    await c.query("INSERT INTO teacher_sessions(token,teacher_id,expires_at) VALUES($1,$2,now()+interval '30 days')", [sessionToken, account.id]);
    return json(200, {
      teacher_session_token: sessionToken,
      teacher: { id: account.id, username: account.username, display_name: account.display_name },
      registered: action === "register"
    });
  } catch (error) {
    try { await c.query("ROLLBACK"); } catch {}
    return json(500, { error: error.message });
  } finally { c.release(); }
}

import { db, json, tokenOf, auth } from "./_shared.js";
import { runEngineTests } from "./engine.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const client = await db().connect();
  try {
    const user = await auth(client, tokenOf(event));
    if (!user || user.type !== "teacher") return json(403, { error: "교사 권한이 필요합니다." });
    return json(200, { ok: true, ...runEngineTests() });
  } catch (error) {
    return json(500, { error: error.message });
  } finally {
    client.release();
  }
}

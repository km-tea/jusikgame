import { db, json, bodyOf, makeToken, roomCode } from "./_shared.js";
import { ALT_DELTAS } from "./engine.js";
export async function handler(event) {
  if (event.httpMethod!=="POST") return json(405,{error:"POST 요청만 허용됩니다."});
  const {pin,rounds=24,round_minutes=5}=bodyOf(event);
  if (!process.env.TEACHER_PIN || pin!==process.env.TEACHER_PIN) return json(403,{error:"교사 인증 번호가 올바르지 않습니다."});
  if (![15,24].includes(Number(rounds)) || ![1,2,3,4,5].includes(Number(round_minutes))) return json(400,{error:"게임 설정을 확인해 주세요."});
  const client=await db().connect();
  try {
    await client.query("BEGIN");
    const code=roomCode(), token=makeToken();
    const r=await client.query(`INSERT INTO games(room_code,teacher_token,total_rounds,round_minutes) VALUES($1,$2,$3,$4) RETURNING id`,[code,token,rounds,round_minutes]);
    const gameId=r.rows[0].id;
    const names=["맛소금융","무조건설","방어제철","알트엔터","열림보안","코요테크","후자전자"];
    await client.query(`INSERT INTO game_stocks(game_id,stock_id,price,previous_price,change_amount,alt_deltas)
      SELECT $1,id,10000,10000,0,
      CASE WHEN name='알트엔터' THEN $3::jsonb ELSE '[]'::jsonb END
      FROM stocks WHERE name=ANY($2)`,[gameId,names,JSON.stringify(ALT_DELTAS)]);
    await client.query("INSERT INTO rounds(game_id,round_no,status) VALUES($1,1,'pending')",[gameId]);
    await client.query("COMMIT");
    return json(200,{room_code:code,teacher_token:token});
  } catch(e){try{await client.query("ROLLBACK");}catch{} return json(500,{error:e.message});} finally{client.release();}
}

import { db, json, bodyOf, makeToken, roomCode, authTeacherSession } from "./_shared.js";
import { ALT_DELTAS } from "./engine.js";
import { generateRuleConfig, RULE_STRENGTHS } from "../../shared/rule-variants.js";
export async function handler(event) {
  if (event.httpMethod!=="POST") return json(405,{error:"POST 요청만 허용됩니다."});
  const {teacher_session_token,school_name="",grade="",class_name="",rounds=24,round_minutes=5,rule_strength="normal"}=bodyOf(event);
  if (![15,24].includes(Number(rounds)) || ![1,2,3,4,5].includes(Number(round_minutes)) || !RULE_STRENGTHS.includes(rule_strength)) return json(400,{error:"게임 설정을 확인해 주세요."});
  const client=await db().connect();
  try {
    const session=await authTeacherSession(client,teacher_session_token);
    if(!session) return json(403,{error:"교사 인증이 만료되었습니다. 교사 인증 번호로 다시 입장해 주세요."});
    const school=String(school_name).trim().slice(0,80);
    const gradeValue=String(grade).trim().slice(0,20);
    const classValue=String(class_name).trim().slice(0,20);
    if(!school || !gradeValue || !classValue) return json(400,{error:"학교, 학년, 반을 모두 입력해 주세요."});
    await client.query("BEGIN");
    const code=roomCode(), token=makeToken();
    const ruleConfig=generateRuleConfig(rule_strength);
    const r=await client.query(`INSERT INTO games(room_code,teacher_token,total_rounds,round_minutes,teacher_session_id,teacher_id,school_name,grade,class_name,rule_config) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb) RETURNING id`,[code,token,rounds,round_minutes,session.token,session.teacher_id,school,gradeValue,classValue,JSON.stringify(ruleConfig)]);
    const gameId=r.rows[0].id;
    const names=["맛소금융","무조건설","방어제철","알트엔터","열림보안","코요테크","후자전자","새싹에너지","한결유통","별빛미디어"];
    const createdStocks=await client.query(`INSERT INTO game_stocks(game_id,stock_id,price,previous_price,change_amount,alt_deltas)
      SELECT $1,id,10000,10000,0,
      CASE WHEN name='알트엔터' THEN $3::jsonb ELSE '[]'::jsonb END
      FROM stocks WHERE name=ANY($2) RETURNING stock_id`,[gameId,names,JSON.stringify(ALT_DELTAS)]);
    if(createdStocks.rowCount!==10) throw new Error("신규 종목 3개가 데이터베이스에 등록되지 않았습니다. 주식 추가 SQL을 먼저 실행해 주세요.");
    await client.query("INSERT INTO rounds(game_id,round_no,status) VALUES($1,1,'pending')",[gameId]);
    await client.query("COMMIT");
    return json(200,{room_code:code,teacher_token:token,school_name:school,grade,class_name:classValue,rule_strength,rule_config:ruleConfig});
  } catch(e){try{await client.query("ROLLBACK");}catch{} return json(500,{error:e.message});} finally{client.release();}
}

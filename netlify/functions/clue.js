import { db, json, bodyOf, tokenOf, auth } from "./_shared.js";
import { rulesFor } from "../../shared/rule-disclosure.js";

const COST = 5000;
export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405,{error:"POST 요청만 허용됩니다."});
  const stockId=Number(bodyOf(event).stock_id);
  if(!Number.isInteger(stockId)||stockId<1) return json(400,{error:"확인할 종목을 선택해 주세요."});
  const client=await db().connect();
  try{
    await client.query("BEGIN");
    const user=await auth(client,tokenOf(event));
    if(!user||user.type!=="player"){await client.query("ROLLBACK");return json(403,{error:"학생 로그인 정보가 없습니다."});}
    const player=(await client.query("SELECT id,game_id,cash FROM players WHERE id=$1 FOR UPDATE",[user.player.id])).rows[0];
    const game=(await client.query("SELECT id,status,total_rounds,current_round,rule_config FROM games WHERE id=$1",[player.game_id])).rows[0];
    if(!game||game.status!=="running"){await client.query("ROLLBACK");return json(409,{error:"게임이 진행 중일 때만 힌트를 구매할 수 있습니다."});}
    const stock=(await client.query("SELECT s.id,s.name FROM stocks s JOIN game_stocks gs ON gs.stock_id=s.id WHERE gs.game_id=$1 AND s.id=$2",[game.id,stockId])).rows[0];
    if(!stock){await client.query("ROLLBACK");return json(404,{error:"종목을 찾을 수 없습니다."});}
    const stockCount=Number((await client.query("SELECT COUNT(*)::int count FROM game_stocks WHERE game_id=$1",[game.id])).rows[0].count);
    const rule=rulesFor(Number(game.current_round),Number(game.total_rounds),game.rule_config,stockCount).find(x=>x.stock_name===stock.name);
    if(!rule?.next_clue||!rule.next_clue_round){await client.query("ROLLBACK");return json(409,{error:"이 종목에는 더 공개될 힌트가 없습니다."});}
    const exists=await client.query("SELECT 1 FROM rule_clue_purchases WHERE player_id=$1 AND stock_id=$2 AND reveal_round=$3",[player.id,stock.id,rule.next_clue_round]);
    if(exists.rowCount){await client.query("ROLLBACK");return json(409,{error:"이 단계의 힌트는 이미 구매했습니다."});}
    const charged=await client.query("UPDATE players SET cash=cash-$1 WHERE id=$2 AND cash >= $1 RETURNING cash",[COST,player.id]);
    if(!charged.rowCount){await client.query("ROLLBACK");return json(409,{error:"보유 현금이 부족합니다. 힌트 구매에는 5,000원이 필요합니다."});}
    await client.query(`INSERT INTO rule_clue_purchases(game_id,player_id,stock_id,reveal_round,clue_text,cost)
      VALUES($1,$2,$3,$4,$5,$6)`,[game.id,player.id,stock.id,rule.next_clue_round,rule.next_clue,COST]);
    await client.query("COMMIT");
    return json(200,{ok:true,cash:Number(charged.rows[0].cash),message:`${stock.name}의 ${rule.next_clue_round}라운드 공개 예정 힌트를 확인했습니다. 5,000원을 사용했습니다.`});
  }catch(error){try{await client.query("ROLLBACK");}catch{}return json(500,{error:error.message});}
  finally{client.release();}
}

import {db,json,tokenOf,auth} from "./_shared.js";
export async function handler(e){
 const c=await db().connect();try{
  const a=await auth(c,tokenOf(e));if(!a||a.type!=="teacher")return json(403,{error:"교사 권한이 필요합니다."});
  if(a.game.status!=="waiting")return json(409,{error:"대기 상태에서만 시작할 수 있습니다."});
  const count=await c.query("SELECT count(*)::int n FROM players WHERE game_id=$1",[a.game.id]);
  if(!count.rows[0].n)return json(400,{error:"참가 학생이 없습니다."});
  await c.query("UPDATE games SET status='running',current_round=1,round_started_at=now(),remaining_seconds=round_minutes*60 WHERE id=$1",[a.game.id]);
  await c.query("UPDATE rounds SET status='running',started_at=now() WHERE game_id=$1 AND round_no=1",[a.game.id]);
  await c.query("INSERT INTO stock_history(game_id,round_no,stock_id,price,change_amount,total_held) SELECT $1,1,stock_id,price,0,0 FROM game_stocks WHERE game_id=$1 ON CONFLICT DO NOTHING",[a.game.id]);
  return json(200,{ok:true});
 }catch(e){return json(500,{error:e.message});}finally{c.release();}
}

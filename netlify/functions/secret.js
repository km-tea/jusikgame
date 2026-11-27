import { secretWindow } from "./engine.js";
import {db,json,bodyOf,tokenOf,auth} from "./_shared.js";
export async function handler(e){
 const {stock_id}=bodyOf(e),c=await db().connect();
 try{
  await c.query("BEGIN");
  const a=await auth(c,tokenOf(e));if(!a||a.type!=="player"){await c.query("ROLLBACK");return json(403,{error:"학생 권한이 필요합니다."});}
  const g=(await c.query("SELECT * FROM games WHERE id=$1 FOR UPDATE",[a.player.game_id])).rows[0];
  const window=secretWindow(g.current_round,g.total_rounds);
  if(g.status!=="running"||a.player.secret_used||!window){await c.query("ROLLBACK");return json(409,{error:"시크릿을 사용할 수 없습니다."});}
  const stock=await c.query("SELECT 1 FROM game_stocks WHERE game_id=$1 AND stock_id=$2",[g.id,stock_id]);
  if(!stock.rowCount){await c.query("ROLLBACK");return json(404,{error:"종목을 찾을 수 없습니다."});}
  const {starts,ends}=window;
  await c.query("UPDATE players SET secret_used=true WHERE id=$1",[a.player.id]);
  const already=await c.query("SELECT 1 FROM secrets WHERE game_id=$1 AND used_round=$2",[g.id,g.current_round]);
  if(!already.rowCount) await c.query("INSERT INTO secrets(game_id,player_id,stock_id,used_round,starts_round,ends_round) VALUES($1,$2,$3,$4,$5,$6)",[g.id,a.player.id,stock_id,g.current_round,starts,ends]);
  await c.query("COMMIT");return json(200,{ok:true,applied:!already.rowCount});
 }catch(e){await c.query("ROLLBACK");return json(500,{error:e.message});}finally{c.release();}
}

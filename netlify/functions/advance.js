import {db,json,tokenOf,auth,finishRound} from "./_shared.js";
export async function handler(e){
 const c=await db().connect();try{
  await c.query("BEGIN");
  const a=await auth(c,tokenOf(e));if(!a||a.type!=="teacher"){await c.query("ROLLBACK");return json(403,{error:"교사 권한이 필요합니다."});}
  const g=(await c.query("SELECT * FROM games WHERE id=$1 FOR UPDATE",[a.game.id])).rows[0];
  if(g.status!=="running"){await c.query("ROLLBACK");return json(409,{error:"진행 중인 게임이 아닙니다."});}
  await finishRound(c,g);
  await c.query("COMMIT");return json(200,{ok:true});
 }catch(e){await c.query("ROLLBACK");return json(500,{error:e.message});}finally{c.release();}
}

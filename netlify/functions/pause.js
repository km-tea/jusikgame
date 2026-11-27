import {db,json,tokenOf,auth} from "./_shared.js";
export async function handler(e){
 const c=await db().connect();
 try{
  await c.query("BEGIN");
  const a=await auth(c,tokenOf(e));
  if(!a||a.type!=="teacher"){await c.query("ROLLBACK");return json(403,{error:"교사 권한이 필요합니다."});}
  const g=(await c.query("SELECT * FROM games WHERE id=$1 FOR UPDATE",[a.game.id])).rows[0];
  if(g.status!=="running"){await c.query("ROLLBACK");return json(409,{error:"진행 중인 게임이 아닙니다."});}
  const total=Number(g.remaining_seconds ?? Number(g.round_minutes)*60);
  const elapsed=g.round_started_at?Math.floor((Date.now()-new Date(g.round_started_at).getTime())/1000):0;
  const remaining=Math.max(0,total-elapsed);
  await c.query("UPDATE games SET status='paused',remaining_seconds=$1 WHERE id=$2",[remaining,g.id]);
  await c.query("COMMIT");return json(200,{ok:true,remaining_seconds:remaining});
 }catch(e){await c.query("ROLLBACK");return json(500,{error:e.message});}finally{c.release();}
}

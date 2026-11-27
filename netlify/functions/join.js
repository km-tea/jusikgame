import { db,json,bodyOf,makeToken } from "./_shared.js";
export async function handler(event){
 if(event.httpMethod!=="POST")return json(405,{error:"POST 요청만 허용됩니다."});
 const {room_code,player_name}=bodyOf(event);
 if(!room_code||!player_name||player_name.length>24)return json(400,{error:"게임방 코드와 이름을 확인해 주세요."});
 const c=await db().connect();
 try{
  const g=await c.query("SELECT id,status FROM games WHERE room_code=$1",[String(room_code).toUpperCase()]);
  if(!g.rowCount)return json(404,{error:"게임방을 찾을 수 없습니다."});
  if(g.rows[0].status!=="waiting")return json(409,{error:"이미 시작된 게임방에는 입장할 수 없습니다."});
  const token=makeToken();
  const p=await c.query("INSERT INTO players(game_id,name,token) VALUES($1,$2,$3) RETURNING id",[g.rows[0].id,player_name.trim(),token]);
  await c.query("INSERT INTO portfolios(player_id,stock_id,quantity) SELECT $1,id,0 FROM stocks",[p.rows[0].id]);
  return json(200,{token});
 }catch(e){return json(500,{error:e.code==="23505"?"같은 이름의 참가자가 이미 있습니다.":e.message});}finally{c.release();}
}

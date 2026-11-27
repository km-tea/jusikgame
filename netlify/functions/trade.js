import {db,json,bodyOf,tokenOf,auth} from "./_shared.js";
export async function handler(e){
 if(e.httpMethod!=="POST")return json(405,{error:"POST 요청만 허용됩니다."});
 const {stock_id,side,quantity}=bodyOf(e),q=Number(quantity);
 if(!Number.isInteger(q)||q<1||q>100000||!["buy","sell"].includes(side))return json(400,{error:"거래 수량을 확인해 주세요."});
 const c=await db().connect();
 try{
  await c.query("BEGIN");
  const a=await auth(c,tokenOf(e));if(!a||a.type!=="player"){await c.query("ROLLBACK");return json(403,{error:"학생 로그인 정보가 없습니다."});}
  const g=(await c.query("SELECT * FROM games WHERE id=$1 FOR UPDATE",[a.player.game_id])).rows[0];
  if(g.status!=="running"){await c.query("ROLLBACK");return json(409,{error:"현재 거래할 수 있는 상태가 아닙니다."});}
  const s=(await c.query("SELECT * FROM game_stocks WHERE game_id=$1 AND stock_id=$2 FOR UPDATE",[a.player.game_id,stock_id])).rows[0];
  if(!s){await c.query("ROLLBACK");return json(404,{error:"종목을 찾을 수 없습니다."});}
  const p=(await c.query("SELECT * FROM portfolios WHERE player_id=$1 AND stock_id=$2 FOR UPDATE",[a.player.id,stock_id])).rows[0];
  if(side==="buy"){
    const cost=Number(s.price)*q;
    const upd=await c.query("UPDATE players SET cash=cash-$1 WHERE id=$2 AND cash >= $1",[cost,a.player.id]);
    if(!upd.rowCount){await c.query("ROLLBACK");return json(409,{error:"보유 현금이 부족합니다."});}
    await c.query("UPDATE portfolios SET quantity=quantity+$1 WHERE player_id=$2 AND stock_id=$3",[q,a.player.id,stock_id]);
  }else{
    const upd=await c.query("UPDATE portfolios SET quantity=quantity-$1 WHERE player_id=$2 AND stock_id=$3 AND quantity >= $1",[q,a.player.id,stock_id]);
    if(!upd.rowCount){await c.query("ROLLBACK");return json(409,{error:"보유 주식 수량이 부족합니다."});}
    await c.query("UPDATE players SET cash=cash+$1 WHERE id=$2",[Number(s.price)*q,a.player.id]);
  }
  await c.query("INSERT INTO trades(game_id,player_id,stock_id,round_no,side,quantity,unit_price) VALUES($1,$2,$3,$4,$5,$6,$7)",[g.id,a.player.id,stock_id,g.current_round,side,q,s.price]);
  await c.query("COMMIT");return json(200,{ok:true});
 }catch(e){await c.query("ROLLBACK");return json(500,{error:e.message});}finally{c.release();}
}

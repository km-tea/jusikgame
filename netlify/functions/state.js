import {db,json,tokenOf,auth,activeSecret,finishRound} from "./_shared.js";
const rulesFor=(round,total)=>{
 const items={
 "맛소금융":[[20,"4개 이상의"],[5,"주식이"],[15,"상승할"],[5,"경우"],[0,"다음 라운드 +20%,"],[20,"4개 이상의"],[5,"주식이"],[15,"하락할 경우"],[0,"다음"],[10,"라운드 -10%"]],
 "무조건설":[[20,"방어제철의"],[0,"가격이"],[10,"올랐으면 +10%,"],[5,"그렇지 않으면"],[15,"-10%"]],
 "방어제철":[[20,"방어제철의"],[5,"보유 총량이"],[15,"증가한 만큼"],[10,"1주당"],[0,"-200원,"],[15,"감소한 만큼"],[0,"1주당 +200원"]],
 "알트엔터":[[5,"알트엔터의"],[10,"주가 변동"],[15,"그래프는"],[20,"미스터리 거래소 로고"],[15,"와 일치"],[0,"한다"]],
 "열림보안":[[15,"후자전자에"],[20,"시크릿이 걸려"],[0,"있으면"],[5,"+13%,"],[0,"그렇지"],[5,"않으면"],[10,"-1000원"]],
 "코요테크":[[5,"코요테크의"],[15,"매수량이"],[20,"후자전자의"],[0,"매수량"],[15,"보다"],[0,"많을 경우"],[10,"+1400원,"],[5,"그렇지 않으면"],[10,"-700원"]],
 "후자전자":[[10,"후자전자의"],[15,"보유 총량이"],[20,"10주"],[5,"이상"],[20,"30주"],[5,"이하이면"],[0,"+1500원,"],[5,"그렇지 않으면"],[15,"-1000원"]]
 };
 const pub=total===24?[5,10,15,20]:[3,6,9,12];
 const nextStage=pub.find(n=>n>round);
 return Object.entries(items).map(([stock_name,parts])=>({stock_name,display:parts.map(([rawAt,word])=>{
  if(rawAt===0)return word;
  const at=total===24?rawAt:Math.max(1,Math.round(rawAt*.6));
  if(at<=round)return word;
  const dots="●".repeat(Math.max(2,[...word.replace(/\s/g,"")].length));
  if(at===nextStage)return `[[NEXT:${dots}]]`;
  return dots;
 }).join(" ")}));
};
export async function handler(e){
 const c=await db().connect();
 try{
  await c.query("BEGIN");
  const a=await auth(c,tokenOf(e));
  if(!a){await c.query("ROLLBACK");return json(403,{error:"로그인이 필요합니다."});}
  const gameId=a.type==="teacher"?a.game.id:a.player.game_id;
  let g=(await c.query("SELECT id,room_code,status,total_rounds,round_minutes,current_round,round_started_at,remaining_seconds FROM games WHERE id=$1 FOR UPDATE",[gameId])).rows[0];
  const roundSeconds=Number(g.remaining_seconds ?? Number(g.round_minutes)*60);
  const elapsed=g.round_started_at?Math.floor((Date.now()-new Date(g.round_started_at).getTime())/1000):0;
  // Server-side round clock: the game row lock prevents duplicate round transitions.
  if(g.status==="running" && g.round_started_at && elapsed>=roundSeconds){
    await finishRound(c,g);
    g=(await c.query("SELECT id,room_code,status,total_rounds,round_minutes,current_round,round_started_at,remaining_seconds FROM games WHERE id=$1",[gameId])).rows[0];
  }
  const secondsRemaining=g.status==="paused"?Number(g.remaining_seconds ?? 0):g.status==="running"?Math.max(0,Number(g.remaining_seconds ?? Number(g.round_minutes)*60)-Math.floor((Date.now()-new Date(g.round_started_at).getTime())/1000)):0;
  await c.query("COMMIT");
  const players=(await c.query(`SELECT p.id,p.name,ah.total_asset,ah.rank FROM players p
   LEFT JOIN asset_history ah ON ah.player_id=p.id AND ah.game_id=p.game_id AND ah.round_no=$2
   WHERE p.game_id=$1 ORDER BY ah.rank NULLS LAST,p.created_at`,[gameId,g.current_round])).rows;
  const me=a.type==="player"?(await c.query("SELECT id,name,cash,secret_used FROM players WHERE id=$1",[a.player.id])).rows[0]:null;
  const stocks=(await c.query("SELECT s.id,s.name,gs.price,gs.change_amount FROM stocks s JOIN game_stocks gs ON gs.stock_id=s.id WHERE gs.game_id=$1 ORDER BY s.id",[gameId])).rows;
  const out=[];
  for(const s of stocks){
   const secret=await activeSecret(c,gameId,s.id,g.current_round);
   const snap=(await c.query("SELECT buy_volume,sell_volume,total_held FROM stock_history WHERE game_id=$1 AND round_no=$2 AND stock_id=$3",[gameId,g.current_round,s.id])).rows[0] || {buy_volume:0,sell_volume:0,total_held:0};
   const hide=secret&&a.type!=="teacher";
   out.push({id:s.id,name:s.name,price:hide?null:Number(s.price),change_amount:hide?null:Number(s.change_amount),buy_volume:hide?null:Number(snap.buy_volume),sell_volume:hide?null:Number(snap.sell_volume),total_held:hide?null:Number(snap.total_held)});
  }
  let portfolio=[];
  if(me) portfolio=(await c.query(`SELECT s.name,p.quantity,gs.price FROM portfolios p
    JOIN stocks s ON s.id=p.stock_id JOIN game_stocks gs ON gs.stock_id=s.id AND gs.game_id=$2
    WHERE p.player_id=$1 ORDER BY s.id`,[me.id,gameId])).rows;
  const myValue=me?portfolio.reduce((n,p)=>n+Number(p.quantity)*Number(p.price),0):0;
  const hidden=a.type==="player" && (await c.query("SELECT 1 FROM secrets WHERE game_id=$1 AND starts_round<=$2 AND ends_round>=$2 LIMIT 1",[gameId,g.current_round])).rowCount>0;
  const rankPlayers=players.map(p=>({...p,total_asset:hidden&&a.type!=="teacher"?null:p.total_asset}));
  const rules=rulesFor(g.current_round,g.total_rounds);
  const gameView={...g,seconds_remaining:secondsRemaining};
  if(a.type==="teacher")return json(200,{game:gameView,players:rankPlayers,stocks:out,rules});
  return json(200,{game:gameView,players:rankPlayers,stocks:out,me:{...me,stock_value:hidden?null:myValue,total_asset:hidden?null:Number(me.cash)+myValue},portfolio:portfolio.map(p=>({...p,price:hidden?null:Number(p.price)})),rules});
 }catch(e){try{await c.query("ROLLBACK");}catch{} return json(500,{error:e.message});}finally{c.release();}
}

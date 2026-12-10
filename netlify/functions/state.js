import {db,json,tokenOf,auth,finishRound} from "./_shared.js";
import { rulesFor } from "../../shared/rule-disclosure.js";
import { describeRuleConfig } from "../../shared/rule-variants.js";
export async function handler(e){
 const c=await db().connect();
 let inTx=false;
 try{
  const a=await auth(c,tokenOf(e));
  if(!a)return json(403,{error:"로그인이 필요합니다."});
  const gameId=a.type==="teacher"?a.game.id:a.player.game_id;
  // 학생들의 주기적 화면 갱신은 일반 조회로 처리한다. 라운드 종료 시점에만
  // 잠금을 걸어 여러 학생의 조회가 거래/시작 요청을 막지 않게 한다.
  let g=(await c.query("SELECT id,room_code,status,total_rounds,round_minutes,current_round,round_started_at,remaining_seconds,school_name,grade,class_name,rule_config FROM games WHERE id=$1",[gameId])).rows[0];
  if(!g)return json(404,{error:"게임방 정보를 찾을 수 없습니다."});
  let roundSeconds=Number(g.remaining_seconds ?? Number(g.round_minutes)*60);
  let elapsed=g.round_started_at?Math.floor((Date.now()-new Date(g.round_started_at).getTime())/1000):0;
  if(g.status==="running" && g.round_started_at && elapsed>=roundSeconds){
    await c.query("BEGIN"); inTx=true;
    g=(await c.query("SELECT id,room_code,status,total_rounds,round_minutes,current_round,round_started_at,remaining_seconds,school_name,grade,class_name,rule_config FROM games WHERE id=$1 FOR UPDATE",[gameId])).rows[0];
    roundSeconds=Number(g.remaining_seconds ?? Number(g.round_minutes)*60);
    elapsed=g.round_started_at?Math.floor((Date.now()-new Date(g.round_started_at).getTime())/1000):0;
    if(g.status==="running" && g.round_started_at && elapsed>=roundSeconds){
      await finishRound(c,g);
      g=(await c.query("SELECT id,room_code,status,total_rounds,round_minutes,current_round,round_started_at,remaining_seconds,school_name,grade,class_name,rule_config FROM games WHERE id=$1",[gameId])).rows[0];
    }
    await c.query("COMMIT"); inTx=false;
  }
  const secondsRemaining=g.status==="paused"?Number(g.remaining_seconds ?? 0):g.status==="running"?Math.max(0,Number(g.remaining_seconds ?? Number(g.round_minutes)*60)-Math.floor((Date.now()-new Date(g.round_started_at).getTime())/1000)):0;
  const players=(await c.query(`SELECT p.id,p.name,p.cash,p.secret_used,
    COALESCE(SUM(po.quantity*gs.price),0)::bigint stock_value,
    (p.cash+COALESCE(SUM(po.quantity*gs.price),0))::bigint total_asset,
    COALESCE(SUM(po.quantity),0)::int total_shares
    FROM players p
    LEFT JOIN portfolios po ON po.player_id=p.id
    LEFT JOIN game_stocks gs ON gs.stock_id=po.stock_id AND gs.game_id=p.game_id
    WHERE p.game_id=$1 GROUP BY p.id ORDER BY total_asset DESC,p.created_at`,[gameId])).rows;
  const me=a.type==="player"?(await c.query("SELECT id,name,cash,secret_used FROM players WHERE id=$1",[a.player.id])).rows[0]:null;
  const stocks=(await c.query("SELECT s.id,s.name,gs.price,gs.change_amount FROM stocks s JOIN game_stocks gs ON gs.stock_id=s.id WHERE gs.game_id=$1 ORDER BY s.id",[gameId])).rows;
  const volumeRows=(await c.query(`SELECT stock_id,
    COALESCE(SUM(quantity) FILTER(WHERE side='buy'),0)::int buy_volume,
    COALESCE(SUM(quantity) FILTER(WHERE side='sell'),0)::int sell_volume
    FROM trades WHERE game_id=$1 AND round_no=$2 GROUP BY stock_id`,[gameId,g.current_round])).rows;
  // 라운드별 확정 주가 기록. 1라운드 시작 가격(10,000원)부터
  // 각 라운드 종료 후 확정된 가격을 순서대로 제공한다.
  const historyRows=(await c.query(`SELECT stock_id,round_no,price,change_amount
    FROM stock_history WHERE game_id=$1 ORDER BY stock_id,round_no`,[gameId])).rows;
  const historyByStock=new Map();
  for(const row of historyRows){
    const id=Number(row.stock_id);
    if(!historyByStock.has(id)) historyByStock.set(id,[]);
    historyByStock.get(id).push({round:Number(row.round_no),price:Number(row.price),change_amount:Number(row.change_amount)});
  }
  const volumeByStock=new Map(volumeRows.map(row=>[Number(row.stock_id),row]));
  const heldRows=(await c.query(`SELECT po.stock_id,COALESCE(SUM(po.quantity),0)::int total_held
    FROM portfolios po JOIN players p ON p.id=po.player_id
    WHERE p.game_id=$1 GROUP BY po.stock_id`,[gameId])).rows;
  const heldByStock=new Map(heldRows.map(row=>[Number(row.stock_id),Number(row.total_held)]));
  const activeSecretRows=(await c.query("SELECT DISTINCT stock_id FROM secrets WHERE game_id=$1 AND starts_round<=$2 AND ends_round>=$2",[gameId,g.current_round])).rows;
  const activeSecretIds=new Set(activeSecretRows.map(row=>Number(row.stock_id)));
  const out=[];
  for(const stock of stocks){
   const secret=activeSecretIds.has(Number(stock.id));
   const volume=volumeByStock.get(Number(stock.id))||{buy_volume:0,sell_volume:0};
   const hide=secret&&a.type!=="teacher";
   out.push({id:stock.id,name:stock.name,price:hide?null:Number(stock.price),change_amount:hide?null:Number(stock.change_amount),
    buy_volume:hide?null:Number(volume.buy_volume),sell_volume:hide?null:Number(volume.sell_volume),
    total_held:hide?null:(heldByStock.get(Number(stock.id))||0),
    // 시크릿 적용 중인 종목은 학생에게 과거 가격 그래프도 공개하지 않는다.
    history:hide?null:(historyByStock.get(Number(stock.id))||[]),
    secret_active:a.type==="teacher"?secret:undefined});
  }
  let portfolio=[];
  if(me) portfolio=(await c.query(`SELECT s.name,p.quantity,gs.price FROM portfolios p
    JOIN stocks s ON s.id=p.stock_id JOIN game_stocks gs ON gs.stock_id=s.id AND gs.game_id=$2
    WHERE p.player_id=$1 ORDER BY s.id`,[me.id,gameId])).rows;
  const myValue=me?portfolio.reduce((n,p)=>n+Number(p.quantity)*Number(p.price),0):0;
  const hidden=a.type==="player" && (await c.query("SELECT 1 FROM secrets WHERE game_id=$1 AND starts_round<=$2 AND ends_round>=$2 LIMIT 1",[gameId,g.current_round])).rowCount>0;
  const rankPlayers=players.map((p,index)=>({id:p.id,name:p.name,total_asset:hidden&&a.type!=="teacher"?null:Number(p.total_asset),rank:index+1}));
  let rules=rulesFor(g.current_round,g.total_rounds,g.rule_config,stocks.length).filter(rule=>stocks.some(stock=>stock.name===rule.stock_name));
  rules=rules.map(({next_clue,next_clue_round,...rule})=>({...rule,stock_id:Number(stocks.find(stock=>stock.name===rule.stock_name)?.id),has_next_clue:Boolean(next_clue),next_clue_round}));
  if(a.type==="player"){
   const clueRows=(await c.query(`SELECT s.name stock_name,rcp.reveal_round,rcp.clue_text,rcp.created_at
    FROM rule_clue_purchases rcp JOIN stocks s ON s.id=rcp.stock_id
    WHERE rcp.game_id=$1 AND rcp.player_id=$2 AND rcp.reveal_round>$3 ORDER BY rcp.created_at,rcp.id`,[gameId,a.player.id,g.current_round])).rows;
   const byStock=new Map();
   for(const clue of clueRows){if(!byStock.has(clue.stock_name))byStock.set(clue.stock_name,[]);byStock.get(clue.stock_name).push({round:Number(clue.reveal_round),text:clue.clue_text});}
   rules=rules.map(rule=>({...rule,paid_clues:byStock.get(rule.stock_name)||[]}));
  }
  const actualRules=a.type==="teacher"?describeRuleConfig(g.rule_config,stocks.length):undefined;
  const gameView={...g,seconds_remaining:secondsRemaining,server_time:Date.now()};
  delete gameView.rule_config;
  if(a.type==="teacher") gameView.rule_strength=g.rule_config?.strength || "original";
  if(a.type==="teacher"){
   const tradeHistory=(await c.query(`SELECT t.id,p.name player_name,s.name stock_name,t.round_no,t.side,t.quantity,t.unit_price,t.created_at
    FROM trades t JOIN players p ON p.id=t.player_id JOIN stocks s ON s.id=t.stock_id
    WHERE t.game_id=$1 ORDER BY t.created_at DESC,t.id DESC LIMIT 100`,[gameId])).rows;
   const secretHistory=(await c.query(`SELECT p.name player_name,s.name stock_name,se.used_round,se.starts_round,se.ends_round,
    (se.starts_round<=$2 AND se.ends_round>=$2) active
    FROM secrets se JOIN players p ON p.id=se.player_id JOIN stocks s ON s.id=se.stock_id
    WHERE se.game_id=$1 ORDER BY se.used_round DESC,se.id DESC`,[gameId,g.current_round])).rows;
   const playerPortfolioRows=(await c.query(`SELECT po.player_id,s.id stock_id,s.name,po.quantity,gs.price
    FROM portfolios po JOIN players pl ON pl.id=po.player_id
    JOIN stocks s ON s.id=po.stock_id
    JOIN game_stocks gs ON gs.game_id=pl.game_id AND gs.stock_id=po.stock_id
    WHERE pl.game_id=$1 ORDER BY po.player_id,s.id`,[gameId])).rows;
   const portfoliosByPlayer=new Map();
   for(const row of playerPortfolioRows){
    if(!portfoliosByPlayer.has(row.player_id))portfoliosByPlayer.set(row.player_id,[]);
    portfoliosByPlayer.get(row.player_id).push({stock_id:Number(row.stock_id),name:row.name,quantity:Number(row.quantity),price:Number(row.price)});
   }
   const playerDetails=players.map(p=>({id:p.id,name:p.name,cash:Number(p.cash),stock_value:Number(p.stock_value),total_asset:Number(p.total_asset),total_shares:Number(p.total_shares),secret_used:p.secret_used,portfolio:portfoliosByPlayer.get(p.id)||[]}));
   return json(200,{game:gameView,players:rankPlayers,player_details:playerDetails,stocks:out,trade_history:tradeHistory,secret_history:secretHistory,rules,actual_rules:actualRules});
  }
  return json(200,{game:gameView,players:rankPlayers,stocks:out,me:{...me,stock_value:hidden?null:myValue,total_asset:hidden?null:Number(me.cash)+myValue},portfolio:portfolio.map(p=>({...p,price:hidden?null:Number(p.price)})),rules});
 }catch(e){if(inTx){try{await c.query("ROLLBACK");}catch{}} return json(500,{error:e.message});}finally{c.release();}
}

import { calculateRound } from "./engine.js";
import pg from "pg";
import crypto from "node:crypto";
const { Pool } = pg;
let pool;
export function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL 환경 변수가 설정되지 않았습니다.");
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5, idleTimeoutMillis: 10000 });
  return pool;
}
export const json = (statusCode, body) => ({ statusCode, headers: { "Content-Type":"application/json", "Access-Control-Allow-Origin": process.env.APP_ORIGIN || "*" }, body: JSON.stringify(body) });
export const bodyOf = e => {
  try {
    const raw = e.isBase64Encoded && e.body ? Buffer.from(e.body, "base64").toString("utf8") : (e.body || "{}");
    return JSON.parse(raw || "{}");
  } catch { return {}; }
};
export const tokenOf = e => {
  const headers = e.headers || {};
  const multi = e.multiValueHeaders || {};
  const raw = headers.authorization || headers.Authorization || multi.authorization?.[0] || multi.Authorization?.[0] || "";
  return String(raw).replace(/^Bearer\s+/i, "").trim();
};
export const makeToken = () => crypto.randomBytes(32).toString("hex");
export const roomCode = () => crypto.randomBytes(3).toString("hex").toUpperCase();
export async function authTeacherSession(client, token) {
  if (!token) return null;
  const r = await client.query("SELECT token,teacher_id,created_at FROM teacher_sessions WHERE token=$1 AND teacher_id IS NOT NULL AND (expires_at IS NULL OR expires_at>now())", [token]);
  return r.rowCount ? r.rows[0] : null;
}
export async function auth(client, token) {
  const p = await client.query("SELECT id,game_id,name,cash,secret_used FROM players WHERE token=$1",[token]);
  if (p.rowCount) return { type:"player", player:p.rows[0] };
  const t = await client.query("SELECT id,room_code,status,total_rounds,round_minutes,current_round,round_started_at,teacher_token FROM games WHERE teacher_token=$1",[token]);
  if (t.rowCount) return { type:"teacher", game:t.rows[0] };
  return null;
}
export async function activeSecret(client, gameId, stockId, roundNo) {
  const r = await client.query("SELECT 1 FROM secrets WHERE game_id=$1 AND stock_id=$2 AND starts_round<=$3 AND ends_round>=$3 LIMIT 1",[gameId,stockId,roundNo]);
  return r.rowCount > 0;
}
export async function stockRules(rounds) {
  const open = {
    "맛소금융":[[20,"4개 이상의"],[5,"주식이"],[15,"상승할"],[5,"경우"],[10,"다음 라운드 +20%"],[20,"4개 이상의"],[5,"주식이"],[15,"하락할 경우"],[10,"다음 라운드 -10%"]],
    "무조건설":[[20,"방어제철의"],[10,"가격이 올랐으면 +10%"],[5,"그렇지 않으면"],[15,"-10%"]],
    "방어제철":[[20,"방어제철의"],[5,"보유 총량이"],[15,"증가한 만큼"],[10,"1주당 -200원"],[15,"감소한 만큼"],[10,"1주당 +200원"]],
    "알트엔터":[[5,"알트엔터의"],[10,"주가 변동"],[15,"그래프는"],[20,"미스터리 거래소 로고"],[15,"와 일치한다"]],
    "열림보안":[[15,"후자전자에"],[20,"시크릿이 걸려"],[5,"있으면 +13%"],[5,"그렇지 않으면"],[10,"-1000원"]],
    "코요테크":[[5,"코요테크의"],[15,"매수량이"],[20,"후자전자의"],[15,"매수량보다"],[10,"많을 경우 +1400원"],[5,"그렇지 않으면"],[10,"-700원"]],
    "후자전자":[[10,"후자전자의"],[15,"보유 총량이"],[20,"10주"],[5,"이상"],[20,"30주"],[5,"이하이면 +1500원"],[5,"그렇지 않으면"],[15,"-1000원"]],
    "새싹에너지":[[15,"방어제철의"],[0,"주가가"],[5,"상승하면"],[10,"+800원,"],[5,"그렇지 않으면"],[10,"-500원"]],
    "한결유통":[[15,"코요테크의 매수량이"],[10,"열림보안의 매수량보다"],[0,"많으면"],[5,"+1,100원,"],[0,"그렇지 않으면"],[5,"-600원"]],
    "별빛미디어":[[15,"알트엔터의"],[0,"주가가"],[5,"상승하면"],[10,"+5%,"],[0,"그렇지 않으면"],[10,"-3%"]]
  };
  const stage = rounds===24 ? [5,10,15,20] : [3,6,9,12];
  return Object.entries(open).map(([stock_name,parts])=>({
    stock_name,
    display: parts.map(([at,word]) => {
      const revealAt = rounds===24 ? at : Math.max(1,Math.round(at*0.6));
      if (revealAt <= (globalThis.__round || 0)) return word;
      const next = stage.find(n=>n>= (globalThis.__round||0) && revealAt===n);
      return next ? `<next>${"●".repeat(Math.max(2,word.replace(/\s/g,"").length))}</next>` : "●".repeat(Math.max(2,word.replace(/\s/g,"").length));
    }).join(" "),
    parts
  }));
}

export async function finishRound(client, game) {
  const roundNo = Number(game.current_round);
  const nextRound = roundNo + 1;
  const isFinalRound = roundNo >= Number(game.total_rounds);
  const snapshotRound = isFinalRound ? roundNo : nextRound;
  const ss = (await client.query("SELECT s.id,s.name,gs.price,gs.alt_deltas FROM stocks s JOIN game_stocks gs ON gs.stock_id=s.id WHERE gs.game_id=$1 ORDER BY s.id",[game.id])).rows;
  const volume = (await client.query(`SELECT stock_id,
    COALESCE(SUM(quantity) FILTER(WHERE side='buy'),0)::int buys,
    COALESCE(SUM(quantity) FILTER(WHERE side='sell'),0)::int sells
    FROM trades WHERE game_id=$1 AND round_no=$2 GROUP BY stock_id`,[game.id,roundNo])).rows;
  const vol = new Map(volume.map(x=>[Number(x.stock_id),x]));
  const heldRows = (await client.query(`SELECT stock_id,COALESCE(SUM(quantity),0)::int total
    FROM portfolios p JOIN players pl ON pl.id=p.player_id WHERE pl.game_id=$1 GROUP BY stock_id`,[game.id])).rows;
  const held = new Map(heldRows.map(x=>[Number(x.stock_id),Number(x.total)]));
  // 현재 라운드 시작 시점의 스냅샷(roundNo)이 직전 라운드 종료 보유량이다.
  // 다음 라운드 종료 기록은 roundNo+1에 저장되므로 roundNo-1을 조회하면 한 라운드 밀린다.
  const prevHeldRows = (await client.query("SELECT stock_id,total_held FROM stock_history WHERE game_id=$1 AND round_no=$2",[game.id,roundNo])).rows;
  const prevHeld = new Map(prevHeldRows.map(x=>[Number(x.stock_id),Number(x.total_held)]));
  const secretRows = isFinalRound ? [] : (await client.query("SELECT stock_id FROM secrets WHERE game_id=$1 AND starts_round<=$2 AND ends_round>=$2",[game.id,nextRound])).rows;
  const secretStockIds = secretRows.map(x=>Number(x.stock_id));
  const byName = Object.fromEntries(ss.map(s=>[s.name,s]));
  const idByName = Object.fromEntries(ss.map(s=>[s.name,Number(s.id)]));
  const getVol = name => vol.get(idByName[name]) || {buys:0,sells:0};
  const getHeld = name => held.get(idByName[name]) || 0;
  const getPrevHeld = name => prevHeld.get(idByName[name]) ?? 0;
  const ruleConfig = game.rule_config || {};
  const engine = calculateRound({
    stocks: ss,
    roundNo,
    holdings: Object.fromEntries(ss.map(s=>[s.name,getHeld(s.name)])),
    previousHoldings: Object.fromEntries(ss.map(s=>[s.name,getPrevHeld(s.name)])),
    buyVolumes: Object.fromEntries(ss.flatMap(s=>[[s.name,Number(getVol(s.name).buys)],[`${s.name}_sell`,Number(getVol(s.name).sells)]])),
    secretStockIds,
    ruleConfig,
  });
  const calculated = new Map(engine.stocks.map(s=>[s.id,s]));
  // 종목 수가 늘어나도 종목별 DB 왕복이 늘지 않도록 가격 갱신과 이력 저장을
  // 각각 한 번의 일괄 쿼리로 처리한다.
  const updateParams=[game.id];
  const updateValues=ss.map((stock,index)=>{
    const result=calculated.get(Number(stock.id));
    const base=updateParams.length+1;
    updateParams.push(Number(stock.id),Number(stock.price),Number(result.price),Number(result.changeAmount));
    return `($${base}::int,$${base+1}::bigint,$${base+2}::bigint,$${base+3}::bigint)`;
  });
  await client.query(`UPDATE game_stocks AS gs
    SET previous_price=v.previous_price,price=v.price,change_amount=v.change_amount
    FROM (VALUES ${updateValues.join(",")}) AS v(stock_id,previous_price,price,change_amount)
    WHERE gs.game_id=$1 AND gs.stock_id=v.stock_id`,updateParams);

  const historyParams=[];
  const historyValues=ss.map(stock=>{
    const result=calculated.get(Number(stock.id));
    const volumeForStock=getVol(stock.name);
    const base=historyParams.length+1;
    historyParams.push(game.id,snapshotRound,Number(stock.id),Number(result.price),Number(result.changeAmount),Number(volumeForStock.buys),Number(volumeForStock.sells),Number(getHeld(stock.name)));
    return `(${Array.from({length:8},(_,i)=>`$${base+i}`).join(",")})`;
  });
  await client.query(`INSERT INTO stock_history(game_id,round_no,stock_id,price,change_amount,buy_volume,sell_volume,total_held)
    VALUES ${historyValues.join(",")}
    ON CONFLICT(game_id,round_no,stock_id) DO UPDATE SET
      price=EXCLUDED.price,change_amount=EXCLUDED.change_amount,buy_volume=EXCLUDED.buy_volume,
      sell_volume=EXCLUDED.sell_volume,total_held=EXCLUDED.total_held`,historyParams);
  // 학생마다 별도 평가액 조회/기록을 반복하지 않고 한 번의 집계 쿼리로
  // 전체 자산과 순위를 계산해 라운드 종료 시 데이터베이스 왕복을 줄인다.
  await client.query(`WITH totals AS (
    SELECT p.id,p.cash,
      COALESCE(SUM(po.quantity*gs.price),0)::bigint AS stock_value,
      (p.cash+COALESCE(SUM(po.quantity*gs.price),0))::bigint AS total_asset
    FROM players p
    LEFT JOIN portfolios po ON po.player_id=p.id
    LEFT JOIN game_stocks gs ON gs.game_id=p.game_id AND gs.stock_id=po.stock_id
    WHERE p.game_id=$1
    GROUP BY p.id
  ), ranked AS (
    SELECT id,cash,stock_value,total_asset,
      ROW_NUMBER() OVER(ORDER BY total_asset DESC,id)::int AS rank
    FROM totals
  )
  INSERT INTO asset_history(game_id,round_no,player_id,cash,stock_value,total_asset,rank)
  SELECT $1,$2,id,cash,stock_value,total_asset,rank FROM ranked
  ON CONFLICT(game_id,round_no,player_id) DO UPDATE SET
    cash=EXCLUDED.cash,stock_value=EXCLUDED.stock_value,
    total_asset=EXCLUDED.total_asset,rank=EXCLUDED.rank`,[game.id,snapshotRound]);
  await client.query("UPDATE rounds SET status='ended',ended_at=now() WHERE game_id=$1 AND round_no=$2",[game.id,roundNo]);
  if (isFinalRound) {
    await client.query("UPDATE games SET status='finished' WHERE id=$1",[game.id]);
  } else {
    await client.query("UPDATE games SET current_round=$1,round_started_at=now(),remaining_seconds=round_minutes*60,status='running' WHERE id=$2",[nextRound,game.id]);
    await client.query("INSERT INTO rounds(game_id,round_no,status,started_at) VALUES($1,$2,'running',now()) ON CONFLICT DO NOTHING",[game.id,nextRound]);
  }
}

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
export const bodyOf = e => { try { return JSON.parse(e.body || "{}"); } catch { return {}; } };
export const tokenOf = e => (e.headers?.authorization || e.headers?.Authorization || "").replace(/^Bearer\s+/i,"");
export const makeToken = () => crypto.randomBytes(32).toString("hex");
export const roomCode = () => crypto.randomBytes(3).toString("hex").toUpperCase();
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
    "후자전자":[[10,"후자전자의"],[15,"보유 총량이"],[20,"10주"],[5,"이상"],[20,"30주"],[5,"이하이면 +1500원"],[5,"그렇지 않으면"],[15,"-1000원"]]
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
  const prevHeldRows = (await client.query("SELECT stock_id,total_held FROM stock_history WHERE game_id=$1 AND round_no=$2",[game.id,roundNo-1])).rows;
  const prevHeld = new Map(prevHeldRows.map(x=>[Number(x.stock_id),Number(x.total_held)]));
  const secretRows = (await client.query("SELECT stock_id FROM secrets WHERE game_id=$1 AND starts_round<=$2 AND ends_round>=$2",[game.id,nextRound])).rows;
  const secretStockIds = new Set(secretRows.map(x=>Number(x.stock_id)));
  const byName = Object.fromEntries(ss.map(s=>[s.name,s]));
  const idByName = Object.fromEntries(ss.map(s=>[s.name,Number(s.id)]));
  const getVol = name => vol.get(idByName[name]) || {buys:0,sells:0};
  const getHeld = name => held.get(idByName[name]) || 0;
  const getPrevHeld = name => prevHeld.get(idByName[name]) ?? 0;
  const delta = {};
  delta["방어제철"] = (getHeld("방어제철")-getPrevHeld("방어제철")) * -200;
  const defenseNew = Math.max(100, Number(byName["방어제철"].price)+delta["방어제철"]);
  delta["무조건설"] = defenseNew > Number(byName["방어제철"].price) ? Math.round(Number(byName["무조건설"].price)*0.10) : -Math.round(Number(byName["무조건설"].price)*0.10);
  const alt = byName["알트엔터"].alt_deltas || [];
  delta["알트엔터"] = Number(alt[roundNo-1] ?? -300);
  delta["열림보안"] = secretStockIds.has(idByName["후자전자"]) ? Math.round(Number(byName["열림보안"].price)*0.13) : -1000;
  delta["코요테크"] = Number(getVol("코요테크").buys) > Number(getVol("후자전자").buys) ? 1400 : -700;
  delta["후자전자"] = getHeld("후자전자")>=10 && getHeld("후자전자")<=30 ? 1500 : -1000;
  const projected = {};
  for (const s of ss) if (s.name!=="맛소금융") projected[s.name]=Math.max(100,Number(s.price)+Number(delta[s.name]||0));
  const rising = Object.entries(projected).filter(([n,p])=>p>Number(byName[n].price)).length;
  const falling = Object.entries(projected).filter(([n,p])=>p<Number(byName[n].price)).length;
  const tastePrice = Number(byName["맛소금융"].price);
  delta["맛소금융"] = rising>=4 ? Math.round(tastePrice*0.20) : falling>=4 ? -Math.round(tastePrice*0.10) : 0;
  for (const s of ss) {
    const change = Number(delta[s.name]||0);
    const price = Math.max(100,Number(s.price)+change);
    await client.query("UPDATE game_stocks SET previous_price=$1,price=$2,change_amount=$3 WHERE game_id=$4 AND stock_id=$5",[s.price,price,price-Number(s.price),game.id,s.id]);
    const v = getVol(s.name);
    await client.query(`INSERT INTO stock_history(game_id,round_no,stock_id,price,change_amount,buy_volume,sell_volume,total_held)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(game_id,round_no,stock_id) DO UPDATE SET price=EXCLUDED.price,change_amount=EXCLUDED.change_amount,buy_volume=EXCLUDED.buy_volume,sell_volume=EXCLUDED.sell_volume,total_held=EXCLUDED.total_held`,
      [game.id,snapshotRound,s.id,price,price-Number(s.price),v.buys,v.sells,getHeld(s.name)]);
  }
  const players=(await client.query("SELECT * FROM players WHERE game_id=$1",[game.id])).rows;
  const values=[];
  for (const p of players) {
    const pv=(await client.query(`SELECT COALESCE(SUM(po.quantity*gs.price),0)::bigint stock_value
      FROM portfolios po JOIN game_stocks gs ON gs.stock_id=po.stock_id AND gs.game_id=$2 WHERE po.player_id=$1`,[p.id,game.id])).rows[0].stock_value;
    values.push({id:p.id,cash:Number(p.cash),stock_value:Number(pv),total:Number(p.cash)+Number(pv)});
  }
  values.sort((a,b)=>b.total-a.total);
  for (let i=0;i<values.length;i++) await client.query(`INSERT INTO asset_history(game_id,round_no,player_id,cash,stock_value,total_asset,rank)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(game_id,round_no,player_id) DO UPDATE SET cash=EXCLUDED.cash,stock_value=EXCLUDED.stock_value,total_asset=EXCLUDED.total_asset,rank=EXCLUDED.rank`,[game.id,snapshotRound,values[i].id,values[i].cash,values[i].stock_value,values[i].total,i+1]);
  await client.query("UPDATE rounds SET status='ended',ended_at=now() WHERE game_id=$1 AND round_no=$2",[game.id,roundNo]);
  if (isFinalRound) {
    await client.query("UPDATE games SET status='finished' WHERE id=$1",[game.id]);
  } else {
    await client.query("UPDATE games SET current_round=$1,round_started_at=now(),remaining_seconds=round_minutes*60,status='running' WHERE id=$2",[nextRound,game.id]);
    await client.query("INSERT INTO rounds(game_id,round_no,status,started_at) VALUES($1,$2,'running',now()) ON CONFLICT DO NOTHING",[game.id,nextRound]);
  }
}

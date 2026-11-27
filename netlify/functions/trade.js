import { db, json, bodyOf, tokenOf, auth } from "./_shared.js";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { error: "POST 요청만 허용됩니다." });
  const { stock_id, side, quantity } = bodyOf(event);
  const stockId = Number(stock_id);
  const q = Number(quantity);
  if (!Number.isInteger(stockId) || stockId < 1 || !Number.isInteger(q) || q < 1 || q > 100000 || !["buy", "sell"].includes(side)) {
    return json(400, { error: "종목과 거래 수량을 확인해 주세요." });
  }

  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const user = await auth(client, tokenOf(event));
    if (!user || user.type !== "player") {
      await client.query("ROLLBACK");
      return json(403, { error: "학생 로그인 정보가 없습니다." });
    }

    const game = (await client.query("SELECT * FROM games WHERE id=$1 FOR UPDATE", [user.player.game_id])).rows[0];
    if (!game || game.status !== "running") {
      await client.query("ROLLBACK");
      return json(409, { error: "현재 거래할 수 있는 상태가 아닙니다." });
    }

    const stock = (await client.query("SELECT * FROM game_stocks WHERE game_id=$1 AND stock_id=$2 FOR UPDATE", [game.id, stockId])).rows[0];
    if (!stock) {
      await client.query("ROLLBACK");
      return json(404, { error: "종목을 찾을 수 없습니다." });
    }
    const price = Number(stock.price);
    const amount = price * q;
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      await client.query("ROLLBACK");
      return json(400, { error: "거래 금액이 올바르지 않습니다." });
    }

    if (side === "buy") {
      const cashUpdate = await client.query("UPDATE players SET cash=cash-$1 WHERE id=$2 AND game_id=$3 AND cash >= $1", [amount, user.player.id, game.id]);
      if (!cashUpdate.rowCount) {
        await client.query("ROLLBACK");
        return json(409, { error: "보유 현금이 부족합니다." });
      }
      // 초기 보유 행이 누락된 경우에도 현금만 차감되는 일을 막는다.
      await client.query(`INSERT INTO portfolios(player_id,stock_id,quantity) VALUES($1,$2,$3)
        ON CONFLICT(player_id,stock_id) DO UPDATE SET quantity=portfolios.quantity+EXCLUDED.quantity`, [user.player.id, stockId, q]);
    } else {
      const shareUpdate = await client.query("UPDATE portfolios SET quantity=quantity-$1 WHERE player_id=$2 AND stock_id=$3 AND quantity >= $1", [q, user.player.id, stockId]);
      if (!shareUpdate.rowCount) {
        await client.query("ROLLBACK");
        return json(409, { error: "보유 주식 수량이 부족합니다." });
      }
      await client.query("UPDATE players SET cash=cash+$1 WHERE id=$2 AND game_id=$3", [amount, user.player.id, game.id]);
    }

    await client.query(`INSERT INTO trades(game_id,player_id,stock_id,round_no,side,quantity,unit_price)
      VALUES($1,$2,$3,$4,$5,$6,$7)`, [game.id, user.player.id, stockId, game.current_round, side, q, price]);
    const updated = (await client.query("SELECT cash FROM players WHERE id=$1", [user.player.id])).rows[0];
    const holding = (await client.query("SELECT quantity FROM portfolios WHERE player_id=$1 AND stock_id=$2", [user.player.id, stockId])).rows[0];
    await client.query("COMMIT");
    return json(200, { ok: true, side, quantity: q, unit_price: price, amount, cash: Number(updated.cash), holding: Number(holding?.quantity || 0), message: `${side === "buy" ? "매수" : "매도"}가 완료되었습니다. (${q}주)` });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return json(500, { error: error.message });
  } finally {
    client.release();
  }
}

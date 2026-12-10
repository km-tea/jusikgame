import { ALT_DELTAS, validateAltDeltas } from "../../shared/alt-graph.js";
import { normalizeRuleConfig } from "../../shared/rule-variants.js";
export { ALT_DELTAS } from "../../shared/alt-graph.js";

export const LEGACY_STOCK_NAMES = ["맛소금융", "무조건설", "방어제철", "알트엔터", "열림보안", "코요테크", "후자전자"];
export const NEW_STOCK_NAMES = ["새싹에너지", "한결유통", "별빛미디어"];
export const STOCK_NAMES = [...LEGACY_STOCK_NAMES, ...NEW_STOCK_NAMES];
if (!validateAltDeltas()) throw new Error("알트엔터 변동 배열은 24라운드 중 상승 3회, 전체 하향이어야 합니다.");


export function secretWindow(currentRound, totalRounds) {
  const current = Number(currentRound);
  const total = Number(totalRounds);
  if (![15, 24].includes(total) || !Number.isInteger(current) || current < 1 || current >= total) return null;
  const starts = current + 1;
  return { starts, ends: Math.min(total, starts + (total === 24 ? 1 : 0)) };
}

const asInt = value => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const clampPrice = value => Math.max(100, Math.round(value));

/**
 * 순수 주가 계산 함수. DB를 읽거나 쓰지 않으므로 실제 라운드 처리와 테스트가
 * 반드시 동일한 계산식을 사용한다.
 * holdings / previousHoldings / buyVolumes는 종목명을 키로 하는 객체다.
 */
export function calculateRound({
  stocks,
  roundNo,
  holdings = {},
  previousHoldings = {},
  buyVolumes = {},
  secretStockIds = [],
  ruleConfig = null,
}) {
  // 기존에 생성된 7종목 게임은 그대로 진행할 수 있도록 하위 호환을 유지하고,
  // 신규 게임은 10종목을 사용한다.
  const hasNewStocks = Array.isArray(stocks) && stocks.length === STOCK_NAMES.length;
  if (!Array.isArray(stocks) || (stocks.length !== LEGACY_STOCK_NAMES.length && !hasNewStocks)) {
    throw new Error("주가 계산에는 기존 7개 또는 확장된 10개 종목이 필요합니다.");
  }
  const activeStockNames = hasNewStocks ? STOCK_NAMES : LEGACY_STOCK_NAMES;
  const byName = Object.fromEntries(stocks.map(s => [s.name, s]));
  for (const name of activeStockNames) {
    if (!byName[name]) throw new Error(`종목 데이터가 없습니다: ${name}`);
    if (!Number.isFinite(Number(byName[name].price)) || Number(byName[name].price) < 100) {
      throw new Error(`${name}의 주가 데이터가 올바르지 않습니다.`);
    }
  }

  const rules = normalizeRuleConfig(ruleConfig).rules;
  const idByName = Object.fromEntries(stocks.map(s => [s.name, Number(s.id)]));
  const secretIds = new Set(secretStockIds.map(Number));
  const rawChanges = {};
  const reasons = {};
  const prices = {};
  const oldPrice = name => Number(byName[name].price);
  const held = name => asInt(holdings[name]);
  const prevHeld = name => asInt(previousHoldings[name]);
  const buys = name => asInt(buyVolumes[name]);
  const apply = (name, raw, reason) => {
    rawChanges[name] = Math.round(raw);
    prices[name] = clampPrice(oldPrice(name) + rawChanges[name]);
    reasons[name] = reason;
  };

  // 1) 방어제철: 직전 라운드 종료 시점과 이번 라운드 종료 시점의 보유 총량 차이
  const defenseDelta = rules.defense.basis === "buy_volume"
    ? (buys("방어제철") - asInt(buyVolumes["방어제철_sell"])) * -rules.defense.perShare
    : (held("방어제철") - prevHeld("방어제철")) * -rules.defense.perShare;
  apply("방어제철", defenseDelta, rules.defense.basis === "buy_volume"
    ? `순매수 ${buys("방어제철") - asInt(buyVolumes["방어제철_sell"])}주 × ${rules.defense.perShare}원`
    : `보유 총량 ${held("방어제철") - prevHeld("방어제철")}주 변화 × ${rules.defense.perShare}원`);

  // 2) 무조건설: 방어제철의 실제 적용 후 가격이 상승했는지 판정
  const defenseRose = prices["방어제철"] > oldPrice("방어제철");
  const unconditionalDelta = Math.round(oldPrice("무조건설") * (defenseRose ? rules.unconditional.rate : -rules.unconditional.rate));
  apply("무조건설", unconditionalDelta, defenseRose ? `방어제철 상승: +${rules.unconditional.rate*100}%` : `방어제철 상승 아님: -${rules.unconditional.rate*100}%`);

  // 3) 알트엔터: 게임 생성 시 저장한 라운드별 고정 변동값
  const altDeltas = Array.isArray(byName["알트엔터"].alt_deltas) ? byName["알트엔터"].alt_deltas : [];
  const altDelta = asInt(altDeltas[Number(roundNo) - 1] ?? -300);
  apply("알트엔터", altDelta, `고정 그래프 변동: ${altDelta >= 0 ? "+" : ""}${altDelta}원`);

  // 4) 열림보안: 이번 라운드 종료 후 시작될 다음 라운드에 후자전자 시크릿이 활성화되는지
  const hasSecretOnLaterStock = secretIds.has(idByName["후자전자"]);
  const securityDelta = hasSecretOnLaterStock ? Math.round(oldPrice("열림보안") * rules.security.activeRate) : rules.security.inactiveDelta;
  apply("열림보안", securityDelta, hasSecretOnLaterStock ? `후자전자 시크릿 활성: +${rules.security.activeRate*100}%` : `후자전자 시크릿 비활성: ${rules.security.inactiveDelta}원`);

  // 5) 코요테크: 해당 라운드의 누적 매수량 비교
  const techDelta = buys("코요테크") >= buys("후자전자") + rules.tech.margin ? rules.tech.bonus : rules.tech.penalty;
  apply("코요테크", techDelta, `매수량 비교 ${buys("코요테크")}주 / ${buys("후자전자")}주 (기준 차이 ${rules.tech.margin}주)`);

  // 6) 후자전자: 이번 라운드 종료 시점의 전체 보유량(양 끝값 포함)
  const heldLater = held("후자전자");
  const laterDelta = heldLater >= rules.later.min && heldLater <= rules.later.max ? rules.later.bonus : rules.later.penalty;
  apply("후자전자", laterDelta, `보유 총량 ${heldLater}주 (기준 ${rules.later.min}~${rules.later.max}주)`);

  // 신규 3종목은 맛소금융의 시장 방향을 판정하기 전에 계산한다.
  // 신규 종목은 기존 종목을 참조하지만, 맛소금융은 신규 종목을 포함한
  // 전체 시장 방향을 참조하므로 이 순서로 계산하면 순환 의존성이 없다.
  if (hasNewStocks) {
    const defenseRoseForSeed = prices["방어제철"] > oldPrice("방어제철");
    const seedRose = rules.seed.source === "alt" ? prices["알트엔터"] > oldPrice("알트엔터") : defenseRoseForSeed;
    const seedEnergyDelta = seedRose ? rules.seed.bonus : rules.seed.penalty;
    apply("새싹에너지", seedEnergyDelta,
      `${rules.seed.source === "alt" ? "알트엔터" : "방어제철"} ${seedRose ? "상승" : "상승 아님"}: ${seedRose ? "+" : ""}${seedRose ? rules.seed.bonus : rules.seed.penalty}원`);

    const distributionDelta = buys("코요테크") >= buys("열림보안") + rules.distribution.margin ? rules.distribution.bonus : rules.distribution.penalty;
    apply("한결유통", distributionDelta,
      `매수량 비교: 코요테크 ${buys("코요테크")}주 / 열림보안 ${buys("열림보안")}주 (기준 차이 ${rules.distribution.margin}주)`);

    const altRoseForMedia = prices["알트엔터"] > oldPrice("알트엔터");
    const mediaRate = altRoseForMedia ? rules.media.riseRate : rules.media.fallRate;
    const mediaDelta = Math.round(oldPrice("별빛미디어") * mediaRate);
    apply("별빛미디어", mediaDelta,
      altRoseForMedia ? `알트엔터 상승: +${rules.media.riseRate*100}%` : `알트엔터 상승 아님: ${rules.media.fallRate*100}%`);
  }

  // 맛소금융: 현재 게임에 실제 상장된 종목 전체에서 맛소금융 자신을
  // 제외한 종목의 방향을 집계한다. 10종목 게임은 9개, 기존 7종목 게임은 6개다.
  const marketStocks = activeStockNames.filter(name => name !== "맛소금융");
  const rising = marketStocks.filter(name => prices[name] > oldPrice(name)).length;
  const falling = marketStocks.filter(name => prices[name] < oldPrice(name)).length;
  let tasteDelta = 0;
  let tasteReason = `상승 ${rising}개·하락 ${falling}개: 변동 없음`;
  if (rising >= rules.taste.threshold && rising > falling) {
    tasteDelta = Math.round(oldPrice("맛소금융") * rules.taste.riseRate);
    tasteReason = `상승 ${rising}개: +${rules.taste.riseRate*100}%`;
  } else if (falling >= rules.taste.threshold && falling > rising) {
    tasteDelta = -Math.round(oldPrice("맛소금융") * rules.taste.fallRate);
    tasteReason = `하락 ${falling}개: -${rules.taste.fallRate*100}%`;
  }
  apply("맛소금융", tasteDelta, tasteReason);

  return {
    stocks: stocks.map(s => ({
      id: Number(s.id),
      name: s.name,
      previousPrice: oldPrice(s.name),
      price: prices[s.name],
      changeAmount: prices[s.name] - oldPrice(s.name),
      rawChange: rawChanges[s.name],
      reason: reasons[s.name],
    })),
    diagnostics: { rising, falling, marketCount: marketStocks.length, tasteDelta, defenseRose, secretOnLaterStock: hasSecretOnLaterStock, hasNewStocks },
  };
}

const fixture = ({ prices = {}, altDeltas, holdings = {}, previousHoldings = {}, buyVolumes = {}, secretStockIds = [], roundNo = 1 } = {}) => ({
  stocks: STOCK_NAMES.map((name, i) => ({
    id: i + 1,
    name,
    price: prices[name] ?? 10000,
    alt_deltas: name === "알트엔터" ? (altDeltas ?? ALT_DELTAS) : [],
  })),
  roundNo, holdings, previousHoldings, buyVolumes, secretStockIds,
});

/** 교사용 버튼 및 node --test가 함께 사용하는 결정론적 회귀 테스트 */
export function runEngineTests() {
  const results = [];
  const check = (name, fn) => {
    try {
      const detail = fn();
      results.push({ name, passed: true, detail: detail || "기대 결과와 일치" });
    } catch (error) {
      results.push({ name, passed: false, detail: error.message });
    }
  };
  const equal = (actual, expected, label) => {
    if (actual !== expected) throw new Error(`${label}: 기대 ${expected}, 실제 ${actual}`);
  };
  const price = (result, name) => result.stocks.find(s => s.name === name).price;

  check("맛소금융은 10종목 중 나머지 9종목을 집계", () => {
    const r = calculateRound(fixture({ roundNo: 3, previousHoldings: { "방어제철": 1 }, holdings: { "방어제철": 0 }, buyVolumes: { "코요테크": 1, "후자전자": 0 } }));
    equal(r.diagnostics.marketCount, 9, "집계 대상 종목 수");
    equal(r.diagnostics.rising, 7, "상승 종목 수");
    equal(r.diagnostics.tasteDelta, 2000, "맛소금융 변동액");
    return "신규 3종목을 포함한 나머지 9종목 방향 집계";
  });
  check("맛소금융 10종목 시장 하락 집계", () => {
    const r = calculateRound(fixture({ roundNo: 1, holdings: { "방어제철": 1 }, previousHoldings: { "방어제철": 0 } }));
    equal(r.diagnostics.marketCount, 9, "집계 대상 종목 수");
    equal(r.diagnostics.falling, 9, "하락 종목 수"); equal(r.diagnostics.tasteDelta, -1000, "맛소금융 변동액");
    return "10종목 중 8개 하락 → 맛소금융 -10%";
  });
  check("맛소금융은 기존 7종목 게임에서 6종목만 집계", () => {
    const oldStocks = fixture().stocks.slice(0, LEGACY_STOCK_NAMES.length);
    const r = calculateRound({ stocks: oldStocks, roundNo: 2, holdings: { "방어제철": 1, "후자전자": 10 }, buyVolumes: { "코요테크": 1 } });
    equal(r.diagnostics.marketCount, 6, "집계 대상 종목 수");
    equal(r.diagnostics.falling, 4, "하락 종목 수"); equal(r.diagnostics.tasteDelta, -1000, "맛소금융 변동액");
    return "기존 7종목 게임은 기존 6종목 집계 유지";
  });
  check("맛소금융 중립 기준 및 기존 게임 호환", () => {
    const oldStocks = fixture().stocks.slice(0, LEGACY_STOCK_NAMES.length);
    const r = calculateRound({ stocks: oldStocks, roundNo: 3, secretStockIds: [7], buyVolumes: { "코요테크": 1 } });
    equal(r.diagnostics.marketCount, 6, "기존 게임 집계 대상");
    equal(r.diagnostics.rising, 3, "상승 종목 수"); equal(r.diagnostics.falling, 2, "하락 종목 수"); equal(r.diagnostics.tasteDelta, 0, "맛소금융 변동액");
    return "기존 7종목 게임은 상승 3개·하락 2개로 변동 없음";
  });
  check("방어제철 보유량 증가·감소", () => {
    const down = calculateRound(fixture({ holdings: { "방어제철": 8 }, previousHoldings: { "방어제철": 5 } }));
    const up = calculateRound(fixture({ holdings: { "방어제철": 2 }, previousHoldings: { "방어제철": 5 } }));
    equal(price(down, "방어제철"), 9400, "3주 증가 가격"); equal(price(up, "방어제철"), 10600, "3주 감소 가격");
    return "3주 증가 → -600원, 3주 감소 → +600원";
  });
  check("무조건설은 방어제철 실제 상승 여부를 반영", () => {
    const rise = calculateRound(fixture({ previousHoldings: { "방어제철": 1 } }));
    const fall = calculateRound(fixture({ holdings: { "방어제철": 1 } }));
    equal(price(rise, "무조건설"), 11000, "방어제철 상승 시"); equal(price(fall, "무조건설"), 9000, "방어제철 하락 시");
    return "방어제철 상승 +10%, 그 외 -10%";
  });
  check("알트엔터 15·24라운드 배열", () => {
    const deltas = ALT_DELTAS;
    const r15 = calculateRound(fixture({ roundNo: 15, altDeltas: deltas }));
    const r24 = calculateRound(fixture({ roundNo: 24, altDeltas: deltas }));
    equal(r15.stocks.find(s=>s.name==="알트엔터").rawChange, -500, "15라운드 변동");
    equal(r24.stocks.find(s=>s.name==="알트엔터").rawChange, -500, "24라운드 변동");
    equal(deltas.slice(0,15).filter(n=>n>0).length, 3, "15라운드 상승 횟수");
    equal(deltas.filter(n=>n>0).length, 3, "24라운드 상승 횟수");
    if (!(deltas.reduce((sum, n) => sum + n, 0) < 0)) throw new Error("전체 누적 변동은 하락이어야 합니다.");
    return "15·24라운드 모두 상승 정확히 3회, 누적 흐름 하향";
  });
  check("열림보안 시크릿 적용 여부", () => {
    const active = calculateRound(fixture({ secretStockIds: [7] }));
    const inactive = calculateRound(fixture());
    equal(price(active, "열림보안"), 11300, "시크릿 활성"); equal(price(inactive, "열림보안"), 9000, "시크릿 비활성");
    return "후자전자 시크릿 활성 +13%, 비활성 -1,000원";
  });
  check("코요테크 매수량 비교(많음·같음)", () => {
    const more = calculateRound(fixture({ buyVolumes: { "코요테크": 2, "후자전자": 1 } }));
    const same = calculateRound(fixture({ buyVolumes: { "코요테크": 2, "후자전자": 2 } }));
    equal(price(more, "코요테크"), 11400, "매수량이 많을 때"); equal(price(same, "코요테크"), 9300, "매수량이 같을 때");
    return "많으면 +1,400원, 같거나 적으면 -700원";
  });
  check("후자전자 보유량 경계값", () => {
    for (const [qty, expected] of [[9,9000],[10,11500],[30,11500],[31,9000]]) {
      const r = calculateRound(fixture({ holdings: { "후자전자": qty } }));
      equal(price(r, "후자전자"), expected, `${qty}주`);
    }
    return "9·31주는 -1,000원, 10·30주는 +1,500원";
  });
  check("최저 주가 100원 제한", () => {
    const r = calculateRound(fixture({ prices: { "열림보안": 200 } }));
    equal(price(r, "열림보안"), 100, "최저 주가");
    equal(r.stocks.find(s=>s.name==="열림보안").changeAmount, -100, "실제 반영 변동액");
    return "200원에서 -1,000원 계산 시 100원으로 제한";
  });
  check("신규 종목 3개는 10,000원에서 규칙에 따라 첫 변동 적용", () => {
    const r = calculateRound(fixture());
    equal(price(r, "새싹에너지"), 9500, "새싹에너지 첫 변동");
    equal(price(r, "한결유통"), 9400, "한결유통 첫 변동");
    equal(price(r, "별빛미디어"), 9700, "별빛미디어 첫 변동");
    equal(r.stocks.length, 10, "종목 수");
    return "세 종목 모두 초기 주가 10,000원, 첫 라운드 계산도 정상";
  });
  check("새싹에너지: 방어제철 상승 여부", () => {
    const rise = calculateRound(fixture({ previousHoldings: { "방어제철": 1 } }));
    const fall = calculateRound(fixture({ holdings: { "방어제철": 1 } }));
    const flat = calculateRound(fixture());
    equal(price(rise, "새싹에너지"), 10800, "방어제철 상승 시");
    equal(price(fall, "새싹에너지"), 9500, "방어제철 하락 시");
    equal(price(flat, "새싹에너지"), 9500, "방어제철 보합 시");
    return "방어제철 상승 +800원, 그 외 -500원";
  });
  check("한결유통: 코요테크와 열림보안 매수량 비교", () => {
    const more = calculateRound(fixture({ buyVolumes: { "코요테크": 3, "열림보안": 2 } }));
    const same = calculateRound(fixture({ buyVolumes: { "코요테크": 2, "열림보안": 2 } }));
    equal(price(more, "한결유통"), 11100, "코요테크 매수량이 많을 때");
    equal(price(same, "한결유통"), 9400, "매수량이 같을 때");
    return "코요테크 매수량이 많으면 +1,100원, 그 외 -600원";
  });
  check("별빛미디어: 알트엔터 상승 여부에 따른 비율 변동", () => {
    const rise = calculateRound(fixture({ roundNo: 3, altDeltas: ALT_DELTAS.map((v,i)=>i===2?500:v) }));
    const noRise = calculateRound(fixture({ roundNo: 1 }));
    equal(price(rise, "별빛미디어"), 10500, "알트엔터 상승 시");
    equal(price(noRise, "별빛미디어"), 9700, "알트엔터 상승 아님");
    return "알트엔터 상승 +5%, 그 외 -3%";
  });
  check("기존 7종목 게임의 계산 하위 호환", () => {
    const oldStocks = fixture().stocks.slice(0, LEGACY_STOCK_NAMES.length);
    const r = calculateRound({ stocks: oldStocks, roundNo: 1 });
    equal(r.stocks.length, 7, "기존 종목 수");
    equal(price(r, "맛소금융"), 9000, "기존 맛소금융 규칙");
    return "업데이트 전에 생성된 7종목 게임도 기존 규칙 그대로 계산";
  });

  check("동일한 입력은 항상 동일한 결과", () => {
    const input = fixture({ roundNo: 8, holdings: { "후자전자": 10 }, buyVolumes: { "코요테크": 4 } });
    const a = JSON.stringify(calculateRound(input)); const b = JSON.stringify(calculateRound(input));
    equal(a, b, "결정론적 계산"); return "반복 계산 결과 동일";
  });
  check("시크릿 적용 기간 및 마지막 라운드 제한", () => {
    const a = secretWindow(4, 24); const b = secretWindow(4, 15); const c = secretWindow(23, 24);
    equal(a.starts, 5, "24라운드 시작"); equal(a.ends, 6, "24라운드 종료");
    equal(b.starts, 5, "15라운드 시작"); equal(b.ends, 5, "15라운드 종료");
    equal(c.starts, 24, "마지막 라운드 시작"); equal(c.ends, 24, "마지막 라운드 종료");
    equal(secretWindow(15, 15), null, "15라운드 마지막 시크릿");
    return "24라운드는 다음 2라운드, 15라운드는 다음 1라운드만 적용";
  });

  return { total: results.length, passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length, results };
}

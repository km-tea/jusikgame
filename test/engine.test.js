import test from "node:test";
import assert from "node:assert/strict";
import { runEngineTests } from "../netlify/functions/engine.js";
import { rulesFor, disclosureRound } from "../shared/rule-disclosure.js";

test("주가 변동 엔진 회귀 테스트 전체 통과", () => {
  const result = runEngineTests();
  assert.equal(result.failed, 0, result.results.filter(r => !r.passed).map(r => `${r.name}: ${r.detail}`).join("\n"));
  assert.equal(result.passed, result.total);
});

test("신규 종목 규칙은 24라운드에서 5·10·15R에 단계별 공개", () => {
  const get = round => Object.fromEntries(rulesFor(round, 24).map(r => [r.stock_name, r.display]));
  const r4 = get(4), r5 = get(5), r10 = get(10), r15 = get(15);
  assert.match(r4["새싹에너지"], /주가가/);
  assert.doesNotMatch(r4["새싹에너지"], /상승하면/);
  assert.match(r5["새싹에너지"], /상승하면/);
  assert.doesNotMatch(r5["새싹에너지"], /\+800원/);
  assert.match(r10["새싹에너지"], /\+800원/);
  assert.match(r10["한결유통"], /열림보안의 매수량보다/);
  assert.match(r15["별빛미디어"], /알트엔터의/);
  assert.match(r15["별빛미디어"], /-3%/);
});

test("신규 종목 규칙은 15라운드에서 3·6·9R에 단계별 공개", () => {
  const get = round => Object.fromEntries(rulesFor(round, 15).map(r => [r.stock_name, r.display]));
  const r2 = get(2), r3 = get(3), r6 = get(6), r9 = get(9);
  assert.doesNotMatch(r2["새싹에너지"], /상승하면/);
  assert.match(r3["새싹에너지"], /상승하면/);
  assert.doesNotMatch(r3["새싹에너지"], /\+800원/);
  assert.match(r6["새싹에너지"], /\+800원/);
  assert.match(r6["한결유통"], /열림보안의 매수량보다/);
  assert.match(r9["별빛미디어"], /알트엔터의/);
  assert.match(r9["별빛미디어"], /-3%/);
});

test("규칙 변형 강도별 설정이 생성되고 기본 규칙은 유지", async () => {
  const { generateRuleConfig, describeRuleConfig } = await import("../shared/rule-variants.js");
  for (const strength of ["weak", "normal", "strong"]) {
    const config = generateRuleConfig(strength);
    assert.equal(config.strength, strength);
    assert.equal(describeRuleConfig(config).length, 10);
    assert.ok(config.rules.defense.perShare >= 150);
    assert.ok(["holdings", "buy_volume"].includes(config.rules.defense.basis));
    const base = { defense:{basis:"holdings",perShare:200}, unconditional:{rate:0.10}, taste:{threshold:4,riseRate:0.20,fallRate:0.10}, security:{activeRate:0.13,inactiveDelta:-1000}, tech:{margin:1,bonus:1400,penalty:-700}, later:{min:10,max:30,bonus:1500,penalty:-1000}, seed:{source:"defense",bonus:800,penalty:-500}, distribution:{margin:1,bonus:1100,penalty:-600}, media:{riseRate:0.05,fallRate:-0.03} };
    const changed = Object.keys(base).filter(key => JSON.stringify(config.rules[key]) !== JSON.stringify(base[key]));
    if (strength === "weak") assert.equal(changed.length, 4);
    if (strength === "normal") assert.equal(changed.length, 6);
    if (strength === "strong") assert.ok(changed.length >= 8);
    if (strength === "weak") {
      assert.equal(config.rules.defense.basis, "holdings");
      assert.equal(config.rules.seed.source, "defense");
      assert.equal(config.rules.later.min, 10);
      assert.equal(config.rules.taste.threshold, 4);
    }
  }
});

test("변형 규칙이 실제 주가 계산에 적용", async () => {
  const { calculateRound } = await import("../netlify/functions/engine.js");
  const stocks = ["맛소금융","무조건설","방어제철","알트엔터","열림보안","코요테크","후자전자","새싹에너지","한결유통","별빛미디어"].map((name,i)=>({id:i+1,name,price:10000,alt_deltas:[]}));
  const ruleConfig = {version:1,strength:"strong",rules:{defense:{basis:"holdings",perShare:250},unconditional:{rate:0.12},taste:{threshold:4,riseRate:0.2,fallRate:0.1},security:{activeRate:0.13,inactiveDelta:-1000},tech:{margin:1,bonus:1400,penalty:-700},later:{min:10,max:30,bonus:1500,penalty:-1000},seed:{source:"defense",bonus:800,penalty:-500},distribution:{margin:1,bonus:1100,penalty:-600},media:{riseRate:0.05,fallRate:-0.03}}};
  const result=calculateRound({stocks,roundNo:1,holdings:{"방어제철":1},previousHoldings:{},ruleConfig});
  assert.equal(result.stocks.find(s=>s.name==="방어제철").changeAmount,-250);
});


test("모든 변형 규칙은 24라운드의 5·10·15·20R 공개 단계에 맞춰 표시", async () => {
  const { generateRuleConfig } = await import("../shared/rule-variants.js");
  const config = generateRuleConfig("strong");
  assert.deepEqual([5,10,15,20].map(n=>disclosureRound(n,24)), [5,10,15,20]);
  assert.deepEqual([5,10,15,20].map(n=>disclosureRound(n,15)), [3,6,9,12]);
  assert.equal(rulesFor(1,24,config,10).length,10);
  assert.equal(rulesFor(1,15,config,10).length,10);
  const before5 = Object.fromEntries(rulesFor(4,24,config,10).map(r=>[r.stock_name,r.display]));
  const at5 = Object.fromEntries(rulesFor(5,24,config,10).map(r=>[r.stock_name,r.display]));
  const before10 = Object.fromEntries(rulesFor(9,24,config,10).map(r=>[r.stock_name,r.display]));
  const at10 = Object.fromEntries(rulesFor(10,24,config,10).map(r=>[r.stock_name,r.display]));
  const before15 = Object.fromEntries(rulesFor(14,24,config,10).map(r=>[r.stock_name,r.display]));
  const at15 = Object.fromEntries(rulesFor(15,24,config,10).map(r=>[r.stock_name,r.display]));
  const before20 = Object.fromEntries(rulesFor(19,24,config,10).map(r=>[r.stock_name,r.display]));
  const at20 = Object.fromEntries(rulesFor(20,24,config,10).map(r=>[r.stock_name,r.display]));
  assert.doesNotMatch(before5["새싹에너지"], /상승하면/);
  assert.match(at5["새싹에너지"], /상승하면/);
  assert.doesNotMatch(before10["방어제철"], /1주당/);
  assert.match(at10["방어제철"], /1주당/);
  assert.match(before15["별빛미디어"], /알트엔터의/);
  assert.doesNotMatch(before5["별빛미디어"], /상승하면/);
  assert.match(at5["별빛미디어"], /상승하면/);
  assert.match(before20["맛소금융"], /나머지 9개 종목/);
  assert.doesNotMatch(before20["맛소금융"], /[345]개 이상의/);
  assert.match(at20["맛소금융"], /[345]개 이상의/);
});

test("15라운드 게임의 변형 규칙도 3·6·9·12R 공개 단계에 맞춰 표시", async () => {
  const { generateRuleConfig } = await import("../shared/rule-variants.js");
  const config = generateRuleConfig("strong");
  const before3 = Object.fromEntries(rulesFor(2,15,config,10).map(r=>[r.stock_name,r.display]));
  const at3 = Object.fromEntries(rulesFor(3,15,config,10).map(r=>[r.stock_name,r.display]));
  const before6 = Object.fromEntries(rulesFor(5,15,config,10).map(r=>[r.stock_name,r.display]));
  const at6 = Object.fromEntries(rulesFor(6,15,config,10).map(r=>[r.stock_name,r.display]));
  const before9 = Object.fromEntries(rulesFor(8,15,config,10).map(r=>[r.stock_name,r.display]));
  const at9 = Object.fromEntries(rulesFor(9,15,config,10).map(r=>[r.stock_name,r.display]));
  const before12 = Object.fromEntries(rulesFor(11,15,config,10).map(r=>[r.stock_name,r.display]));
  const at12 = Object.fromEntries(rulesFor(12,15,config,10).map(r=>[r.stock_name,r.display]));
  assert.doesNotMatch(before3["새싹에너지"], /상승하면/);
  assert.match(at3["새싹에너지"], /상승하면/);
  assert.doesNotMatch(before6["방어제철"], /1주당/);
  assert.match(at6["방어제철"], /1주당/);
  assert.match(before9["별빛미디어"], /알트엔터의/);
  assert.doesNotMatch(before3["별빛미디어"], /상승하면/);
  assert.match(at3["별빛미디어"], /상승하면/);
  assert.match(before12["맛소금융"], /나머지 9개 종목/);
  assert.doesNotMatch(before12["맛소금융"], /[345]개 이상의/);
  assert.match(at12["맛소금융"], /[345]개 이상의/);
});


test("게임 시작부터 모든 종목에 기본 단서가 있고 다음 유료 힌트가 계산됨", () => {
  const rules=rulesFor(0,24,null,10);
  assert.equal(rules.length,10);
  for(const rule of rules){
    assert.ok(rule.display && !/^●+$/.test(rule.display.replaceAll(" ","")), `${rule.stock_name} 기본 단서 없음`);
    assert.ok(rule.next_clue && rule.next_clue_round>1, `${rule.stock_name} 다음 힌트 없음`);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { runEngineTests } from "../netlify/functions/engine.js";
import { rulesFor } from "../shared/rule-disclosure.js";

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

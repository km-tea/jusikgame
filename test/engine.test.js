import test from "node:test";
import assert from "node:assert/strict";
import { runEngineTests } from "../netlify/functions/engine.js";

test("주가 변동 엔진 회귀 테스트 전체 통과", () => {
  const result = runEngineTests();
  assert.equal(result.failed, 0, result.results.filter(r => !r.passed).map(r => `${r.name}: ${r.detail}`).join("\n"));
  assert.equal(result.passed, result.total);
});

import assert from "node:assert/strict";
import test from "node:test";
import { scoreEvalResults } from "./score";

test("auth-guard eval rejects an empty case list", () => {
  assert.throws(() => scoreEvalResults([]), /No auth-guard eval cases/);
});

test("auth-guard eval reports the pass ratio", () => {
  assert.deepEqual(scoreEvalResults([true, false, true]), {
    passed: 2,
    total: 3,
    score: 2 / 3,
  });
});

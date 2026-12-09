import assert from "node:assert/strict";
import test from "node:test";
import { scoreEvalResults } from "./score";

test("property-coordinate eval score is deterministic and rejects an empty suite", () => {
  assert.deepEqual(scoreEvalResults([true, false, true]), {
    passed: 2,
    total: 3,
    score: 2 / 3,
  });
  assert.throws(() => scoreEvalResults([]), /No property-coordinate eval cases/);
});

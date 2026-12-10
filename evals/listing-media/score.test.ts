import assert from "node:assert/strict";
import test from "node:test";
import { scoreEvalResults } from "./score";

test("listing-media eval rejects an empty case list", () => {
  assert.throws(() => scoreEvalResults([]), /No listing-media eval cases/);
});

test("listing-media eval reports the pass ratio", () => {
  assert.deepEqual(scoreEvalResults([true, false, true]), { passed: 2, total: 3, score: 2 / 3 });
});

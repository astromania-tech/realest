import assert from "node:assert/strict";
import test from "node:test";
import { scoreEvalResults } from "./score";

test("login-resend eval rejects an empty case list", () => {
  assert.throws(() => scoreEvalResults([]), /No login-resend eval cases/);
});

test("login-resend eval reports the pass ratio", () => {
  assert.deepEqual(scoreEvalResults([true, false, true]), {
    passed: 2,
    total: 3,
    score: 2 / 3,
  });
});

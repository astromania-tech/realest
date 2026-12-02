import assert from "node:assert/strict";
import test from "node:test";
import { formatAuthError } from "./auth-errors.ts";

test("[RMVP-40] wrong-password and unconfirmed-email failures stay on the login form with clear messages", () => {
  assert.equal(formatAuthError("Invalid login credentials"), "Invalid email or password");
  assert.equal(formatAuthError("Email not confirmed"), "Email not verified. Check your inbox");
});

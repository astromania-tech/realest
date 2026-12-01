import assert from "node:assert/strict";
import test from "node:test";
import {
  canResendLoginVerification,
  EMAIL_NOT_CONFIRMED,
  EMAIL_NOT_CONFIRMED_MESSAGE,
  verificationResendFeedback,
  verificationResendNetworkError,
} from "./login-verification-feedback";

test("only the exact unconfirmed-email auth response offers resend", () => {
  assert.equal(canResendLoginVerification(EMAIL_NOT_CONFIRMED, "person@example.com"), true);
  assert.equal(canResendLoginVerification("Invalid login credentials", "person@example.com"), false);
  assert.equal(canResendLoginVerification("Email not confirmed", "  "), false);
  assert.match(EMAIL_NOT_CONFIRMED_MESSAGE, /not verified/i);
});

test("hosted resend success says a verification link was sent", () => {
  const feedback = verificationResendFeedback({ success: true });
  assert.equal(feedback.type, "success");
  assert.match(feedback.message, /Verification link sent/);
  assert.match(feedback.message, /\/verify/);
  assert.equal(feedback.clearVerificationPrompt, false);
});

test("local resend success explicitly says no email was sent and clears the resend prompt", () => {
  const feedback = verificationResendFeedback({ success: true, localConfirmed: true });
  assert.equal(feedback.type, "success");
  assert.match(feedback.message, /No email was sent/);
  assert.equal(feedback.clearVerificationPrompt, true);
});

test("rate-limit and delivery failures remain errors and never claim an email was sent", () => {
  for (const error of [
    "Too many verification requests. Please try again later.",
    "Email provider temporarily unavailable",
  ]) {
    const feedback = verificationResendFeedback({ success: false, error });
    assert.equal(feedback.type, "error");
    assert.equal(feedback.message, error);
    assert.doesNotMatch(feedback.message, /sent/i);
    assert.equal(feedback.clearVerificationPrompt, false);
  }

  const networkFeedback = verificationResendNetworkError();
  assert.equal(networkFeedback.type, "error");
  assert.doesNotMatch(networkFeedback.message, /sent/i);
});

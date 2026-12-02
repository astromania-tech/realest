import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canResendLoginVerification,
  EMAIL_NOT_CONFIRMED,
  verificationResendFeedback,
} from "../../lib/auth/login-verification-feedback";
import { scoreEvalResults } from "./score";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const casesPath = join(ROOT, "evals", "login-resend", "cases.json");
const spec = JSON.parse(readFileSync(casesPath, "utf8")) as {
  threshold: number;
  cases: Array<{ id: string; check: string }>;
};

const checks: Record<string, () => boolean> = {
  unconfirmed_email_offers_resend: () =>
    canResendLoginVerification(EMAIL_NOT_CONFIRMED, "person@example.com"),
  wrong_password_hides_resend: () =>
    !canResendLoginVerification("Invalid login credentials", "person@example.com"),
  hosted_success_is_honest: () => {
    const feedback = verificationResendFeedback({ success: true });
    return feedback.type === "success" && /link sent/.test(feedback.message);
  },
  hosted_success_clears_resend_prompt: () =>
    verificationResendFeedback({ success: true }).clearVerificationPrompt,
  local_success_is_honest: () => {
    const feedback = verificationResendFeedback({ success: true, localConfirmed: true });
    return feedback.type === "success" && /No email was sent/.test(feedback.message);
  },
  resend_failure_never_claims_sent: () => {
    const feedback = verificationResendFeedback({
      success: false,
      error: "Too many verification requests. Please try again later.",
    });
    return feedback.type === "error" && !/sent/i.test(feedback.message);
  },
};

const results = spec.cases.map((item) => {
  const passed = checks[item.check]?.() ?? false;
  console.log(`${passed ? "pass" : "FAIL"}  ${item.id}`);
  return passed;
});

const { passed, total, score } = scoreEvalResults(results);
console.log(`${passed}/${total} passed; score ${score} threshold ${spec.threshold}`);
if (score < spec.threshold) process.exit(1);

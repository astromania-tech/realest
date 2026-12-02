import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isProtectedAuthRoute,
  resolveAuthGuardRedirect,
} from "../../lib/supabase/auth-guard-redirects";
import { scoreEvalResults } from "./score";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const spec = JSON.parse(
  readFileSync(join(ROOT, "evals", "auth-guard", "cases.json"), "utf8"),
) as { threshold: number; cases: Array<{ id: string; check: string }> };
const confirmedUser = { emailConfirmed: true, email: "person@example.com" };

const checks: Record<string, () => boolean> = {
  completed_owner_dashboard: () =>
    resolveAuthGuardRedirect({
      pathname: "/login",
      authEnabled: true,
      user: confirmedUser,
      role: "owner",
      onboardingRecordExists: true,
    }) === "/owner",
  incomplete_owner_onboarding: () =>
    resolveAuthGuardRedirect({
      pathname: "/login",
      authEnabled: true,
      user: confirmedUser,
      role: "owner",
      onboardingRecordExists: false,
    }) === "/onboarding",
  protected_route_boundary: () =>
    isProtectedAuthRoute("/admin/users") && !isProtectedAuthRoute("/admin-panel"),
  unknown_onboarding_state: () =>
    resolveAuthGuardRedirect({
      pathname: "/owner",
      authEnabled: true,
      user: confirmedUser,
      role: "owner",
      onboardingRecordExists: undefined,
    }) === null,
};

const results = spec.cases.map((item) => {
  const passed = checks[item.check]?.() ?? false;
  console.log(`${passed ? "pass" : "FAIL"}  ${item.id}`);
  return passed;
});

const { passed, total, score } = scoreEvalResults(results);
console.log(`${passed}/${total} passed; score ${score} threshold ${spec.threshold}`);
if (score < spec.threshold) process.exit(1);

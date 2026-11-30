import assert from "node:assert/strict";
import test from "node:test";
import { resolveAuthGuardRedirect } from "./auth-guard-redirects.ts";

const confirmedUser = { emailConfirmed: true, email: "person@example.com" };

test("[RMVP-40] a guest is sent from a protected route to login", () => {
  assert.equal(
    resolveAuthGuardRedirect({ pathname: "/agent", authEnabled: true, user: null }),
    "/login",
  );
});

test("[RMVP-40] a soft-deleted (locked) account is signed out to the closed-login state", () => {
  assert.equal(
    resolveAuthGuardRedirect({
      pathname: "/profile",
      authEnabled: true,
      user: confirmedUser,
      accountClosed: true,
    }),
    "/login?closed=1",
  );
  assert.equal(
    resolveAuthGuardRedirect({
      pathname: "/login",
      authEnabled: true,
      user: confirmedUser,
      accountClosed: true,
      closedNotice: true,
    }),
    null,
  );
});

test("[RMVP-40] an unconfirmed session is directed to email confirmation", () => {
  assert.equal(
    resolveAuthGuardRedirect({
      pathname: "/owner",
      authEnabled: true,
      user: { emailConfirmed: false, email: "new+user@example.com" },
    }),
    "/success?email=new%2Buser%40example.com",
  );
});

test("[RMVP-40] owners and agents without their profile row must finish onboarding", () => {
  for (const [role, pathname] of [
    ["owner", "/owner"],
    ["agent", "/agent"],
  ] as const) {
    assert.equal(
      resolveAuthGuardRedirect({
        pathname,
        authEnabled: true,
        user: confirmedUser,
        role,
        onboardingRecordExists: false,
      }),
      "/onboarding",
    );
  }
});

test("[RMVP-40] completed owners and agents leave the seeker profile for their dashboards", () => {
  assert.equal(
    resolveAuthGuardRedirect({
      pathname: "/profile",
      authEnabled: true,
      user: confirmedUser,
      role: "owner",
      onboardingRecordExists: true,
    }),
    "/owner",
  );
  assert.equal(
    resolveAuthGuardRedirect({
      pathname: "/profile",
      authEnabled: true,
      user: confirmedUser,
      role: "agent",
      onboardingRecordExists: true,
    }),
    "/agent",
  );
});

test("[RMVP-40] auth-disabled and public routes do not receive protected-route redirects", () => {
  assert.equal(
    resolveAuthGuardRedirect({ pathname: "/agent", authEnabled: false, user: null }),
    null,
  );
  assert.equal(
    resolveAuthGuardRedirect({ pathname: "/search", authEnabled: true, user: null }),
    null,
  );
});

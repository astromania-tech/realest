import assert from "node:assert/strict";
import test from "node:test";
import {
  isProtectedAuthRoute,
  resolveAuthGuardRedirect,
} from "./auth-guard-redirects.ts";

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

test("[RMVP-40] completed owners and agents leave guest-only pages for their dashboards", () => {
  for (const [role, home] of [
    ["owner", "/owner"],
    ["agent", "/agent"],
  ] as const) {
    assert.equal(
      resolveAuthGuardRedirect({
        pathname: "/login",
        authEnabled: true,
        user: confirmedUser,
        role,
        onboardingRecordExists: true,
      }),
      home,
    );
  }
});

test("[RMVP-40] protected route roots require a path boundary", () => {
  for (const pathname of ["/admin", "/admin/users", "/agent", "/owner", "/profile", "/onboarding"]) {
    assert.equal(isProtectedAuthRoute(pathname), true, `${pathname} should be protected`);
  }

  for (const pathname of [
    "/admin-panel",
    "/agent-tools",
    "/owner-portal",
    "/profile-preview",
    "/onboarding-complete",
  ]) {
    assert.equal(isProtectedAuthRoute(pathname), false, `${pathname} should stay public`);
    assert.equal(
      resolveAuthGuardRedirect({ pathname, authEnabled: true, user: null }),
      null,
    );
  }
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

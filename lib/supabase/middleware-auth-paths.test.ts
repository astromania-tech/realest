/**
 * Middleware should not Auth-round-trip public marketing/search/waitlist paths.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { middlewareNeedsSession } from "./middleware-auth-paths.ts";

test("middlewareNeedsSession is true for guest and protected shells", () => {
  assert.equal(middlewareNeedsSession("/login"), true);
  assert.equal(middlewareNeedsSession("/admin/validation"), true);
  assert.equal(middlewareNeedsSession("/api/auth/signup"), true);
  assert.equal(middlewareNeedsSession("/api/admin/users"), true);
  assert.equal(middlewareNeedsSession("/api/slack/oauth/start"), true);
  assert.equal(middlewareNeedsSession("/api/slack/oauth/callback"), true);
});

test("middlewareNeedsSession is false for public APIs and marketing", () => {
  assert.equal(middlewareNeedsSession("/api/waitlist"), false);
  assert.equal(middlewareNeedsSession("/api/search/properties"), false);
  assert.equal(middlewareNeedsSession("/"), false);
  assert.equal(middlewareNeedsSession("/search"), false);
  assert.equal(middlewareNeedsSession("/property/abc"), false);
  assert.equal(middlewareNeedsSession("/verify"), false);
});

test("middleware uses its own getUser and skips when session not needed", () => {
  const source = readFileSync(
    new URL("./middleware.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /middlewareNeedsSession/);
  assert.match(source, /supabase\.auth\.getUser/);
  assert.doesNotMatch(source, /getAuthUser/);

  // Client construction must come after the public-path early return
  const skipIdx = source.indexOf("if (!middlewareNeedsSession");
  const clientIdx = source.indexOf("const supabase = createServerClient");
  assert.ok(skipIdx >= 0 && clientIdx > skipIdx);
});


test("middleware delegates auth redirect decisions to the tested route resolver", () => {
  const source = readFileSync(new URL("./middleware.ts", import.meta.url), "utf8");
  assert.match(source, /resolveAuthGuardRedirect\(/);
  assert.match(source, /NextResponse\.redirect\(redirectUrl\(request, destination\)\)/);
});

test("onboarding lookups distinguish missing rows from database errors", () => {
  const middlewareSource = readFileSync(new URL("./middleware.ts", import.meta.url), "utf8");
  assert.match(middlewareSource, /error: onboardingLookupError/);
  assert.match(middlewareSource, /\.maybeSingle\(\)/);
  assert.match(middlewareSource, /if \(onboardingLookupError\)[\s\S]*?console\.error/);
  assert.match(
    middlewareSource,
    /else\s*\{\s*onboardingRecordExists = Boolean\(onboardingRecord\)/,
  );

  const loginSource = readFileSync(
    new URL("../../app/(auth)/login/LoginClient.tsx", import.meta.url),
    "utf8",
  );
  assert.match(loginSource, /error: onboardingLookupError/);
  assert.match(loginSource, /\.maybeSingle\(\)/);
  assert.match(
    loginSource,
    /if \(onboardingLookupError\)[\s\S]*?auth\.signOut\(\)[\s\S]*?setError\(/,
  );
});

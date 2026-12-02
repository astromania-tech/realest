import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  getAppMode,
  isRouteAccessible,
  shouldEnableAuthentication,
} from "@/lib/appMode";
import { accountSignInClosed } from "@/lib/auth/account-closed";
import {
  isGuestOnlyAuthRoute,
  isProtectedAuthRoute,
  resolveAuthGuardRedirect,
} from "@/lib/supabase/auth-guard-redirects";
import { middlewareNeedsSession } from "@/lib/supabase/middleware-auth-paths";

function redirectUrl(request: NextRequest, destination: string, replaceSearch = false) {
  const target = new URL(destination, request.url);
  const url = request.nextUrl.clone();
  url.pathname = target.pathname;

  if (replaceSearch) {
    url.search = target.search;
  } else {
    target.searchParams.forEach((value, key) => url.searchParams.set(key, value));
  }

  return url;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const pathname = request.nextUrl.pathname;
  const authorization = request.headers.get('authorization')
  const isBearerAuth = typeof authorization === 'string' && authorization.startsWith('Bearer ')
  const appMode = getAppMode();
  const authEnabled = shouldEnableAuthentication();

  // Check if route is accessible in current app mode
  if (!isRouteAccessible(pathname)) {
    // Allow bearer-authenticated API requests to pass through during coming-soon
    if (appMode === 'coming-soon' && isBearerAuth && pathname.startsWith('/api/')) {
      // proceed — authorized API consumers (e.g. admin token) may access APIs
    } else if (appMode === 'coming-soon') {
      const url = request.nextUrl.clone();
      url.pathname = '/not-found';
      return NextResponse.rewrite(url);
    } else {
      // For other modes, redirect to home
      const url = request.nextUrl.clone();
      url.pathname = '/';
      return NextResponse.redirect(url);
    }
  }

  // Skip authentication for coming-soon mode unless explicitly enabled
  if (!authEnabled && appMode === "coming-soon") {
    return supabaseResponse;
  }

  // Public marketing + public APIs: no Auth round-trip (session refresh only
  // where guest/protected/auth API paths need it).
  if (!middlewareNeedsSession(pathname)) {
    return supabaseResponse;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Must use this client so cookie refresh setAll runs on the response.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const closedNotice =
    pathname === "/login" && request.nextUrl.searchParams.get("closed") === "1";

  if (user) {
    const { data: account } = await supabase
      .from("users")
      .select("deleted_at")
      .eq("id", user.id)
      .maybeSingle();
    if (accountSignInClosed(account)) {
      await supabase.auth.signOut();
      if (pathname.startsWith("/api/")) {
        const denied = NextResponse.json({ error: "This account is closed." }, { status: 403 });
        supabaseResponse.cookies.getAll().forEach((cookie) => {
          denied.cookies.set(cookie);
        });
        return denied;
      }
      const destination = resolveAuthGuardRedirect({
        pathname,
        authEnabled,
        user: null,
        accountClosed: true,
        closedNotice,
      });
      if (!destination) return supabaseResponse;

      const redirect = NextResponse.redirect(redirectUrl(request, destination, true));
      supabaseResponse.cookies.getAll().forEach((cookie) => {
        redirect.cookies.set(cookie);
      });
      return redirect;
    }
  }

  const isGuestOnlyRoute = isGuestOnlyAuthRoute(pathname);
  const isProtectedRoute = isProtectedAuthRoute(pathname);
  let role: string | null | undefined;
  let onboardingRecordExists: boolean | undefined;

  if (
    authEnabled &&
    user?.email_confirmed_at &&
    (isGuestOnlyRoute || (isProtectedRoute && !pathname.startsWith("/onboarding")))
  ) {
    const { data: userData } = await supabase
      .from("users")
      .select("role")
      .eq("id", user.id)
      .single();

    role = userData?.role ?? null;

    if (
      (isGuestOnlyRoute || (isProtectedRoute && !pathname.startsWith("/onboarding"))) &&
      (role === "owner" || role === "agent")
    ) {
      const table = role === "owner" ? "owners" : "agents";

      const { data: onboardingRecord, error: onboardingLookupError } = await supabase
        .from(table)
        .select("id")
        .eq("profile_id", user.id)
        .maybeSingle();
      if (onboardingLookupError) {
        console.error("middleware: onboarding record lookup failed", onboardingLookupError);
      } else {
        onboardingRecordExists = Boolean(onboardingRecord);
      }
    }
  }

  const destination = resolveAuthGuardRedirect({
    pathname,
    authEnabled,
    user: user
      ? { emailConfirmed: Boolean(user.email_confirmed_at), email: user.email }
      : null,
    role,
    onboardingRecordExists,
  });
  if (destination) {
    return NextResponse.redirect(redirectUrl(request, destination));
  }

  return supabaseResponse;
}

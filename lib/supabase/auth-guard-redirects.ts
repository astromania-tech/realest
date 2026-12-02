import { isStaffRole, postLoginHomePath, staffHomePath } from "@/lib/auth/roles";

const PROTECTED_ROUTE_ROOTS = ["/admin", "/agent", "/owner", "/profile", "/onboarding"];
const GUEST_ONLY_ROUTE_ROOTS = ["/login", "/register", "/forgot-password"];

export interface AuthGuardUser {
  emailConfirmed: boolean;
  email?: string | null;
}

export interface AuthGuardRedirectInput {
  pathname: string;
  authEnabled: boolean;
  user: AuthGuardUser | null;
  accountClosed?: boolean;
  closedNotice?: boolean;
  role?: string | null;
  onboardingRecordExists?: boolean;
}

export function isProtectedAuthRoute(pathname: string): boolean {
  return PROTECTED_ROUTE_ROOTS.some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
}

export function isGuestOnlyAuthRoute(pathname: string): boolean {
  return GUEST_ONLY_ROUTE_ROOTS.some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
}

function isProfileRoute(pathname: string): boolean {
  return pathname === "/profile" || pathname.startsWith("/profile/");
}

export function resolveAuthGuardRedirect(input: AuthGuardRedirectInput): string | null {
  const {
    pathname,
    authEnabled,
    user,
    accountClosed = false,
    closedNotice = false,
    role,
    onboardingRecordExists,
  } = input;

  if (accountClosed) {
    if (pathname === "/login" && closedNotice) return null;
    return "/login?closed=1";
  }

  if (
    authEnabled &&
    user?.emailConfirmed &&
    isGuestOnlyAuthRoute(pathname)
  ) {
    if (isStaffRole(role)) return staffHomePath(role);
    if (role === "owner" || role === "agent") {
      return onboardingRecordExists === false ? "/onboarding" : postLoginHomePath(role);
    }
    return postLoginHomePath(role);
  }

  if (!authEnabled || !isProtectedAuthRoute(pathname)) return null;
  if (!user) return "/login";
  if (!user.emailConfirmed) {
    const query = user.email ? `?email=${encodeURIComponent(user.email)}` : "";
    return `/success${query}`;
  }

  if (isStaffRole(role) && isProfileRoute(pathname)) {
    return staffHomePath(role);
  }

  if (role === "owner" || role === "agent") {
    if (!pathname.startsWith("/onboarding") && onboardingRecordExists === false) {
      return "/onboarding";
    }
    if (isProfileRoute(pathname) && onboardingRecordExists === true) {
      return role === "owner" ? "/owner" : "/agent";
    }
  }

  return null;
}

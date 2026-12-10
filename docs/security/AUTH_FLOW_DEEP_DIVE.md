# Realest — Auth Flow Deep Dive (End-to-End Audit)

**Date:** August 21, 2026
**Scope:** Every authentication touchpoint in the codebase — from first visit to final logout.

---

## Table of Contents

1. [Auth System Architecture](#1-auth-system-architecture)
2. [Flow 1: Registration (Sign Up)](#2-flow-1-registration-sign-up)
3. [Flow 2: Email Verification](#3-flow-2-email-verification)
4. [Flow 3: Sign In (Login)](#4-flow-3-sign-in-login)
5. [Flow 4: Password Reset (Forgot Password)](#5-flow-4-password-reset)
6. [Flow 5: Logout (Sign Out)](#6-flow-5-logout)
7. [Flow 6: Session Management](#7-flow-6-session-management)
8. [Flow 7: Sub-Admin Setup Password](#8-flow-7-sub-admin-setup-password)
9. [Flow 8: Waitlist → Signup Bridge](#9-flow-8-waitlist--signup-bridge)
10. [Flow 9: Referral Attribution on Signup](#10-flow-9-referral-attribution-on-signup)
11. [Session Lifecycle Diagram](#11-session-lifecycle-diagram)
12. [Security Observations](#12-security-observations)

---

## 1. Auth System Architecture

### Core Files

| File | Role | Layer |
|---|---|---|
| `lib/auth.ts` | Client-side auth helpers (signUp, signIn, signOut, verifyOTP, resetPassword, etc.) | Client |
| `lib/supabase/client.ts` | Browser Supabase client (`createBrowserClient`) | Client |
| `lib/supabase/server.ts` | Server Supabase client (`createServerClient` with cookies) | Server |
| `lib/supabase/service.ts` | Service role client (bypasses RLS, admin ops) | Server |
| `lib/supabase/middleware.ts` | Session refresh + route protection logic | Middleware |
| `proxy.ts` | Wires middleware — **BROKEN** (exports `proxy` not `middleware`) | Middleware |

### Auth Pages

| Page | Path | Purpose |
|---|---|---|
| Register | `/register` | Role selection → email/password → account creation |
| Login | `/login` | Email/password sign-in |
| Success | `/success` | "Check your email" confirmation page |
| Verify | `/verify` | Email verification (token_hash or PKCE code) |
| OTP | `/otp` | 6-digit code entry (signup or password reset) |
| Forgot Password | `/forgot-password` | Enter email → sends reset code |
| Reset Password | `/reset-password` | Set new password after verification |
| Setup Password | `/setup-password` | First-time password for sub-admin invitees |

### Auth API Routes

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/forgot-password` | Generate reset link + OTP, send email |
| `POST /api/auth/verify-reset-otp` | Verify 6-digit reset code, set session |
| `POST /api/auth/password-changed` | Send "password changed" notification email |
| `POST /api/auth/sync-waitlist-context` | Link waitlist data to new profile |
| `POST /api/auth/attribute-referral` | Attribute signup to referral code |

---

## 2. Flow 1: Registration (Sign Up)

### Step-by-Step

```
┌─────────────────────────────────────────────────────────┐
│                    /register (Step 1)                    │
│                                                         │
│  User selects role: Buyer/Renter, Owner, or Agent       │
│  → sets formData.userType = "user" | "owner" | "agent"  │
│  → advances to Step 2                                   │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│                    /register (Step 2)                    │
│                                                         │
│  User enters: email, password, confirm password          │
│                                                         │
│  1. Check for ?ref= URL param or sessionStorage 'referralCode'  │
│     → stores in refCode state                           │
│                                                         │
│  2. On submit:                                          │
│     a. Validate passwords match                         │
│     b. GET /api/waitlist?email=...                      │
│        → checks if user was on waitlist                 │
│        → if yes, overrides userType with candidateRole  │
│        → shows "Waitlist role detected" banner          │
│                                                         │
│     c. Call signUpWithPassword(email, password, "", userType)  │
│        → See "signUpWithPassword" below                 │
│                                                         │
│     d. Fire-and-forget: POST /api/auth/sync-waitlist-context  │
│        → links waitlist entry to new profile            │
│                                                         │
│     e. Fire-and-forget: POST /api/auth/attribute-referral     │
│        → attributes signup to referrer (if refCode)     │
│                                                         │
│     f. Redirect to /success?email=...                   │
└─────────────────────────────────────────────────────────┘
```

### `signUpWithPassword()` (lib/auth.ts)

```ts
export async function signUpWithPassword(email, password, fullName, userType) {
  // 1. Validate password strength (client-side)
  if (!isPasswordValid(password)) → return error

  // 2. Call Supabase Auth
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/verify`,    // Where email link goes
      data: {
        full_name: fullName || "",
        user_type: userType || "user",        // Passed to DB trigger
      },
    },
  })

  // 3. DB trigger handle_new_user() fires automatically:
  //    - Creates public.users row with role from user_type
  //    - Creates public.profiles row with full_name
  //    - Sets email from auth.users

  // 4. Returns { success: true, user }
  // NOTE: User is NOT logged in yet — email must be confirmed first
}
```

### What Happens on the Server

1. Supabase creates `auth.users` row (unconfirmed — `email_confirmed_at` is null)
2. Database trigger `handle_new_user()` fires:
   - Inserts into `public.users` with `role` from `options.data.user_type`
   - Inserts into `public.profiles` with `full_name` and `email`
3. Supabase sends confirmation email with verification link

### Post-Registration State

- **Session:** None — user is NOT logged in
- **Redirect:** `/success?email=...` → "Check Your Email" page
- **Database:** `auth.users` row exists (unconfirmed), `public.users` + `public.profiles` rows exist

---

## 3. Flow 2: Email Verification

### Trigger

User clicks link in confirmation email. Supabase sends them to:
```
/verify?token_hash=abc123&type=signup
```
or (PKCE flow):
```
/verify?code=xyz789
```

### Step-by-Step (VerifyClient.tsx)

```
┌─────────────────────────────────────────────────────────┐
│                    /verify                               │
│                                                         │
│  useEffect fires on mount:                              │
│                                                         │
│  CASE 1: token_hash in URL                              │
│    → supabase.auth.verifyOtp({ token_hash, type })      │
│    → On success: email_confirmed_at is set              │
│    → Call redirectToDestination(userId)                  │
│                                                         │
│  CASE 2: code in URL (PKCE)                             │
│    → supabase.auth.exchangeCodeForSession(code)         │
│    → On success: session is created + email confirmed   │
│    → Call redirectToDestination(userId)                  │
│                                                         │
│  CASE 3: No token in URL                                │
│    → Check if user is already confirmed                 │
│    → If yes: redirect to dashboard                      │
│    → If no: show error "No verification token found"    │
│                                                         │
│  redirectToDestination(userId):                         │
│    → getUserProfile(userId)                             │
│    → Based on user_type:                                │
│       owner/agent → /onboarding                         │
│       admin       → /admin                              │
│       user        → /profile                            │
│    → (2 second delay for UX)                            │
└─────────────────────────────────────────────────────────┘
```

### States Handled

| State | UI |
|---|---|
| Verifying (loading) | Spinner: "Verifying Your Email" |
| Success | Green checkmark → auto-redirect in 2s |
| Expired link | Warning + "Resend Verification Email" button |
| Error | Red alert + "Resend" + "Sign up again" links |

### Resend Verification

- Calls `resendEmailVerification(email)` → `supabase.auth.resend({ type: "signup", email })`
- Supabase sends a new confirmation email

---

## 4. Flow 3: Sign In (Login)

### Step-by-Step (LoginClient.tsx)

```
┌─────────────────────────────────────────────────────────┐
│                    /login                                │
│                                                         │
│  On mount: check URL params                             │
│    ?verified=true → "Email verification complete!"      │
│    ?reset=true    → "Password reset successful."        │
│                                                         │
│  On submit:                                             │
│    1. signInWithPassword(email, password)                │
│       → supabase.auth.signInWithPassword()              │
│       → Returns JWT + sets session cookies              │
│                                                         │
│    2. getUserProfile(user.id)                           │
│       → Queries public.users for role                   │
│       → Returns { user_type, full_name, email, ... }   │
│                                                         │
│    3. Role-based redirect:                              │
│       owner/agent: check onboarding status              │
│         → query owners/agents table for profile_id      │
│         → if no record: redirect to /onboarding         │
│         → if record exists: redirect to dashboard       │
│       admin:  → /admin                                  │
│       user:   → /profile                                │
│                                                         │
│    4. router.refresh() — revalidate server components   │
└─────────────────────────────────────────────────────────┘
```

### `signInWithPassword()` (lib/auth.ts)

```ts
export async function signInWithPassword(email, password) {
  const supabase = createClient()  // Browser client
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  // Returns: { user, session, access_token, refresh_token }
  // Supabase sets HTTP-only cookies automatically via @supabase/ssr
}
```

### Session After Login

- **Cookies set:** `sb-<project-ref>-auth-token` (access + refresh tokens, HTTP-only, Secure, SameSite=Lax)
- **Session:** Active — `supabase.auth.getUser()` will return the user
- **JWT contents:** `sub` (user ID), `email`, `role` (from Supabase JWT), `exp`, `iat`

### Onboarding Check Detail

```ts
// For owner/agent, after login:
const tableName = userType === "owner" ? "owners" : "agents"
const { data: onboardingComplete } = await supabase
  .from(tableName)
  .select("id")
  .eq("profile_id", response.user.id)
  .single()

if (!onboardingComplete) → redirect to /onboarding
```

This queries the Supabase client (with RLS), checking if an `owners` or `agents` record exists for this user. If not, they haven't completed onboarding.

---

## 5. Flow 4: Password Reset

### Full Flow Diagram

```
┌─────────────────────────────────────────────────────────┐
│              /forgot-password                            │
│                                                         │
│  User enters email                                      │
│  → sendHybridPasswordReset(email)                       │
│  → POST /api/auth/forgot-password                       │
│                                                         │
│  ┌──────────────────────────────────────────────┐       │
│  │  Server: /api/auth/forgot-password            │       │
│  │                                               │       │
│  │  1. Look up profile (service role, bypass RLS)│       │
│  │     → If not found: return success anyway     │       │
│  │       (prevents account enumeration)          │       │
│  │                                               │       │
│  │  2. supabase.auth.admin.generateLink({        │       │
│  │       type: "recovery",                       │       │
│  │       email,                                  │       │
│  │       redirectTo: "/reset-password"           │       │
│  │     })                                        │       │
│  │     → Returns: action_link, hashed_token      │       │
│  │                                               │       │
│  │  3. deriveNumericOtp(hashed_token)            │       │
│  │     → Deterministic 6-digit code from hash    │       │
│  │                                               │       │
│  │  4. Build otpFillUrl for click-to-fill        │       │
│  │                                               │       │
│  │  5. sendHybridPasswordResetEmail({            │       │
│  │       email, firstName, otpCode,              │       │
│  │       resetLink, otpFillUrl,                  │       │
│  │       expiryMinutes: 15                       │       │
│  │     })                                        │       │
│  │                                               │       │
│  │  6. Set HttpOnly cookie:                      │       │
│  │     reset_token = hashed_token                │       │
│  │     maxAge: 900 (15 min)                      │       │
│  │     path: /api/auth                           │       │
│  │     httpOnly: true, secure: true (prod)       │       │
│  └──────────────────────────────────────────────┘       │
│                                                         │
│  → Redirect to /otp?email=...&type=reset                │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│              /otp?type=reset                             │
│                                                         │
│  User enters 6-digit code                               │
│  → POST /api/auth/verify-reset-otp                      │
│                                                         │
│  ┌──────────────────────────────────────────────┐       │
│  │  Server: /api/auth/verify-reset-otp           │       │
│  │                                               │       │
│  │  1. Read reset_token cookie (HttpOnly)        │       │
│  │     → If missing: "Session expired"           │       │
│  │                                               │       │
│  │  2. deriveNumericOtp(storedHash)              │       │
│  │     → Compare with submitted code             │       │
│  │     → If mismatch: "Invalid code"             │       │
│  │                                               │       │
│  │  3. supabase.auth.verifyOtp({                 │       │
│  │       token_hash: storedHash,                 │       │
│  │       type: "recovery"                        │       │
│  │     })                                        │       │
│  │     → Sets session cookies (recovery session) │       │
│  │                                               │       │
│  │  4. Clear reset_token cookie (maxAge: 0)      │       │
│  └──────────────────────────────────────────────┘       │
│                                                         │
│  → Redirect to /reset-password                          │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│              /reset-password                             │
│                                                         │
│  On mount:                                              │
│    handlePasswordResetSession(searchParams)              │
│    → Handles PKCE code exchange or token-based session  │
│    → If no params: checks for existing session          │
│                                                         │
│  User enters new password + confirm                     │
│                                                         │
│  1. getCurrentUser() → verify session is active         │
│  2. resetPassword(newPassword)                          │
│     → supabase.auth.updateUser({ password })            │
│  3. Fire-and-forget: POST /api/auth/password-changed    │
│     → Sends "Your password was changed" email           │
│  4. signOut() → supabase.auth.signOut()                 │
│     → Clears all session cookies                        │
│  5. Redirect to /login?reset=true (after 3s)            │
└─────────────────────────────────────────────────────────┘
```

### Security Notes on Password Reset

1. **No account enumeration** — `/api/auth/forgot-password` always returns success even if email doesn't exist
2. **Token never exposed to browser** — `hashed_token` stays in HttpOnly cookie; only the derived 6-digit OTP is shown to the user
3. **15-minute expiry** — Both the cookie and OTP code expire after 15 minutes
4. **Click-to-fill URL** — The email contains a link that auto-fills the OTP: `/otp?type=reset&code=123456`
5. **Session created before password change** — The verify-reset-otp endpoint creates a "recovery" session, so the user is authenticated when they call `updateUser({ password })`
6. **Post-change logout** — After password update, user is signed out and redirected to login (security best practice)
7. **Password-changed notification** — Email sent to user confirming the change (fire-and-forget)

---

## 6. Flow 5: Logout (Sign Out)

### Trigger Points

Logout can be triggered from:

1. **Profile dropdown** (`components/realest/ProfileDropdown.tsx`) — opens LogoutModal
2. **Dashboard header** (`components/layout/DashboardHeader.tsx`) — uses `useLogoutModal().openLogoutModal()`
3. **Admin header** (`components/layout/AdminHeader.tsx`) — uses `useLogoutModal().openLogoutModal()`
4. **Header** (`components/layout/Header.tsx`) — direct `supabase.auth.signOut()` call
5. **useUser hook** (`lib/hooks/useUser.ts`) — `supabase.auth.signOut()` on session expiry
6. **Reset password page** — `signOut()` after password update

### Logout Modal Flow

```
┌─────────────────────────────────────────────────────────┐
│              LogoutModal (components/shared/LogoutModal) │
│                                                         │
│  Opened via: useLogoutModal().openLogoutModal()          │
│  (provided by LogoutModalProvider in root layout)        │
│                                                         │
│  States:                                                │
│  ┌──────────────────────────────────────────────────┐   │
│  │  MANUAL (isAuto=false):                          │   │
│  │    → Shows "Sign Out?" confirmation              │   │
│  │    → Cancel / Sign Out buttons                   │   │
│  │    → User clicks "Sign Out"                      │   │
│  └───────────────────────┬──────────────────────────┘   │
│                          │                              │
│  ┌───────────────────────┴──────────────────────────┐   │
│  │  AUTO (isAuto=true):                             │   │
│  │    → Fires signOut immediately on open            │   │
│  │    → Shows spinner "Signing You Out..."           │   │
│  └───────────────────────┬──────────────────────────┘   │
│                          │                              │
│                          ▼                              │
│  ┌──────────────────────────────────────────────────┐   │
│  │  signOut() from lib/auth.ts                      │   │
│  │    → supabase.auth.signOut()                     │   │
│  │    → Clears all Supabase auth cookies            │   │
│  │    → Server-side session destroyed               │   │
│  └───────────────────────┬──────────────────────────┘   │
│                          │                              │
│                          ▼                              │
│  ┌──────────────────────────────────────────────────┐   │
│  │  SUCCESS:                                        │   │
│  │    → Green checkmark "Signed Out"                │   │
│  │    → router.replace(redirectTo)                  │   │
│  │      (replace() prevents back-button access)     │   │
│  │    → Default redirectTo: "/"                     │   │
│  └──────────────────────────────────────────────────┘   │
│                                                         │
│  ERROR:                                                 │
│    → Inline error message with "Try Again" button       │
└─────────────────────────────────────────────────────────┘
```

### `signOut()` Implementation

```ts
// lib/auth.ts
export async function signOut() {
  const supabase = createClient()  // Browser client
  const { error } = await supabase.auth.signOut()
  // Clears: access_token, refresh_token cookies
  // Invalidates: server-side session
  return { success: !error, error: error?.message }
}
```

### Post-Logout State

- **Cookies:** All Supabase auth cookies cleared
- **Session:** Destroyed on Supabase server
- **Redirect:** `router.replace("/")` (home page) — `replace()` prevents browser back from returning to protected pages
- **UI:** All protected components should show login state (no user data)

---

## 7. Flow 6: Session Management

### How Sessions Work

```
┌─────────────────────────────────────────────────────────┐
│              Session Lifecycle                            │
│                                                         │
│  1. LOGIN                                               │
│     supabase.auth.signInWithPassword()                  │
│     → Supabase returns: access_token (JWT) + refresh_token  │
│     → @supabase/ssr stores in HTTP-only cookies:        │
│       sb-<ref>-auth-token = { access, refresh, ... }    │
│     → Cookie properties:                                │
│       httpOnly: true                                    │
│       secure: true (production)                         │
│       sameSite: lax                                     │
│       path: /                                           │
│                                                         │
│  2. ON EVERY REQUEST (middleware)                        │
│     ⚠️ BROKEN — proxy.ts doesn't run as middleware      │
│     Expected: updateSession() refreshes the token       │
│     Actual: No token refresh happens                    │
│                                                         │
│  3. ON EVERY API CALL (server-side)                     │
│     createServerClient() reads cookies                  │
│     → supabase.auth.getUser() validates JWT             │
│     → If expired, Supabase uses refresh_token           │
│     → If refresh fails: user is "logged out"            │
│                                                         │
│  4. TOKEN REFRESH                                       │
│     Supabase auto-refreshes access tokens               │
│     → Access token: ~1 hour expiry                      │
│     → Refresh token: ~30 days (configurable)            │
│     → Refresh happens server-side via cookie exchange   │
│                                                         │
│  5. SESSION TIMEOUT                                     │
│     getSessionTimeout() returns 24h (unused)            │
│     No explicit timeout implemented                     │
│     Session lives until refresh token expires           │
└─────────────────────────────────────────────────────────┘
```

### Session Validation in API Routes

Every protected API route validates the session independently:

```ts
const supabase = await createClient()  // Server client with cookies
const { data: { user }, error } = await supabase.auth.getUser()
if (error || !user) {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}
```

This is **defense-in-depth** — even though the middleware doesn't run, every API endpoint verifies the session on each request.

### Session in Client Components

```ts
// lib/hooks/useUser.ts (line ~476)
// On session expiry or error:
await supabase.auth.signOut()
// → Forces re-login
```

---

## 8. Flow 7: Sub-Admin Setup Password

### Use Case

Admin creates a sub-admin account via `/api/admin/subadmins`. The new admin receives an invite link to set their password.

### Flow

```
┌─────────────────────────────────────────────────────────┐
│  Admin creates sub-admin:                               │
│  POST /api/admin/subadmins                              │
│  → service.auth.admin.createUser({ email, password })   │
│  → Generates invite link                                │
│  → Sends email with /setup-password link                │
└──────────────────────┬──────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────┐
│              /setup-password                             │
│                                                         │
│  On mount:                                              │
│    handlePasswordResetSession(searchParams)              │
│    → Handles PKCE code or token from invite link        │
│    → Creates a session for the new user                 │
│                                                         │
│  If session error:                                      │
│    → "Invite Link Expired" message                      │
│    → "Contact your administrator"                       │
│                                                         │
│  User enters new password + confirm                     │
│  → Password rules shown (8+ chars, upper, lower, num, special)  │
│                                                         │
│  On submit:                                             │
│    1. getCurrentUser() → verify session                  │
│    2. resetPassword(newPassword)                        │
│       → supabase.auth.updateUser({ password })          │
│    3. Redirect to /admin (after 3s)                     │
└─────────────────────────────────────────────────────────┘
```

### Key Difference from Regular Password Reset

- No "forgot password" flow — the admin generates the invite directly
- The invite link contains a PKCE code or recovery token
- User is already authenticated when they land on `/setup-password`
- After setting password, user stays logged in (no signOut)
- Redirects to `/admin` (not `/login`)

---

## 9. Flow 8: Waitlist → Signup Bridge

### Context

Users can join the waitlist before the site launches. When they later register, their waitlist data is linked to their new profile.

### Flow

```
┌─────────────────────────────────────────────────────────┐
│  PRE-LAUNCH: User joins waitlist                         │
│  POST /api/waitlist                                     │
│  → Creates waitlist row with persona, referral_code     │
│  → Links referrer if ?ref= was in URL                   │
│  → Waitlist entry: { id, email, persona, candidate_role, referral_code }  │
└─────────────────────────────────────────────────────────┘
                       │
                       │ (weeks/months later)
                       ▼
┌─────────────────────────────────────────────────────────┐
│  LAUNCH: User registers at /register                    │
│                                                         │
│  1. GET /api/waitlist?email=...                         │
│     → Returns: { exists: true, candidateRole: "owner" } │
│     → UI shows "Waitlist role detected" banner          │
│     → userType is overridden with candidateRole         │
│                                                         │
│  2. signUpWithPassword(email, password, "", userType)   │
│     → Creates auth.users + public.users + public.profiles  │
│                                                         │
│  3. POST /api/auth/sync-waitlist-context (fire & forget)│
│     → Finds waitlist entry by email                     │
│     → Calls syncWaitlistContextToProfile()              │
│     → Links: waitlist.id ↔ profiles.id                 │
│     → Copies: referral data, persona, rewards          │
│     → Window: profile must be < 15 minutes old         │
└─────────────────────────────────────────────────────────┘
```

---

## 10. Flow 9: Referral Attribution on Signup

### Trigger

After successful registration, if a `ref=...` code was present:

### Flow

```
POST /api/auth/attribute-referral
Body: { email, refCode }

┌─────────────────────────────────────────────────────────┐
│  Server-side (after() — async, non-blocking):           │
│                                                         │
│  1. Verify profile exists AND is < 120 seconds old     │
│     → Prevents retroactive attribution                  │
│                                                         │
│  2. Check if already attributed                         │
│     → If yes: return { ok: true, already: true }        │
│                                                         │
│  3. Lookup referrer (two sources):                      │
│     a. profiles.referral_code → registered user         │
│     b. waitlist.referral_code → waitlist-only user      │
│                                                         │
│  4. If found:                                           │
│     → Update profiles.referred_by = referrer.id         │
│     → Increment referrer's referral_count               │
│     → Sync waitlist.referral_count too                  │
│     → Record referral event                             │
│     → Ensure milestone rewards                          │
│     → Recompute waitlist rankings                       │
│     → Send referral success email to referrer           │
│                                                         │
│  5. All done asynchronously — response returned first   │
└─────────────────────────────────────────────────────────┘
```

---

## 11. Session Lifecycle Diagram

```
                    ┌──────────────┐
                    │  First Visit  │
                    └──────┬───────┘
                           │
              ┌────────────┴────────────┐
              │                         │
              ▼                         ▼
     ┌────────────────┐      ┌──────────────────┐
     │   /register     │      │   Join Waitlist   │
     │  (no session)   │      │   (no session)    │
     └───────┬────────┘      └──────────────────┘
             │
             ▼
     ┌────────────────┐
     │  /success       │
     │ (check email)   │
     └───────┬────────┘
             │
             ▼
     ┌────────────────┐
     │  /verify        │
     │ token_hash/code │
     └───────┬────────┘
             │
             ▼
     ┌────────────────┐
     │  Session Created│ ◄── Email confirmed
     │  (cookies set)  │     via verifyOtp or
     └───────┬────────┘     exchangeCodeForSession
             │
             ▼
     ┌────────────────┐
     │  /login         │ ◄── Or redirect to role page
     │  signInPassword │
     └───────┬────────┘
             │
             ▼
     ┌────────────────┐
     │  SESSION ACTIVE │
     │  cookies valid  │
     │  JWT in cookie  │
     └───────┬────────┘
             │
    ┌────────┴────────────────────────────┐
    │                                     │
    ▼                                     ▼
┌──────────────┐                ┌──────────────────┐
│ API Calls     │                │  Password Reset   │
│ getUser()     │                │  /forgot-password │
│ → valid JWT   │                │  → OTP verify     │
│ → role check  │                │  → updateUser()   │
│ → data access │                │  → signOut()      │
└──────────────┘                │  → /login          │
                                └──────────────────┘
             │
             ▼
     ┌────────────────┐
     │   signOut()     │
     │ cookies cleared │
     │ session ended   │
     └───────┬────────┘
             │
             ▼
     ┌────────────────┐
     │   Redirect to   │
     │   "/" (home)    │
     └────────────────┘
```

---

## 12. Security Observations

### ✅ What's Done Well

| Aspect | Implementation |
|---|---|
| **Password storage** | Supabase handles bcrypt hashing — never touches app code |
| **Session cookies** | HTTP-only, Secure, SameSite=Lax — not accessible via JavaScript |
| **Email verification** | Required before any protected access |
| **Password strength** | Client-side validation (8+ chars, upper, lower, number, special) |
| **Account enumeration prevention** | `/api/auth/forgot-password` always returns success |
| **Token hidden from browser** | Reset OTP flow stores `hashed_token` in HttpOnly cookie, only derived 6-digit code shown to user |
| **15-minute OTP expiry** | OWASP-recommended timeframe for password reset |
| **Post-reset signout** | After password change, user is signed out (security best practice) |
| **Password-changed notification** | Email sent confirming the change |
| **Post-reset redirect uses replace()** | Prevents back-button from returning to protected page |
| **Role-based redirects** | Each role goes to appropriate dashboard |
| **Onboarding guard** | Owner/agent must complete onboarding before accessing dashboard |
| **Input validation** | Zod schemas on all API endpoints |
| **Referral anti-abuse** | 120-second window, idempotent attribution |

### ⚠️ Issues Found

| Issue | Severity | Details |
|---|---|---|
| **Middleware doesn't run** | 🔴 Critical | `proxy.ts` exports `proxy` not `middleware` — all frontend route protection is dead code |
| **Onboarding check uses Supabase client in login** | ⚠️ Low | Login page queries `owners`/`agents` via Supabase browser client with RLS — could fail if RLS is misconfigured. Should use server-side check. |
| **No session timeout** | ⚠️ Medium | `getSessionTimeout()` returns 24h but is never used. Sessions live until refresh token expires (~30 days). |
| **No concurrent session control** | ⚠️ Low | User can be logged in on unlimited devices simultaneously |
| **No MFA** | ⚠️ Medium | No multi-factor authentication available |
| **Header logout inconsistency** | ⚠️ Low | `components/layout/Header.tsx` calls `supabase.auth.signOut()` directly instead of using the `LogoutModal` pattern |
| **useUser auto-logout** | ⚠️ Low | `lib/hooks/useUser.ts` calls `signOut()` on session error — could log users out unexpectedly |
| **sync-waitlist-context has no auth** | ⚠️ Low | `POST /api/auth/sync-waitlist-context` accepts any email — could be abused to link waitlist entries. Mitigated by 15-minute window. |
| **attribute-referral has no auth** | ⚠️ Low | `POST /api/auth/attribute-referral` accepts any email+code — could be abused. Mitigated by 120-second window and idempotency. |
| **OTP page auto-fills from URL** | ⚠️ Low | `/otp?type=reset&code=123456` auto-submits — if user shares URL, code is exposed. Mitigated by 15-min expiry. |

### 🔒 Recommended Improvements

1. **Fix middleware** (Critical)
2. **Add session timeout** — Implement sliding window or idle timeout
3. **Add MFA** — At minimum for admin accounts
4. **Add rate limiting to auth endpoints** — forgot-password, verify-reset-otp
5. **Standardize logout** — Use LogoutModal everywhere, remove direct `signOut()` calls
6. **Add CSRF tokens** — For state-changing auth operations
7. **Add login activity logging** — Record IP, timestamp, device for audit trail
8. **Consider concurrent session limits** — Prevent account sharing

---

*This document covers the complete auth flow from registration to logout. Update after implementing fixes.*

# Realest — Authentication & Authorization Security Audit

**Date:** August 21, 2026
**Auditor:** Buffy (Codebuff AI)
**Scope:** Full-stack auth flow, middleware, API route protection, RLS policies, and data access patterns.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Architecture Overview](#2-architecture-overview)
3. [Authentication Layer](#3-authentication-layer)
4. [Middleware — The Critical Gap](#4-middleware--the-critical-gap)
5. [API Route Protection](#5-api-route-protection)
6. [Row Level Security (RLS)](#6-row-level-security-rls)
7. [Role-Based Access Control (RBAC)](#7-role-based-access-control-rbac)
8. [Data Access Patterns](#8-data-access-patterns)
9. [Rate Limiting](#9-rate-limiting)
10. [Input Validation](#10-input-validation)
11. [Vulnerability Summary](#11-vulnerability-summary)
12. [Recommendations](#12-recommendations)
13. [Appendix: File Reference](#13-appendix-file-reference)

---

## 1. Executive Summary

Realest is a Next.js SaaS application using **Supabase** for authentication, database (PostgreSQL), storage, and RLS. Data access is split between two layers:

- **Prisma ORM** — connects via `DATABASE_URL` (direct Postgres connection, bypasses RLS)
- **Supabase JS client** — connects via anon key / service role key (respects RLS)

### Key Findings

| Finding | Severity | Status |
|---|---|---|
| Root middleware file (`proxy.ts`) does not export `middleware` — **middleware never runs** | 🔴 **CRITICAL** | Open |
| API routes independently check auth — backend is protected | ✅ | Good |
| Frontend route protection (login redirect, email verification, onboarding) is **bypassed** | 🔴 **HIGH** | Open |
| RLS policies exist but are bypassed by Prisma queries | ⚠️ **MEDIUM** | Accepted risk |
| Rate limiting only on `/api/waitlist` | ⚠️ **MEDIUM** | Open |
| No CSRF tokens on state-changing endpoints | ⚠️ **LOW** | Open |
| Service role key used server-side only | ✅ | Good |
| Input validation (Zod) on all endpoints | ✅ | Good |

---

## 2. Architecture Overview

```
┌──────────────────────────────────────────────────────┐
│                     Next.js App                       │
│                                                       │
│  ┌─────────────┐    ┌──────────────────────────────┐ │
│  │  middleware   │    │     API Routes (app/api/)    │ │
│  │  (proxy.ts)  │    │                              │ │
│  │  ⚠️ BROKEN   │    │  Auth check → Role check →   │ │
│  └─────────────┘    │  Prisma query / Supabase RPC  │ │
│                      └──────────────┬───────────────┘ │
│                                     │                  │
└─────────────────────────────────────┼──────────────────┘
                                      │
                    ┌─────────────────┴─────────────────┐
                    │                                    │
           ┌────────┴────────┐              ┌───────────┴───────────┐
           │    Prisma ORM    │              │  Supabase JS Client   │
           │  (DATABASE_URL)  │              │  (anon / service key) │
           │  ⚠️ Bypasses RLS │              │  ✅ Respects RLS      │
           └────────┬────────┘              └───────────┬───────────┘
                    │                                    │
                    └────────────────┬───────────────────┘
                                     │
                          ┌──────────┴──────────┐
                          │  Supabase PostgreSQL │
                          │  (hosted by Supabase)│
                          │                      │
                          │  RLS policies enabled│
                          │  on most tables      │
                          └──────────────────────┘
```

### Key Files

| File | Role |
|---|---|
| `lib/supabase/client.ts` | Browser Supabase client (anon key) |
| `lib/supabase/server.ts` | Server Supabase client (cookie-based) |
| `lib/supabase/service.ts` | Service role client (admin operations) |
| `lib/supabase/middleware.ts` | Session refresh + route protection logic |
| `proxy.ts` | Supposed to wire middleware — **broken** |
| `lib/prisma.ts` | Prisma client singleton (DATABASE_URL) |
| `lib/auth.ts` | Client-side auth helpers (signUp, signIn, signOut) |
| `lib/appMode.ts` | App mode config (coming-soon, full-site, etc.) |
| `prisma/schema.prisma` | Database schema (20+ models) |
| `supabase/migrations/` | 15 SQL migrations with RLS policies |

---

## 3. Authentication Layer

### 3.1 How Auth Works

Authentication is fully handled by **Supabase Auth**. The app never stores passwords or manages sessions directly.

**Sign Up Flow:**
```
Client → supabase.auth.signUp({ email, password, options: { data: { user_type } } })
       → Supabase creates auth.users row
       → DB trigger handle_new_user() creates public.users + public.profiles
       → Confirmation email sent
       → User clicks link → email_confirmed_at is set
```

**Sign In Flow:**
```
Client → supabase.auth.signInWithPassword({ email, password })
       → Supabase validates credentials
       → Returns JWT (access_token + refresh_token)
       → Stored as HTTP-only cookies via @supabase/ssr
```

**Server-side session:**
```ts
// lib/supabase/server.ts
const supabase = createServerClient(url, anonKey, {
  cookies: {
    getAll() { return cookieStore.getAll() },
    setAll(cookiesToSet) { /* set cookies */ },
  },
})
const { data: { user } } = await supabase.auth.getUser()
```

### 3.2 Password Policy

Enforced client-side in `lib/auth.ts`:

```ts
export function validatePassword(password: string) {
  return {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecialChar: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
  }
}
```

Also enforced server-side by Supabase Auth configuration.

### 3.3 Email Verification

Required. The middleware checks `user.email_confirmed_at`:

```ts
// lib/supabase/middleware.ts
if (user && !user.email_confirmed_at && isProtectedRoute && shouldEnableAuthentication()) {
  const url = request.nextUrl.clone()
  url.pathname = "/success"
  if (user.email) url.searchParams.set("email", user.email)
  return NextResponse.redirect(url)
}
```

### 3.4 Supported Auth Methods

- Email + password (primary)
- OTP / magic link (passwordless, for existing users only)
- Password reset via hybrid OTP + link flow
- PKCE code exchange (modern Supabase flow)
- Legacy token-based session (fallback)

### 3.5 Auth Assessment

| Aspect | Rating | Notes |
|---|---|---|
| Password storage | ✅ | Handled by Supabase (bcrypt) |
| Session management | ✅ | HTTP-only cookies, auto-refresh |
| Email verification | ✅ | Required before protected access |
| Password reset | ✅ | Hybrid OTP + link flow |
| Multi-factor auth | ❌ | Not implemented |
| Account lockout | ⚠️ | Supabase default (not configured explicitly) |

---

## 4. Middleware — The Critical Gap

### 4.1 The Problem

Next.js middleware **must** be defined in a file named `middleware.ts` (or `src/middleware.ts`) at the project root, and it **must** export a named export called `middleware`.

The project has `proxy.ts` at the root:

```ts
// proxy.ts
import { updateSession } from "@/lib/supabase/middleware"
import type { NextRequest } from "next/server"

export async function proxy(request: NextRequest) {
  return await updateSession(request)
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
```

**This file exports `proxy`, not `middleware`.** Next.js ignores it entirely.

### 4.2 What the Middleware Was Supposed to Do

The `updateSession()` function in `lib/supabase/middleware.ts` implements:

1. **App mode routing** — In `coming-soon` mode, block access to all routes except a whitelist
2. **Session refresh** — Refreshes the Supabase auth cookie on every request
3. **Guest-only redirects** — Redirects authenticated users away from `/login`, `/register`, `/forgot-password`
4. **Protected route guard** — Redirects unauthenticated users from `/admin/*`, `/owner/*`, `/agent/*`, `/profile/*`, `/onboarding` to `/login`
5. **Email confirmation guard** — Redirects unconfirmed users to `/success`
6. **Onboarding guard** — Redirects owners/agents without an onboarding record to `/onboarding`

**None of this runs in production.**

### 4.3 Impact

| Protection | Expected Behavior | Actual Behavior |
|---|---|---|
| Unauthenticated user visits `/admin` | Redirected to `/login` | Page loads (may show errors or empty state) |
| Unconfirmed user visits `/profile` | Redirected to `/success` | Page loads |
| Authenticated user visits `/login` | Redirected to dashboard | Page loads |
| Coming-soon mode | Only whitelisted routes accessible | All routes accessible |
| Owner without onboarding visits `/owner` | Redirected to `/onboarding` | Page loads |

### 4.4 Why the App Still "Works"

Despite the middleware gap, the **backend API routes** all independently verify authentication. So while the frontend pages may load, they can't actually fetch or mutate data without a valid session. The user experience is degraded (blank pages, error states) but data is not exposed.

---

## 5. API Route Protection

### 5.1 Standard Auth Pattern

Every protected API route follows this pattern:

```ts
// Step 1: Get authenticated user from Supabase session
const supabase = await createClient()
const { data: { user }, error: authError } = await supabase.auth.getUser()
if (authError || !user) {
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
}

// Step 2: Check role via Prisma
const userRow = await prisma.users.findUnique({
  where: { id: user.id },
  select: { role: true },
})
if (!userRow || userRow.role !== 'admin') {
  return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
}
```

### 5.2 Route-by-Route Breakdown

#### Admin Routes (`/api/admin/*`)

All admin routes require:
1. Valid Supabase session (`getUser()` succeeds)
2. `role === 'admin'` in `public.users`

| Endpoint | Method | Auth | Role | Additional Checks |
|---|---|---|---|---|
| `/api/admin/users` | GET | ✅ | admin | — |
| `/api/admin/users/[id]` | GET/PUT | ✅ | admin | — |
| `/api/admin/users/[id]/suspend` | POST | ✅ | admin | — |
| `/api/admin/properties` | GET/PUT | ✅ | admin | — |
| `/api/admin/properties/[id]/vet` | POST | ✅ | admin | — |
| `/api/admin/properties/[id]/ml-update` | POST | ✅ | admin | — |
| `/api/admin/emails/campaigns` | GET/POST | ✅ | admin | — |
| `/api/admin/emails/campaigns/[id]` | GET/PUT | ✅ | admin | — |
| `/api/admin/emails/campaigns/[id]/send` | POST | ✅ | admin | — |
| `/api/admin/verify-agent` | POST | ✅ | admin | — |
| `/api/admin/subadmins` | POST | ✅ | admin | Uses service role for `createUser()` |
| `/api/admin/analytics/*` | GET | ✅ | admin | — |
| `/api/admin/validation/*` | GET/PUT | ✅ | admin | — |

#### Owner Dashboard Routes (`/api/dashboard/*`)

| Endpoint | Method | Auth | Role | Ownership |
|---|---|---|---|---|
| `/api/dashboard/listings` | GET | ✅ | owner/admin | ✅ Owner sees own only |
| `/api/dashboard/listings` | POST | ✅ | owner/admin | Creates under own owner_id |
| `/api/dashboard/listings/[id]` | GET/PUT/DELETE | ✅ | owner/admin | ✅ Must own property |
| `/api/dashboard/listings/[id]/media` | GET/POST/DELETE | ✅ | owner/admin | ✅ Must own property |
| `/api/dashboard/listings/[id]/documents` | GET/POST | ✅ | owner/admin | ✅ Must own property |
| `/api/dashboard/owner/inquiries` | GET | ✅ | owner | ✅ Owner sees inquiries on own properties |
| `/api/dashboard/owner/inquiries/[id]` | GET/PUT | ✅ | owner | ✅ Must be sender or owner |
| `/api/dashboard/owner/inquiries/[id]/respond` | POST | ✅ | owner | ✅ Must be property owner |
| `/api/dashboard/owner/inquiries/[id]/close` | POST | ✅ | owner | ✅ Must be sender or owner |

#### Property Routes (`/api/properties/*`)

| Endpoint | Method | Auth | Role | Ownership |
|---|---|---|---|---|
| `/api/properties` | GET | ❌ Public | — | Only `status: 'live'` returned |
| `/api/properties` | POST | ✅ | owner/agent | — |
| `/api/properties/[id]` | GET | ⚠️ Partial | — | Owners/admins can see non-live |
| `/api/properties/[id]` | PUT | ✅ | owner | ✅ Must own property |
| `/api/properties/[id]` | DELETE | ✅ | owner | ✅ Must own property, draft only |
| `/api/properties/explore` | GET | ❌ Public | — | Only `status: 'live'` |
| `/api/properties/owner` | GET | ✅ | owner | ✅ Own properties only |
| `/api/properties/[id]/reviews` | GET | ❌ Public | — | — |
| `/api/properties/[id]/reviews` | POST | ✅ | Any | — |
| `/api/properties/[id]/favorites` | POST | ✅ | Any | — |
| `/api/properties/[id]/media` | GET | ❌ Public | — | — |
| `/api/properties/[id]/documents` | GET | ❌ Public | — | — |
| `/api/properties/[id]/public` | GET | ❌ Public | — | — |
| `/api/properties/[id]/duplicate-check` | GET | ✅ | Any | — |

#### Inquiry Routes (`/api/inquiries/*`)

| Endpoint | Method | Auth | Role | Ownership |
|---|---|---|---|---|
| `/api/inquiries` | GET | ✅ | user/owner | ✅ Users see sent; owners see received |
| `/api/inquiries` | POST | ✅ | user only | Must be `role: 'user'` |
| `/api/inquiries/[id]` | GET/PUT | ✅ | user/owner | ✅ Must be sender or owner |
| `/api/inquiries/guest` | POST | ❌ Public | — | Sends email notification only |

#### Profile & User Routes

| Endpoint | Method | Auth | Role | Ownership |
|---|---|---|---|---|
| `/api/profile` | GET | ✅ | Any | ✅ Own profile only |
| `/api/profile` | PUT | ✅ | Any | ✅ Own profile only |
| `/api/saved-properties` | GET | ✅ | Any | ✅ Own only |
| `/api/saved-properties` | POST | ✅ | Any | ✅ Own only |
| `/api/saved-properties` | DELETE | ✅ | Any | ✅ Own only |
| `/api/notifications` | GET | ✅ | Any | ✅ Own only |
| `/api/notifications` | POST | ✅ | Any | ✅ Marks own as read |
| `/api/referral/*` | GET/POST | ✅ | Any | ✅ Own referral data |

#### Public / Unauthenticated Routes

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/waitlist` | GET/POST/DELETE | ❌ Public | Rate limited (5 req/min per IP) |
| `/api/poll/city` | POST | ❌ Public | Poll vote |
| `/api/poll/catalog` | GET | ❌ Public | Poll form catalog |
| `/api/poll/submit` | POST | ❌ Public | Poll submission |
| `/api/poll/submission/[id]` | GET | ❌ Public | Poll result |
| `/api/referral/resolve` | GET | ❌ Public | Resolve referral code |
| `/api/search/properties` | GET | ❌ Public | Property search |
| `/api/system/health` | GET | ❌ Public | Health check |
| `/api/system/status` | GET | ❌ Public | Status page |
| `/api/geocode` | POST | ❌ Public | Geocoding |
| `/api/system/amenities` | GET | ❌ Public | Amenity list |

---

## 6. Row Level Security (RLS)

### 6.1 Overview

RLS is enabled on most tables via Supabase migrations. When queries go through the **Supabase JS client** (which includes the user's JWT), RLS policies enforce access control at the database level.

### 6.2 Policy Summary

| Table | Policies |
|---|---|
| `users` | Users see own; admins all; public see owners |
| `profiles` | Self-insert; admin manage |
| `properties` | Owner/agent insert via JWT claim; owner read own |
| `owners` | See own; admin manage all |
| `agents` | See own; admin manage all |
| `kyc_requests` | Self view/insert; admin manage |
| `reviews` | Public read; self insert; admin manage |
| `payments` | Self view/insert; admin view all |
| `saved_properties` | Self CRUD |
| `notifications` | Self view/update; system insert |
| `waitlist` | Public insert; own view/update; service role full |
| `admin_audit_log` | Admin view only |
| `poll_responses` | Public insert; admin select |
| `poll_forms` | Public read active; admin manage |
| `poll_questions` | Public read; admin manage |
| `poll_submissions` | Public insert; admin select |
| `poll_submission_answers` | Public insert; admin select |
| `storage.objects` | Owner-based insert/select for avatars, media, docs |

### 6.3 RLS vs Prisma — The Gap

**Critical:** Prisma connects via `DATABASE_URL` (a direct Postgres connection string), which **does not carry a Supabase JWT**. This means:

- RLS policies **do not apply** to Prisma queries
- The app relies entirely on API route handlers for access control when using Prisma
- If any Prisma query is accidentally exposed or if a new route forgets auth checks, RLS won't catch it

**Routes using Prisma for data access:** Nearly all API routes (admin, dashboard, properties, inquiries, profile, saved-properties, notifications).

**Routes using Supabase client:** Waitlist operations (`lib/waitlist.ts`), some file uploads (`lib/utils/upload-utils.ts`), geospatial RPC calls, referral attribution.

### 6.4 Recommendation

Consider one of:
1. **Use Supabase client for sensitive queries** so RLS acts as defense-in-depth
2. **Use Prisma with RLS-aware middleware** (pass JWT to Prisma via connection parameters)
3. **Accept the risk** and ensure every API route has thorough auth checks (current approach)

---

## 7. Role-Based Access Control (RBAC)

### 7.1 Roles

```prisma
enum UserRole {
  user    // Buyer/renter — can search, inquire, save
  agent   // Real estate agent — can list properties
  owner   // Property owner — can list properties
  admin   // Platform admin — full access
}
```

### 7.2 Role Permissions Matrix

| Action | user | owner | agent | admin |
|---|---|---|---|---|
| Search properties | ✅ | ✅ | ✅ | ✅ |
| View property details | ✅ | ✅ | ✅ | ✅ |
| Save/unsave properties | ✅ | ✅ | ✅ | ✅ |
| Send inquiry | ✅ | ❌ | ❌ | ❌ |
| Create property listing | ❌ | ✅ | ✅ | ✅ |
| Edit own listings | ❌ | ✅ | ✅ | ✅ |
| Delete own draft listings | ❌ | ✅ | ✅ | ✅ |
| View own inquiries | ✅ (sent) | ✅ (received) | ❌ | ✅ |
| Respond to inquiries | ❌ | ✅ | ❌ | ✅ |
| View profile | ✅ | ✅ | ✅ | ✅ |
| Manage users | ❌ | ❌ | ❌ | ✅ |
| Validate/reject properties | ❌ | ❌ | ❌ | ✅ |
| Verify agents | ❌ | ❌ | ❌ | ✅ |
| View analytics | ❌ | ❌ | ❌ | ✅ |
| Manage email campaigns | ❌ | ❌ | ❌ | ✅ |
| Manage sub-admins | ❌ | ❌ | ❌ | ✅ |

### 7.3 Role Assignment

- During signup, `user_type` is passed via `options.data.user_type` to `supabase.auth.signUp()`
- A database trigger `handle_new_user()` reads this and creates the appropriate `public.users` and `public.profiles` rows with the correct role
- Admin role can only be set via the service role client (`api/admin/subadmins`) or direct database access
- Waitlist persona can auto-assign a `candidateRole` during signup

---

## 8. Data Access Patterns

### 8.1 Prisma (Direct Postgres)

Used for the majority of data operations. Connects via `@prisma/adapter-pg` with `DATABASE_URL`.

```ts
// lib/prisma.ts
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
export const prisma = new PrismaClient({ adapter })
```

**Security implication:** No JWT context, no RLS enforcement. Access control is the responsibility of the calling code.

### 8.2 Supabase JS Client (Anon Key)

Used for auth operations and some data queries that benefit from RLS.

```ts
// lib/supabase/server.ts
const supabase = createServerClient(url, anonKey, { cookies: { ... } })
```

**Security implication:** Respects RLS. User's JWT is included in requests.

### 8.3 Supabase Service Role Client

Used for admin operations that bypass RLS.

```ts
// lib/supabase/service.ts
const client = createSupabaseClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
})
```

**Used in:**
- `api/waitlist` — referral attribution (background task)
- `api/admin/subadmins` — creating admin users
- Various scripts

**Security implication:** Bypasses ALL RLS policies. Must never be exposed to the client.

---

## 9. Rate Limiting

### 9.1 Current State

Only one endpoint has rate limiting:

```ts
// api/waitlist/route.ts
const rateLimitStore = new Map<string, { count: number; resetTime: number }>()

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  const limit = rateLimitStore.get(ip)
  if (!limit || now > limit.resetTime) {
    rateLimitStore.set(ip, { count: 1, resetTime: now + 60000 }) // 1 min window
    return false
  }
  if (limit.count >= 5) return true // 5 requests per minute
  limit.count += 1
  return false
}
```

**Limitations:**
- In-memory only — resets on server restart
- Not shared across serverless instances (Vercel)
- Only protects `/api/waitlist`

### 9.2 Unprotected Endpoints Needing Rate Limiting

| Endpoint | Risk | Recommended Limit |
|---|---|---|
| `/api/auth/forgot-password` | Email bombing | 3/min per email |
| `/api/inquiries` (POST) | Spam inquiries | 10/min per user |
| `/api/inquiries/guest` | Spam inquiries | 5/min per IP |
| `/api/properties` (POST) | Listing spam | 5/min per user |
| `/api/profile` (PUT) | Profile manipulation | 10/min per user |
| `/api/admin/*` | Admin abuse | 30/min per user |

---

## 10. Input Validation

### 10.1 Zod Schemas

All API routes validate input using Zod:

```ts
const createInquirySchema = z.object({
  property_id: z.string().uuid(),
  message: z.string().min(10, "Message must be at least 10 characters"),
  contact_phone: z.string().optional(),
  contact_email: z.string().email().optional(),
})
```

### 10.2 Validation Coverage

| Route | Zod Validation | Notes |
|---|---|---|
| `/api/admin/users` | ✅ Query params | |
| `/api/admin/properties` | ✅ Body | |
| `/api/dashboard/listings` | ✅ Body + Query | `propertyListingSchema` |
| `/api/inquiries` | ✅ Body | |
| `/api/inquiries/guest` | ✅ Body | |
| `/api/properties` | ✅ Body + Query | `propertyListingSchema`, `searchQuerySchema` |
| `/api/properties/explore` | ✅ Query | `exploreQuerySchema` |
| `/api/profile` | ✅ Body | `updateProfileSchema` |
| `/api/waitlist` | ⚠️ Manual | Basic type checks, not Zod |
| `/api/poll/city` | ⚠️ Manual | Basic string trimming |

### 10.3 SQL Injection Risk

**Low.** Prisma uses parameterized queries by default, which prevents SQL injection. Supabase client uses PostgREST, which is also injection-safe.

---

## 11. Vulnerability Summary

### 🔴 Critical

#### V-001: Middleware Not Running

- **File:** `proxy.ts` (root)
- **Issue:** Exports `proxy` instead of `middleware`. Next.js never executes it.
- **Impact:** All frontend route protections are bypassed. Unauthenticated users can access protected pages (though API calls will fail).
- **Fix:** Rename to `middleware.ts`, change export to `middleware`.

### 🔴 High

#### V-002: Frontend Route Protection Bypassed

- **File:** `lib/supabase/middleware.ts`
- **Issue:** All logic (login redirect, email verification, onboarding guard, coming-soon lockdown) is dead code.
- **Impact:** Poor UX (blank/error pages for unauthed users). Could leak page structure/information.
- **Fix:** Depends on V-001.

### ⚠️ Medium

#### V-003: RLS Bypassed by Prisma

- **Issue:** Prisma connects via direct Postgres connection, bypassing all RLS policies.
- **Impact:** If any new API route forgets auth checks, data is fully exposed.
- **Mitigation:** All current routes have auth checks. Add automated tests for auth on every route.

#### V-004: Insufficient Rate Limiting

- **Issue:** Only `/api/waitlist` has rate limiting. In-memory store doesn't work across serverless instances.
- **Impact:** Auth endpoints (forgot-password), inquiry creation, and property creation are vulnerable to abuse.
- **Fix:** Implement Redis-based or Upstash rate limiting on sensitive endpoints.

#### V-005: Service Role Key Usage

- **File:** `lib/supabase/service.ts`
- **Issue:** Service role key bypasses ALL RLS. Used in `api/waitlist` and `api/admin/subadmins`.
- **Impact:** If the service role key leaks, full database access is compromised.
- **Mitigation:** Key is server-side only (not in `NEXT_PUBLIC_` prefix). Used sparingly.

### ⚠️ Low

#### V-006: No CSRF Tokens

- **Issue:** No CSRF token validation on state-changing endpoints.
- **Mitigation:** Supabase cookies use `SameSite` attribute. Browser sends cookies automatically, but cross-origin POST is blocked by CORS.

#### V-007: No Multi-Factor Authentication

- **Issue:** No MFA/2FA support.
- **Impact:** Account takeover risk if password is compromised.
- **Fix:** Enable Supabase MFA (TOTP) for admin accounts at minimum.

#### V-008: Error Messages May Leak Info

- **Issue:** Some routes return `process.env.NODE_ENV === 'development'` error details.
- **Impact:** In development, stack traces may be exposed. In production, this is gated.
- **Mitigation:** Already gated to development mode. Low risk.

---

## 12. Recommendations

### Priority 1 — Fix Immediately

1. **Fix the middleware file**
   - Rename `proxy.ts` → `middleware.ts`
   - Change `export async function proxy` → `export async function middleware`
   - Verify all protection logic runs correctly

2. **Add rate limiting to auth endpoints**
   - Implement Upstash Redis or similar for distributed rate limiting
   - Apply to `/api/auth/forgot-password`, `/api/inquiries/guest`, `/api/properties` (POST)

### Priority 2 — Short Term

3. **Add automated auth tests**
   - Test that every protected route returns 401 without a session
   - Test that every role-restricted route returns 403 for wrong roles
   - Test ownership checks (user A can't access user B's data)

4. **Enable MFA for admin accounts**
   - Use Supabase's built-in TOTP MFA
   - Require MFA for all admin users

5. **Audit service role key usage**
   - Ensure service role key is never used for user-facing operations
   - Log all service role key usages for audit trail

### Priority 3 — Long Term

6. **Implement CSRF protection**
   - Add CSRF token validation for state-changing API routes
   - Use double-submit cookie pattern or synchronizer tokens

7. **Add security headers**
   - `Content-Security-Policy`
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: DENY`
   - `Strict-Transport-Security`

8. **Implement account lockout**
   - Lock accounts after N failed login attempts
   - Use Supabase's built-in brute-force protection

9. **Add audit logging**
   - Log all authentication events (login, signup, password reset)
   - Log all admin actions (already partially done via `admin_audit_log`)

---

## 13. Appendix: File Reference

### Auth-Related Files

| File | Purpose |
|---|---|
| `lib/auth.ts` | Client-side auth helpers (signUp, signIn, signOut, verifyOTP, etc.) |
| `lib/supabase/client.ts` | Browser Supabase client |
| `lib/supabase/server.ts` | Server Supabase client (cookie-based) |
| `lib/supabase/service.ts` | Service role client (admin, bypasses RLS) |
| `lib/supabase/middleware.ts` | Session refresh + route protection (DEAD CODE) |
| `lib/supabase/types.ts` | Generated TypeScript types for Supabase |
| `lib/appMode.ts` | App mode config (coming-soon, full-site, etc.) |
| `proxy.ts` | Root file — supposed to be middleware (BROKEN) |
| `lib/prisma.ts` | Prisma client singleton |
| `prisma/schema.prisma` | Database schema |

### Migration Files with RLS

| File | Tables |
|---|---|
| `supabase/migrations/20260401000000_create_public_users_consolidate_roles.sql` | users, profiles, properties |
| `supabase/migrations/20260402000000_rename_app_role_to_user_role.sql` | Multiple tables |
| `supabase/migrations/20260404000000_fix_users_rls_no_recursion.sql` | users |
| `supabase/migrations/20260501000001_create_poll_responses.sql` | poll_responses |
| `supabase/migrations/20260503000001_poll_forms_and_submissions.sql` | poll_forms, questions, submissions |
| `supabase/migrations/20241202000000_update_schema.sql` | owners, agents, kyc, reviews, payments |
| `supabase/migrations/20251231000000_rls_policy_for_storage.sql` | storage.objects |
| `scripts/sql/008_create_waitlist.sql` | waitlist |
| `scripts/sql/009_fix_waitlist_rls.sql` | waitlist |
| `scripts/sql/010_create_admin_audit_log.sql` | admin_audit_log |
| `scripts/sql/014_add_user_features.sql` | saved_properties, notifications |

---

*This document should be reviewed and updated after implementing the recommended fixes.*

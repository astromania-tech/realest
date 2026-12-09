# Realest — Comprehensive Codebase Audit

**Date:** August 21, 2026
**Scope:** API security, data layer, email service, payments/rewards, file uploads, frontend security, infrastructure, code quality.

---

## Table of Contents

1. [API Security](#1-api-security)
2. [Data Layer](#2-data-layer)
3. [Email Service](#3-email-service)
4. [Payments & Rewards](#4-payments--rewards)
5. [File Upload & Storage](#5-file-upload--storage)
6. [Frontend Security](#6-frontend-security)
7. [Infrastructure](#7-infrastructure)
8. [Code Quality](#8-code-quality)

---

## 1. API Security

### 1.1 Rate Limiting

**Current state: Only 1 endpoint is rate-limited.**

| Endpoint | Rate Limited | Method |
|---|---|---|
| `/api/waitlist` (POST) | ✅ | In-memory, 5 req/min per IP |
| `/api/auth/forgot-password` | ❌ | None |
| `/api/auth/verify-reset-otp` | ❌ | None |
| `/api/inquiries` (POST) | ❌ | None |
| `/api/inquiries/guest` (POST) | ❌ | None |
| `/api/properties` (POST) | ❌ | None |
| `/api/admin/*` | ❌ | None |

**Issues:**
- In-memory rate limiter doesn't work across Vercel serverless instances
- No rate limiting on auth endpoints (email bombing, brute force)
- No rate limiting on inquiry/property creation (spam)

**Recommendation:** Implement Upstash Redis-based rate limiting on all state-changing endpoints.

### 1.2 Input Validation

**Coverage: Good — most routes use Zod.**

| Route Group | Validation | Notes |
|---|---|---|
| `/api/admin/*` | ✅ Zod | Query params + body |
| `/api/dashboard/*` | ✅ Zod | `propertyListingSchema` |
| `/api/properties` | ✅ Zod | `propertyListingSchema`, `searchQuerySchema` |
| `/api/inquiries` | ✅ Zod | `createInquirySchema` |
| `/api/inquiries/guest` | ✅ Zod | `guestInquirySchema` |
| `/api/profile` | ✅ Zod | `updateProfileSchema` |
| `/api/waitlist` | ⚠️ Manual | Basic type checks, no Zod |
| `/api/poll/city` | ⚠️ Manual | String trimming only |
| `/api/poll/submit` | ⚠️ Partial | Some fields validated |

**Weak spots:**
- `waitlist` route does manual validation — missing email format check, no length limits on fields
- `poll/city` only trims strings — no validation on `answer` content
- `poll/submit` has partial validation but accepts `z.any()` for some answer fields

### 1.3 Error Handling

**Pattern:** Most routes return generic `{ error: "Internal server error" }` for unexpected errors.

**Issues found:**

| File | Line | Issue |
|---|---|---|
| `api/system/health/route.ts` | 93 | Returns `error.message` without `NODE_ENV` check — leaks DB error details in production |
| `api/system/status/route.ts` | — | Returns `environment: process.env.NODE_ENV` — reveals environment |
| `api/system/health/route.ts` | — | Returns `uptime`, `version`, `environment` — useful for attackers |
| `api/poll/catalog/route.ts` | 97 | Returns `error.message` without `NODE_ENV` check |
| `api/poll/submit/route.ts` | 243 | Returns `error.message` without `NODE_ENV` check |
| `api/admin/emails/send-test/route.ts` | 86 | Returns `error.message` — could leak Resend internals |

**Good patterns:**
- Waitlist routes properly gate error details: `process.env.NODE_ENV === 'development' && error instanceof Error ? error.message : undefined`
- Most API routes use generic error messages

### 1.4 IDOR (Insecure Direct Object Reference)

**Status: Well-mitigated.** Every route that accesses resources by ID verifies ownership:

- `GET/PUT/DELETE /api/properties/[id]` — checks `owner_id` matches user
- `GET/PUT /api/dashboard/owner/inquiries/[id]` — checks `sender_id` or `owner_id`
- `GET/PUT /api/profile` — only returns/updates own profile
- `GET/POST/DELETE /api/saved-properties` — filtered by `user_id`
- `GET/POST /api/notifications` — filtered by `user_id`

**One concern:**
- `GET /api/properties/[id]` (public) — returns property details including owner's phone number and full name without authentication. This is intentional (for buyer inquiries) but could be a privacy concern.

### 1.5 SQL Injection

**Status: Not vulnerable.** Prisma uses parameterized queries. Supabase client uses PostgREST. Both are injection-safe.

### 1.6 CORS

**Status: Not explicitly configured.** Next.js defaults to same-origin only. This is fine for an API-only app but should be verified.

---

## 2. Data Layer

### 2.1 Prisma vs Supabase Client Split

| Operation | Which Client | RLS? | Notes |
|---|---|---|---|
| Property CRUD | Prisma | ❌ Bypassed | Auth checks in route handlers |
| Profile read/update | Both | Depends | `useUser` hook uses Supabase; API routes use Prisma |
| Inquiry CRUD | Prisma | ❌ Bypassed | Auth checks in route handlers |
| Waitlist operations | Supabase client | ✅ Applied | RLS policies enforce access |
| File uploads | Supabase service | ❌ Bypassed | Permission checks in `upload-utils.ts` |
| Geospatial RPC | Supabase client | ✅ Applied | `properties_within_radius` function |
| Referral operations | Supabase service | ❌ Bypassed | Service role — intended |
| Reward engine | Supabase service | ❌ Bypassed | Service role — intended |
| Audit log | Supabase service | ❌ Bypassed | Admin-only writes |
| Poll responses | Prisma | ❌ Bypassed | Public insert, no auth needed |
| Email campaigns | Prisma | ❌ Bypassed | Admin-only |

**Risk:** 70%+ of data access goes through Prisma (bypassing RLS). If any new route forgets auth checks, data is fully exposed.

### 2.2 N+1 Query Risks

| Location | Issue | Severity |
|---|---|---|
| `lib/hooks/useUser.ts` | Fetches role, profile, owner/agent details, KYC in separate queries — 4-5 queries per user load | ⚠️ Medium |
| `recomputeWaitlistRankings()` | Updates each waitlist row individually in a loop — O(n) DB writes | ⚠️ Medium |
| `api/admin/users` | Fetches users, then separately groups properties and inquiries | ⚠️ Low |

**Recommendation:** 
- `useUser`: Use a single Prisma query with `include` or a Supabase RPC
- `recomputeWaitlistRankings`: Use batch update or a single SQL update

### 2.3 Data Leakage Between Roles

**Status: Well-protected.** Routes filter data by role and ownership:

- Users only see their own inquiries
- Owners only see inquiries on their properties
- Owners only see their own listings
- Admins see everything (intentional)

**One concern:**
- `GET /api/properties/[id]` returns owner's phone number to any authenticated user — could be used for contact scraping

### 2.4 Database Connection Management

- Prisma uses singleton pattern (prevents connection exhaustion in dev)
- Supabase client is created per-request (correct for serverless)
- No connection pooling configuration visible — relies on Supabase defaults

---

## 3. Email Service

### 3.1 Architecture

```
lib/emailService.ts          → Thin wrapper around Resend SDK
├── sendReactEmail()         → Renders React Email components, sends via Resend
├── 25+ send*Email() functions → One per email type
├── FROM_EMAIL* env vars     → Configurable sender addresses
└── isQuotaError()           → Detects Resend quota errors

lib/resend-audiences.ts      → Audience/contact management
├── addContact()             → Upsert to Resend audience
├── unsubscribeContact()     → Soft-remove (mark unsubscribed)
├── hardDeleteContact()      → GDPR deletion
├── moveContact()            → Role transition (user → owner/agent)
└── sync*() helpers          → Domain-specific wrappers
```

### 3.2 API Key Handling

| Key | Location | Exposure |
|---|---|---|
| `RESEND_API_KEY` | Server-side only | ✅ Safe — not `NEXT_PUBLIC_` |
| `FROM_EMAIL*` | Server-side only | ✅ Safe |
| `ADMIN_EMAIL` | Server-side only | ✅ Safe |

**Issue:** `lib/emailService.ts` line 2 throws immediately if `RESEND_API_KEY` is missing:
```ts
if (!process.env.RESEND_API_KEY) {
  throw new Error('Missing required environment variable: RESEND_API_KEY');
}
```
This crashes the entire module on import — any code that imports `emailService` will fail if the key is missing, even if it doesn't send emails.

### 3.3 Email Templates

- 25+ React Email templates covering: auth, listing lifecycle, engagement, financial, security, marketing
- All templates are server-rendered to HTML + plaintext
- `renderEmailFull()` generates both formats

### 3.4 Audience Sync

- **Triple-sync architecture:** Application-layer sync (in route handlers) + Webhook sync (`/api/webhooks/audience-sync`) + Waitlist sync
- Webhook validates `x-webhook-secret` header
- Always returns 200 to prevent Supabase from disabling the webhook

**Issue:** Webhook auth bypass in development:
```ts
if (process.env.NODE_ENV !== "production") {
  console.warn("...running unauthenticated in development mode");
  return true; // Allows unauthenticated webhooks in dev
}
```
This is acceptable for development but should be verified for staging environments.

### 3.5 Quota Management

- `isQuotaError()` detects Resend daily/monthly quota errors
- Routes return `503` with user-friendly message when quota is exceeded
- `sendWaitlistAdminNotification` has a 600ms delay to avoid Resend's 2 req/sec limit

---

## 4. Payments & Rewards

### 4.1 Payment Infrastructure

**Current state:** No payment processing is implemented. The `payments` table exists in the schema but no `/api/payments` route exists. The app is pre-revenue.

### 4.2 Reward Engine (`lib/reward-engine.ts`)

**Functions:**
- `recordReferralEvent()` — Logs referral events to `referral_events` table
- `ensureWaitlistCohortReward()` — Grants first-listing fee waiver to supply-side personas
- `ensureReferralMilestoneRewards()` — Grants rewards at referral milestones (3, 5, 10, 20, 50, 100)
- `recomputeWaitlistRankings()` — Recomputes queue scores for all active waitlist entries
- `syncWaitlistContextToProfile()` — Links waitlist data to new user profile
- `redeemFirstListingWaiver()` — Redeems the first-listing fee waiver

### 4.3 Referral System (`lib/referral-system.ts`)

**Milestones:**
| Referrals | Reward |
|---|---|
| 3 | Early sneak peek |
| 5 | Move up waitlist |
| 10 | Early access |
| 20 | RealEST Insider badge |
| 50 | VIP launch access |
| 100 | RealEST Ambassador |

### 4.4 Financial Integrity Concerns

| Issue | Severity | Details |
|---|---|---|
| No idempotency keys on reward grants | ⚠️ Medium | `ensureReferralMilestoneRewards` checks for existing grants, but race conditions possible with concurrent requests |
| `recomputeWaitlistRankings` is O(n) DB writes | ⚠️ Medium | Could be slow with large waitlist; no transaction wrapping |
| `redeemFirstListingWaiver` lacks optimistic locking | ⚠️ Low | Two concurrent requests could both see `status: 'active'` and both redeem |
| No audit trail for reward grants | ⚠️ Low | `recordReferralEvent` logs events but not all reward operations |
| Service role used for all reward operations | ✅ Intentional | Bypasses RLS — correct for system operations |

### 4.5 Anti-Abuse Measures

- Referral attribution: 120-second window (profile must be < 120s old)
- Waitlist sync: 15-minute window (profile must be < 15 min old)
- Referral code: Idempotent — already-attributed profiles are skipped
- Queue score: Computed from persona + referral count + poll completion

---

## 5. File Upload & Storage

### 5.1 Architecture

```
Client → POST /api/upload/signed-url
       → generateSignedUrl() (lib/utils/upload-utils.ts)
       → Supabase Storage: createSignedUploadUrl()
       → Returns signed_url + public_url + file_path
       
Client → PUT signed_url (direct to Supabase Storage)
       → File stored in bucket
       
Client → POST /api/properties/[id]/media
       → Saves metadata to property_media table
```

### 5.2 Security Measures

| Check | Implementation |
|---|---|
| Auth required | ✅ `getUser()` check in `/api/upload/signed-url` |
| Role check | ✅ Only `owner`, `agent`, `admin` can upload |
| Ownership check | ✅ Verifies user owns the property (unless admin) |
| File size limit | ✅ 10MB max (`signedUrlSchema`) |
| File type validation | ⚠️ Not validated — any file type accepted |
| Bucket restrictions | ✅ Only `property-media`, `property-documents`, `avatars` |
| Path structure | ✅ `user_id/property_id/timestamp_random.ext` |

### 5.3 Issues

| Issue | Severity | Details |
|---|---|---|
| No file type validation | ⚠️ Medium | `signedUrlSchema` accepts any `file_type` string — user could upload `.exe`, `.html` (XSS), etc. |
| No MIME type check | ⚠️ Medium | Server doesn't verify the actual file content matches the declared type |
| Public URLs generated | ⚠️ Low | `getPublicUrl()` returns publicly accessible URLs — anyone with the URL can access the file |
| No virus scanning | ⚠️ Low | Uploaded files are not scanned for malware |
| Signed URL expiry | ✅ | Supabase signed URLs have default expiry |

### 5.4 Storage Buckets

| Bucket | Access | RLS |
|---|---|---|
| `property-media` | Owner/agent insert, public read | ✅ RLS policies |
| `property-documents` | Owner/agent insert, owner read | ✅ RLS policies |
| `avatars` | Owner insert, public read | ✅ RLS policies |

---

## 6. Frontend Security

### 6.1 NEXT_PUBLIC Variable Exposure

| Variable | Exposed? | Risk |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ Yes | ✅ Safe — designed to be public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ Yes | ✅ Safe — anon key, RLS-protected |
| `NEXT_PUBLIC_APP_MODE` | ✅ Yes | ⚠️ Low — reveals app mode |
| `NEXT_PUBLIC_RELEASE_DATE` | ✅ Yes | ⚠️ Low — reveals launch date |
| `NEXT_PUBLIC_SITE_URL` | ✅ Yes | ✅ Safe |

**No sensitive keys are exposed to the client.**

### 6.2 Client-Side Data Access

| Hook/Component | Data Accessed | Exposure Risk |
|---|---|---|
| `useUser` | Profile, role, owner/agent details, KYC status | ⚠️ All sent to client bundle |
| `ProfileDropdown` | Full name, avatar, role | ✅ Expected |
| `Header` | Auth state | ✅ Expected |

**Concern:** `useUser` fetches KYC status (`kyc_status`, `kyc_submitted_at`) and sends it to the client. This is sensitive verification data that shouldn't be in the browser bundle.

### 6.3 XSS Protection

- Next.js auto-escapes JSX — XSS via template injection is not possible
- User-generated content (property descriptions, inquiries) is rendered via React — safe
- Email content is rendered server-side via React Email — safe
- **Risk:** If any `dangerouslySetInnerHTML` is used (not found in searched files)

### 6.4 CSRF Protection

- No explicit CSRF tokens
- Supabase cookies use `SameSite=Lax` — blocks cross-origin POST with cookies
- API routes accept JSON bodies — CORS prevents cross-origin reads
- **Risk level:** Low — SameSite cookies + JSON content type provide reasonable protection

### 6.5 Client-Side Caching

```ts
// lib/hooks/useUser.ts
const userCache = new Map<string, { data: UserProfile; timestamp: number }>();
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes
```

**Issue:** `userCache` is a module-level `Map` — persists across navigations in SPA mode. If user A logs out and user B logs in on the same browser, the cache could serve stale data until the 5-minute TTL expires.

**Mitigation:** `userCache.clear()` is called on `SIGNED_OUT` event and `logout()`.

---

## 7. Infrastructure

### 7.1 Next.js Configuration

```js
// next.config.mjs
{
  typescript: { ignoreBuildErrors: true },  // ⚠️ DANGEROUS
  images: { unoptimized: true },
  turbopack: { root: process.cwd() },
}
```

**Critical Issue:** `ignoreBuildErrors: true` means TypeScript errors are silently ignored during build. This could ship broken code to production.

### 7.2 Environment Variables

**Required env vars (from codebase analysis):**

| Variable | Required | Exposed | Purpose |
|---|---|---|---|
| `DATABASE_URL` | ✅ | ❌ | Prisma DB connection |
| `DIRECT_URL` | Optional | ❌ | Direct Postgres connection |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | ✅ | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | ✅ | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | ❌ | Supabase admin key |
| `RESEND_API_KEY` | ✅ | ❌ | Resend email API |
| `FROM_EMAIL` | ✅ | ❌ | Sender address |
| `ADMIN_EMAIL` | Optional | ❌ | Admin notifications |
| `MAPBOX_ACCESS_TOKEN` | Optional | ❌ | Geocoding |
| `SUPABASE_WEBHOOK_SECRET` | Optional | ❌ | Webhook auth |
| `NEXT_PUBLIC_APP_MODE` | Optional | ✅ | App mode |
| `NEXT_PUBLIC_RELEASE_DATE` | Optional | ✅ | Launch date |
| `NEXT_PUBLIC_SITE_URL` | Optional | ✅ | Site URL |
| `RESEND_AUDIENCE_*_ID` | Optional | ❌ | Resend audiences |

**Issue:** No `.env.example` or `.env.local.example` file exists in the repo. New developers have no reference for required variables.

### 7.3 Error Boundaries

**Status:** Not found in the searched files. Next.js App Router doesn't use React error boundaries by default — errors in server components become 500 pages.

**Recommendation:** Add `error.tsx` files to key route segments (`(auth)`, `(dashboard)`, `api`).

### 7.4 Dependency Security

- `typescript: { ignoreBuildErrors: true }` — masks type errors
- `@prisma/adapter-pg` — uses driver adapter (good for serverless)
- `@supabase/ssr` — latest version (good)
- No lock on specific versions for some deps (`@supabase/ssr: "latest"`, `@supabase/supabase-js: "latest"`) — could introduce breaking changes

### 7.5 Logging

- Most routes use `console.error()` for error logging
- No structured logging (JSON format)
- No log levels (debug, info, warn, error)
- No external logging service (Sentry, LogRocket, etc.)
- Email operations have detailed `console.log()` calls — good for debugging

---

## 8. Code Quality

### 8.1 Dead Code & Unused Exports

| File | Issue |
|---|---|
| `lib/auth.ts` | `getSessionTimeout()` — returns 24h but never used anywhere |
| `lib/auth.ts` | `isAuthenticated()` — simple wrapper, only used internally |
| `lib/auth.ts` | `hasRole()` — queries DB twice, appears unused in routes |
| `lib/auth.ts` | `isValidEmail()` — duplicate of Zod's email validation |
| `lib/auth.ts` | `formatAuthError()` — only used in login page |
| `lib/utils/icon.tsx` | `database: CircleStackIcon` — icon defined but usage unclear |

### 8.2 Type Safety Issues

| File | Issue |
|---|---|
| `lib/reward-engine.ts` | `recordReferralEvent` accepts `Record<string, unknown>` metadata — loose typing |
| `lib/emailService.ts` | `sendReactEmail` uses `React.ReactElement` — should be more specific |
| `lib/hooks/useUser.ts` | `updateProfile` accepts `Partial<UserProfile>` — very loose, could update any field |
| `api/dashboard/listings/route.ts` | Uses `Record<string, unknown>` for Prisma where clause |
| `api/admin/users/route.ts` | Uses `any` type in multiple places (`u: any`) |

### 8.3 Consistency Issues

| Pattern | Inconsistent Usage |
|---|---|
| Auth check | Some routes destructure `{ user }`, others use `data.user` |
| Error response | Some use `{ error: string }`, others use `{ ok: false, error: string }` |
| Zod validation | Some routes use `safeParse()`, others use `parse()` with try/catch |
| Prisma imports | Some import `{ prisma, Prisma }`, others just `{ prisma }` |
| Supabase client | Some routes use `createClient()` from server, others from service |

### 8.4 Commented-Out Code

| File | Line | Code |
|---|---|---|
| `lib/prisma.ts` | 16 | `// const prisma = new PrismaClient();` — old pattern left in |
| `lib/prisma.ts` | 50-55 | Commented-out re-exports |

### 8.5 Console Logging

- Many routes have `console.log()` calls that should be removed or gated behind `NODE_ENV`
- Email service has detailed logging (`📧 Sending...`) — useful but verbose
- Reward engine has `✅` and `❌` emoji logs — developer-facing, not production-appropriate

---

## Summary: Priority Fixes

### 🔴 Critical

1. **Fix `typescript: { ignoreBuildErrors: true }`** in `next.config.mjs` — this masks real build errors
2. **Fix middleware** (`proxy.ts` → `middleware.ts`) — covered in previous audit

### 🔴 High

3. **Add rate limiting to auth endpoints** — forgot-password, verify-reset-otp
4. **Validate file types on upload** — reject non-image/document MIME types
5. **Add `.env.example`** — document all required environment variables
6. **Remove error message leaks** — `/api/system/health` returns `error.message` in production

### ⚠️ Medium

7. **Add error boundaries** — `error.tsx` for key route segments
8. **Fix N+1 in `recomputeWaitlistRankings`** — batch update instead of loop
9. **Remove KYC data from client bundle** — `useUser` shouldn't fetch `kyc_status`
10. **Pin dependency versions** — `@supabase/ssr: "latest"` is risky
11. **Add structured logging** — replace `console.log/error` with a logger
12. **Rate-limit webhook endpoint** — prevent abuse if `SUPABASE_WEBHOOK_SECRET` leaks

### ⚠️ Low

13. **Clean up dead code** — `getSessionTimeout()`, commented-out Prisma client
14. **Standardize API response format** — consistent `{ error }` vs `{ ok, error }`
15. **Add CORS configuration** — explicit allowed origins
16. **Remove emoji from production logs** — `✅` `❌` `📧` in server logs

---

*This document should be reviewed alongside `AUTH_SECURITY_AUDIT.md` and `AUTH_FLOW_DEEP_DIVE.md` for the complete security picture.*

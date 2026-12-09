# Auth Backlog Sizing and Architecture Map

> **Docs only. No code. For the meeting.**

|  |  |
|---|---|
| **Date** | 12 September 2026 |
| **Owner** | Head of Engineering |
| **Inputs** | Journeys, CTO Benjamin docs, Jira RMB, live code, schema as truth |
| **Scope** | Auth only. First in the series. |
| **Head notes** | Dev comments and `app/onboarding/page.tsx` null are Intentional. Tests are noted but never change points. |

---

## Contents

* [Part A. Scales](#part-a-scales)
* [Part B. Map](#part-b-map)
* [Part C. Feature cards](#part-c-feature-cards)
  * [F1. Registration](#f1-registration--mvp-10--size-5--done-90)
  * [F2. Login](#f2-login--mvp-10--size-5--done-85)
  * [F3. Verification](#f3-verification--mvp-10--size-8--done-70)
  * [F4. Recovery](#f4-recovery--mvp-9--size-8--done-80)
  * [F5. Authed change](#f5-authed-change--mvp-6--size-3--done-20)
  * [F6. Routing](#f6-routing--mvp-10--size-5--done-75)
  * [F7. Guards](#f7-guards--mvp-10--size-5--done-85)
  * [F8. Handoff](#f8-handoff--mvp-10-supply--size-8--shell-done)
  * [F9. Invite setup](#f9-invite-setup--mvp-7--size-3--done-80)
  * [F10. Growth attach](#f10-growth-attach--mvp-4--size-5--done-75)
* [Part D. Rank sheets](#part-d-rank-sheets)
* [Part E. Overall](#part-e-overall)

---

# Part A. Scales

## MVP need, 1 to 10

10 means MVP fails without it. 1 means skip for MVP.

* **10:** blocks all roles. Register, login, verify, routing, guards.
* **9:** blocks most users. Recovery.
* **7 to 8:** blocks one role. Invite setup at 7.
* **4 to 6:** manual cover works. Authed change at 6, growth at 4.
* **1 to 3:** skip for MVP. None in auth core.

## Size, 1 2 3 5 8 13 21

Breadth in files and layers. Tests never move points.

* **1 to 2:** one file.
* **3:** few files, one layer.
* **5:** screen plus one API.
* **8:** screen plus API plus guard or mail.
* **13:** batch with review.
* **21:** full spine. Never used inside auth.

## Done, 0 to 100

Share that works today. 90 is polish left. 70 is one real gap. 20 is shell only. Intentional is neutral.

## Depth, 1 to 6

Layers touched. L1 screens in `app/(auth)`. L2 client in `lib/auth.ts` and clients. L3 APIs in `app/api/auth`. L4 guard in `proxy.ts` and `middleware.ts`. L5 data in `users`, trigger, RLS. L6 mail via Resend.

## Deps

Needs means what must be up. Blocks means what stops if it fails.

---

# Part B. Map

### Screens

| Route | File |
|---|---|
| `/register` | `app/(auth)/register/page.tsx` plus `RegisterClient.tsx` |
| `/login` | `app/(auth)/login/page.tsx` plus `LoginClient.tsx` |
| `/verify` | `app/(auth)/verify/page.tsx` plus `VerifyClient.tsx` |
| `/success` | `app/(auth)/success/page.tsx` plus `SuccessClient.tsx` |
| `/forgot-password` | `app/(auth)/forgot-password/page.tsx` |
| `/otp` | `app/(auth)/otp/page.tsx` plus `OtpClient.tsx` |
| `/reset-password` | `app/(auth)/reset-password/page.tsx` plus `ResetPasswordClient.tsx` |
| `/setup-password` | `app/(auth)/setup-password/page.tsx` |
| `/onboarding` | `app/onboarding/page.tsx`, Intentional null |
| `/profile/change-password` | `app/(dashboard)/profile/change-password/page.tsx:41` |

### APIs

| API | File |
|---|---|
| `POST /api/auth/signup` | `app/api/auth/signup/route.ts:18` |
| `GET /api/auth/signup` | `app/api/auth/signup/route.ts:88` |
| `POST /api/auth/forgot-password` | `app/api/auth/forgot-password/route.ts:50` |
| `POST /api/auth/verify-reset-otp` | `app/api/auth/verify-reset-otp/route.ts:59` |
| `POST /api/auth/password-changed` | `app/api/auth/password-changed/route.ts:36` |
| `POST /api/auth/sync-waitlist-context` | `app/api/auth/sync-waitlist-context/route.ts:33` |
| `POST /api/auth/attribute-referral` | `app/api/auth/attribute-referral/route.ts:58` |

---

# Part C. Feature cards

---

## F1. Registration • MVP 10 • Size 5 • Done 90

**Goal:** open register, pick user owner or agent, type mail and secret, get verify mail. Screen `register/page` plus `RegisterClient`. API `POST signup:18` plus `GET signup:88`. Helper `signUpWithPassword`.

**What is done:** role pick UI works. Server create works on server. Verify mail works. Error text works.

**What is left:** if the waitlist check by mail fails, the form still makes the account with no persona tag. The user sees no warning. The tag is lost for rewards and routing.

> **What to build:** in `app/(auth)/register/RegisterClient.tsx` after line 87, if the waitlist fetch is not ok, show waitlist check failed, try again on the form and do not call signup at line 99. Retry once, then stop. This stop on error is called fail closed. It is a few lines plus the error words. CTO calls this rule C-04.

**Depth:** five layers: UI, client, API, data trigger, mail. Highest risk is the trigger that creates `public.users` and `profiles`. If it misses, role reads fail downstream.

**Deps:** needs Auth, trigger, `users.role`, Resend. Blocks verify, routing, and all dashboards.

---

## F2. Login • MVP 10 • Size 5 • Done 85

**Goal:** open login, type mail and secret, land at home, sign out safe. Screen `login/page` plus `LoginClient`. Helper `signInWithPassword`. Redirect map `getRedirectUrl`.

**What is done:** form works. Session works. Redirect for user, owner, agent, admin works. Logout works.

**What is left:** role is read two ways. Main path reads `users.role` in `lib/hooks/useUser.ts:122`. Old path checks `profile.user_type` in `lib/auth.ts:399`. Both work today but can drift after a role change.

> **What to build:** in `lib/auth.ts:389 hasRole` and `app/onboarding/layout.tsx:28`, point both to the single `users.role` read. Keep metadata only as logged fallback. No UI change.

**Depth:** four layers: UI, client, guard, data. Highest risk is the guard branch that locks people out.

**Deps:** needs `users.role`. Blocks all dashboards.

---

## F3. Verification • MVP 10 • Size 8 • Done 70

**Goal:** open mail link, prove address, land routed. Unconfirmed users go to `/success`. Screens `verify/page` plus `VerifyClient` and `success/page` plus `SuccessClient`. Gate at `middleware.ts:128`.

**What is done:** token link path works. Sent page works. Gate redirect works. Resend link works.

**What is left:** proof only. Supabase has token and code link types. The code block at `VerifyClient.tsx:136` is a dev note per Head, marked Intentional. No logic change. What is left is one run per link type plus gate assert.

> **What to build:** journey proof, no feature code. Assert session plus routed home per link type, plus unconfirmed still hits success gate.

**Depth:** four layers: UI, client, guard, data. Highest risk is the gate. A small miss strands users with good accounts.

**Deps:** needs mail links plus session. Blocks routing and onboarding handoff.

---

## F4. Recovery • MVP 9 • Size 8 • Done 80

**Goal:** open forgot, get code, type code at `/otp`, set new secret at `/reset-password`, get done mail, login again. APIs `forgot-password:50`, `verify-reset-otp:59`, `password-changed:36`. Helpers `sendHybridPasswordReset`, `verifyOTP`, `resetPassword`.

**What is done:** forgot send works. OTP check works. New secret with strength rules works. Done mail sends.

**What is left:** expiry copy like code expires in 10 minutes, plus rate note. One select fix: done mail at `password-changed/route.ts:71` asks `full_name, first_name` while `users` has `full_name` only.

> **What to build:** in `OtpClient.tsx` add expiry text. In `password-changed/route.ts:71` change select to `full_name` and split first word in code at line 78. Then one end to end run plus one expired code run.

**Depth:** five layers: UI, client, API, data, mail. Highest risk is mail and session. Missing key reads as broken login.

**Deps:** needs Resend plus recovery session. Blocks return to login.

---

## F5. Authed change • MVP 6 • Size 3 • Done 20

**Goal:** signed in user opens change password from profile or security hub, types old and new, sees success or clear error.

**What is done:** shell UI at `app/(dashboard)/profile/change-password/page.tsx:41` plus hub at `app/setting/security/page.tsx`. Layout and copy only.

**What is left:** the real call is missing. No update runs today.

> **What to build:** in `change-password/page.tsx` call `supabase.auth.updateUser()` on submit, then success state, then error states for wrong current secret and weak new secret. Reuse done mail API after success. Small local diff.

**Depth:** two layers: UI, client. Shallow and safe starter.

**Deps:** needs session only. Blocks nothing else.

---

## F6. Routing • MVP 10 • Size 5 • Done 75

**Goal:** after verify, user to `/profile`, owner and agent to `/onboarding`, admin to `/admin`. Bad role sees clear error, never blank. Map at `lib/auth.ts:365 getRedirectUrl`. Blocks at `middleware.ts:104-153`.

**What is done:** map works. Locked list `/admin`, `/agent`, `/owner`, `/profile`, `/onboarding` works. Stranger to `/login` works. Unconfirmed to `/success` works. Missing owner or agent row to `/onboarding` works. Main reads at `useUser.ts:122` and `middleware.ts:149` work.

**What is left:** one read cleanup. `lib/auth.ts:389 hasRole` at line 399 still checks `profile.user_type`. `app/onboarding/layout.tsx:28` reads metadata. Truth is `users.role`.

> **What to build:** point both to the single `users.role` read. Keep metadata only as logged fallback. No screen change.

**Depth:** three layers: client, guard, data. Small files, wide blast radius. Wrong branch looks like broken product.

**Deps:** needs `users.role`. Blocks onboarding and dashboards.

---

## F7. Guards • MVP 10 • Size 5 • Done 85

**Goal:** front door on every hit with no dead state. Guest pages push signed users out. Locked pages push strangers to login. Unconfirmed push to success. Missing rows push to onboarding. Files `proxy.ts:5` plus `middleware.ts:10-142`. Shell notes in `app/(auth)/layout.tsx`.

**What is done:** all four branches work in code today.

**What is left:** proof per branch only. No logic change.

> **What to build:** one run per branch with redirect assert. Guest run, stranger run, unconfirmed run, missing row run.

**Depth:** guard plus data reads. One file, wide reach. Review with row checks together.

**Deps:** needs session plus role plus `agents` and `owners` row checks. Blocks all locked routes.

---

## F8. Handoff • MVP 10 supply • Size 8 • Shell done

**Goal:** new owner or agent reaches a start step. Seeker skips. Guard points to `/onboarding`. Layout `app/onboarding/layout.tsx:28-48` picks the role form. Full save is a separate epic, not scored here.

**What is done:** rule works. Shell works. Role forms exist in `components/onboarding`.

**What is left:** none in auth. Intentional per Head: `app/onboarding/page.tsx` null is on purpose because layout renders. Scored neutral.

> **What to build:** nothing in this doc. Proof is missing row lands on role start, present row passes through.

**Depth:** two layers: screen, guard. Depth lives in the next epic.

**Deps:** needs guard plus row check. Blocks first listing for supply roles.

---

## F9. Invite setup • MVP 7 • Size 3 • Done 80

**Goal:** invited sub admin opens mail link, sets secret, activates once. Page `setup-password/page` plus client. Redirect `/admin/setup-password` to `/setup-password` in `next.config.mjs:47`.

**What is done:** form works. Redirect works.

**What is left:** expiry plus single use check missing. Old or reused links need clear text.

> **What to build:** in `SetupPasswordClient.tsx` add expiry check and one use guard. Copy for expired versus used versus bad link. Small diff.

**Depth:** three layers: UI, client, data. Team only, low blast radius.

**Deps:** needs invite record plus session. Blocks team scale only.

---

## F10. Growth attach • MVP 4 • Size 5 • Done 75

**Goal:** waitlist persona and referral code travel with signup without blocking it unless policy says stop. APIs `sync-waitlist-context:33` and `attribute-referral:58`. Libs `waitlist.ts` plus `referral-system.ts`.

**What is done:** attach paths work. Persona mapping works. Referral save works.

**What is left:** fail closed branch missing. If growth lookup fails, current path can still make a stripped account with no context.

> **What to build:** in register flow, if growth GET fails, show growth check failed on the form and do not call signup. Retry once, then stop. Same rule as F1, CTO C-04. Copy plus one branch.

**Depth:** three layers: client, API, data. Contained, but silent drop corrupts rewards later.

**Deps:** needs waitlist tables. Blocks rewards only. Never blocks register per policy.

---

# Part D. Rank sheets

### Screens

| Route | Status | Done |
|:---|:---:|:---:|
| `/register` | Done | 90 |
| `/login` | Done | 90 |
| `/verify` | Partial | 70 |
| `/success` | Done | 90 |
| `/forgot-password` | Done | 85 |
| `/otp` | Done | 85 |
| `/reset-password` | Done | 85 |
| `/setup-password` | Partial | 80 |
| `/onboarding` | Intentional | NA |
| `/profile/change-password` | Partial | 20 |

### APIs

| API | Status | Done |
|:---|:---:|:---:|
| `POST /api/auth/signup` | Done | 90 |
| `GET /api/auth/signup` | Done | 85 |
| `POST /api/auth/forgot-password` | Done | 85 |
| `POST /api/auth/verify-reset-otp` | Done | 85 |
| `POST /api/auth/password-changed` | Partial | 75 |
| `POST /api/auth/sync-waitlist-context` | Partial | 75 |
| `POST /api/auth/attribute-referral` | Partial | 75 |

---

# Part E. Overall

| Card | MVP | Size | Done |
|:---|:---:|:---:|:---:|
| F1 Register | 10 | 5 | 90 |
| F2 Login | 10 | 5 | 85 |
| F3 Verify | 10 | 8 | 70 |
| F4 Recovery | 9 | 8 | 80 |
| F5 Change | 6 | 3 | 20 |
| F6 Routing | 10 | 5 | 75 |
| F7 Guards | 10 | 5 | 85 |
| F8 Handoff | 10 supply | 8 | Shell |
| F9 Invite | 7 | 3 | 80 |
| F10 Growth | 4 | 5 | 75 |

> **Overall: MVP need 10. Batch size 13 for left work with review. Done 78 of 100.**
>
> **Why 78: core register, login, recovery, and guards work. The 22 left is proof runs, one role read, one settings wiring, growth copy, key split per `R-01`, and one select fix.**
>
> **Order: guards plus role, then register plus verify, then recovery, then growth copy, then polish.**
>
> **Agree in meeting: scales for later docs, Intentional tags stay, left batch is 13 with proof apart, next is owner onboarding in this exact style.**

*End. Next: owner onboarding sizing.*

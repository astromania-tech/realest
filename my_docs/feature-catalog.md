# RealEST Feature Catalog: Top Features and Sub Features

> Head of Engineering recommendation. Defines what the top features are, what sits under each, and where tasks are already defined. The PM owns Jira organization and moves.

| | |
|---|---|
| **Date** | 12 September 2026 |
| **Owner** | Head of Engineering |
| **Inputs** | User journeys, delivery directive, auth and onboarding sizing docs, schema as truth |
| **Rule** | Only auth and onboarding have tasks defined, because only those two are sized. Other tops carry features plus sub features. Tasks follow once each top is sized. Every top below ends with a Grounded in line naming the exact code that proves it. Code is the final source of truth. |

---

## Contents

* [1. Authentication and Access](#1-authentication-and-access)
* [2. Supply Onboarding](#2-supply-onboarding)
* [3. Listing Create, One Path](#3-listing-create-one-path)
* [4. Trust and Verification](#4-trust-and-verification)
* [5. Seeker and Inquiries](#5-seeker-and-inquiries)
* [6. Admin Ops](#6-admin-ops)
* [7. Comms and Notifications](#7-comms-and-notifications)
* [8. Monetization, After Live](#8-monetization-after-live)
* [9. Growth and Launch](#9-growth-and-launch)

---

## 1. Authentication and Access

**Description:** Any role can make an account, prove the mail address, sign in, recover access, and land on the right home with no dead state. This is the front door. Nothing above it runs without it. Detail sizing in `my_docs/auth-backlog-sizing.md`. MVP need 10. Done 78 of 100.

### Sub features and defined tasks

* **Registration.** New person picks user, owner, or agent and gets a verify mail. Tasks: fail closed branch on waitlist lookup in `RegisterClient.tsx` after line 87, stop signup and show an error instead of a stripped account. CTO C-04.
* **Login.** Returning person signs in and lands home, signs out safe. Tasks: point `hasRole` and onboarding layout at the single `users.role` read.
* **Email verification.** Mail link proves ownership, then routing starts. Unconfirmed users go to `/success`. Tasks: proof runs only, one per link type plus gate assert. Comment block at `VerifyClient.tsx:136` is intentional.
* **Password recovery.** Forgot to code to new secret to done mail. Tasks: expiry copy on OTP screen, select fix to `full_name` only in `password-changed`, end to end run plus expired code run.
* **Authed password change.** Signed in person changes a secret from settings. Tasks: wire `updateUser()` call with success and error states. Shell only today.
* **Role resolve and routing.** Each role lands home and stays out of wrong areas. Tasks: same single role read as login. Dead `hasRole` removed or fixed.
* **Guards and middleware.** Front door rules on every hit. Tasks: branch proof only, one run per branch.
* **Onboarding handoff.** New owner or agent reaches a start step. Seeker skips. Tasks: proof only. Null page is intentional.
* **Admin invite setup.** Invited sub admin sets a secret from a mail link once. Tasks: expiry plus single use check with clear copy.
* **Growth attach.** Waitlist persona and referral code travel with signup without blocking it. Tasks: fail closed branch same as registration. CTO C-04.

---

## 2. Supply Onboarding

**Description:** A new agent or owner finishes a start form exactly once, gets exactly one row with verified false, and reaches their dashboard. Seeker skips this top. Detail sizing in `my_docs/onboarding-backlog-sizing.md`. MVP need 10 for supply. Done 60 of 100.

**Grounded in:** `app/onboarding/layout.tsx`, `components/onboarding/AgentOnboarding.tsx`, `components/onboarding/OwnerOnboarding.tsx`, `lib/hooks/useOnboarding.ts`, `POST /api/email/welcome`. All files verified present.

### Sub features

Tasks open until this top is presented for sizing sign off. Directional build notes live in the sizing doc, not repeated here.

* **Handoff and role read.** Guard sends missing row owners and agents to the role start, others pass through.
* **Agent form and save.** Four steps with validation, one agent row, welcome mail, land on agent home.
* **Owner form and save.** Four steps with validation, one owner row, welcome mail, land on owner home.
* **Location handling.** Operating place capture. Saved store awaits PM decision. Directory derives from listings until then.
* **License and docs evidence.** License paper lands in KYC records so the verify queue can open proof.
* **Submit safety and welcome.** Exactly one row per person, clear errors, welcome mail, dashboard landing.

**Grounded in:** `app/onboarding/layout.tsx:12-68`, `lib/hooks/useOnboarding.ts:186-280` submit, `agents` and `owners` tables with `profile_id` unique plus `verified` false defaults. Verified by read.

---

## 3. Listing Create, One Path

**Description:** Owners and agents use one wizard to draft, pin, photograph, attach papers, submit, and edit their homes. Submit enters review exactly once. Not yet sized. Tasks open.

### Sub features

* **One form and draft.** Canonical wizard, draft persist and resume, duplicate path redirected.
* **Photos and media.** Upload, featured flag, delete, card safe payloads.
* **Geo pin required.** Pin capture on create, blank never becomes zero, review confirms.
* **Papers attach.** Listing documents after the listing exists, required set per listing type.
* **Submit and edit.** Server submit action, single state transition, owners and agents edit only their own eligible rows.

**Grounded in:** wizard `app/(dashboard)/owner/listings/new` with type, details, location, media, documents, review steps. Forms `components/forms/ListPropertyForm.tsx` and `components/agent/PropertyForm.tsx`. APIs `app/api/dashboard/listings/route.ts`, `app/api/dashboard/listings/[id]` with documents, media, duplicate-check, renew, plus `app/api/properties` with explore and owner. Media and docs viewers `components/property/PropertyGallery.tsx` and `PropertyDocuments.tsx`. All files verified present. Duplicate wizard paths confirmed in code, which is why one path is a sub feature.

---

## 4. Trust and Verification

**Description:** Machine evidence plus a human stamp produce live plus verified. Machine never publishes alone. Queues read one state. Not yet sized. Tasks open.

### Sub features

* **Machine checks.** Duplicate run and save, fraud run and save, quality score display.
* **Validator review.** Submission review, ownership docs check, GPS confirm, online inspection, report save, status write, approve or reject, status publish.
* **Review workflow and vetting.** One queue state, vetting approval sets live plus verified together, search and detail share one visibility rule.
* **Field ops, later.** Assignments, GPS check in and out, ground evidence upload. Only if PM confirms the role exists.

**Grounded in:** job engine `lib/validation/validation-job-worker.ts` plus `ml-validation.ts`, `ocr.ts`, `validation-assets.ts`. Admin APIs `app/api/admin/validation` with jobs, ml, vetting, duplicates, image, document, cac-search. Admin pages `app/(dashboard)/admin/validation` with ml, vetting, duplicates. Queue tables `property_validation_jobs` plus status fields on `properties`. No separate ML service exists. Heuristics run in `lib`. All files verified present.

---

## 5. Seeker and Inquiries

**Description:** A seeker finds live pins, opens one, enquires, and saves homes when signed in. Owners and agents each see their own inbox. Not yet sized. Tasks open.

### Sub features

* **Search and filter.** Live plus verified predicate, card payloads, indexed.
* **Details and save.** Detail page plus saved homes for signed seekers.
* **Inquiry loop.** Create addressed to the right lister, inbox per role, reply and close, guest mail path kept.
* **Dashboards read only.** Overview counts from real rows, no mock numbers.

**Grounded in:** public pages `app/(public)` with search, buy, rent, sell, agents, events, property, listing. Search API `app/api/search/properties`. Inquiry APIs `app/api/inquiries` with guest, `[id]`, owner inbox `app/api/dashboard/owner/inquiries/[id]` with respond and close. Contact form `components/property/ContactOwner.tsx`. Saved homes `app/api/saved-properties`. Featured lists `components/property/FeaturedProperties.tsx`. All files verified present. Known gap carried from the route audit: logged in inquiry save copies `property.owner_id` into `inquiries.owner_id` though the two point at different tables, and no `agent_id` column exists for agent homes.

---

## 6. Admin Ops

**Description:** Admins see pending people and listings, decide with evidence, and every high trust action writes audit. Not yet sized. Tasks open.

### Sub features

* **Queues on one state.** Pending agents with paper, ML queue from job state, vetting queue from pending vetting.
* **People management.** Users, owners, and agents from real rows. Suspend through `is_active` with audit note.
* **Reports and audit.** Aggregates in SQL. Audit records actor plus previous plus next plus notes.
* **Content, support, settings, sub-admins.** CMS pages, support inbox with thread view, platform settings, sub-admin invites. Present in code and owned by this top.

**Grounded in:** admin pages `app/(dashboard)/admin` with agents, users, validation, emails, cms, content, settings, support, subadmins, analytics. Admin APIs `app/api/admin` with users, subadmins, verify-agent, properties, duplicates, validation, waitlist, emails, analytics, reports. Audit helper `lib/audit.ts` writing `admin_audit_log`. All files verified present. Known gap carried from the route audit: suspend route writes to `admin_actions` which has no table, truth is `admin_audit_log`.

---

## 7. Comms and Notifications

**Description:** The right mail or note fires on inquiry, decision, and status change. Nothing drops in silence. Not yet sized. Tasks open.

### Sub features

* **Inquiry mails.** Create mail to the lister, response mail to the seeker.
* **Status mails.** Live, rejected, and vetting appointment mails.
* **Activity history, later.** Read only feed after the pass path is green.

**Grounded in:** mail core `lib/emailService.ts` plus `lib/emailBulkSender.ts`, templates in `emails/templates` across platform, listing, engagement, financial, marketing, security. Campaign APIs `app/api/admin/emails` with campaigns, audiences, render, send-test. In-app notes in `app/api/notifications` plus `notifications` table. Guest inquiry mail path in `app/api/inquiries/guest/route.ts:60-96` already splits owner versus agent contact. All files verified present.

---

## 8. Monetization, After Live

**Description:** Charge only after a listing can go live and the fee rule exists. Nothing here blocks MVP. Not yet sized. Tasks open.

### Sub features

* **Gateway setup.** Provider choice plus credentials plus request validation. Zero code today. No provider string exists anywhere in `lib` or `app/api`. This sub feature is not started.
* **Listing payment.** Initiate on an eligible listing, confirm, receipt.
* **Flow hardening.** Test path plus failure fixes, after the pass path is green.

**Grounded in:** `payments` table with user, property, amount, type, status. Billing and premium pages under `app/(dashboard)/owner`. First listing waiver at `app/api/rewards/redeem-first-listing-waiver`. No gateway client, no webhook, no receipt sender found in code. That absence is why this top sits after live.

---

## 9. Growth and Launch

**Description:** Waitlist, referrals, rewards, polls, and campaigns that fill the top of the funnel before and after launch. Found in code during the grounding pass. It sat in no top, so it gets its own. Not yet sized. Tasks open.

### Sub features

* **Waitlist join and manage.** Public join pages plus admin waitlist desk with mail actions.
* **Referral invite and attribution.** Invite links, resolve, my stats, signup attribution.
* **Rewards and waiver.** Engine plus entitlements plus first listing waiver redeem.
* **Polls and city votes.** Catalog, submit, city poll, submission receipt, admin poll analytics.
* **Campaigns and audiences.** Campaign builder, audience segments, render preview, send test, audience sync webhook.

**Grounded in:** pages `app/(email-links)` with waitlist, refer, poll, early-access, sneak-peek. Waitlist API `app/api/waitlist` plus admin `app/api/admin/waitlist`. Referral APIs `app/api/referral` with invite, me, resolve. Rewards `lib/reward-engine.ts` plus `lib/referral-system.ts` plus `lib/waitlist.ts` plus redeem waiver route. Poll APIs `app/api/poll` with catalog, submit, city, submission. Campaign routes under `app/api/admin/emails`. Tables `waitlist`, `referral_events`, `reward_catalog`, `reward_entitlements`, `reward_redemptions`, `poll_forms`, `poll_questions`, `poll_submissions`, `email_campaigns`. All files verified present.

---

## Coverage note

Tops 1 and 2 carry tasks because sizing is signed off in `my_docs/auth-backlog-sizing.md` and `my_docs/onboarding-backlog-sizing.md`. Tops 3 through 9 carry sub features only. Their tasks land as each sizing doc lands, in build order: listing create, trust and verification, seeker and inquiries, admin ops, comms, monetization, growth and launch.

Grounding result: every sub feature above names its code. Two corrections came out of the pass. Top 8 gateway setup has zero code and is marked not started. Top 9 is new, the waitlist to campaign area existed in code but sat in no top. Two known gaps from the route audit are carried inside tops 5 and 6 so they are not lost: the inquiry owner link clash and the suspend audit table name.

*End. PM owns Jira epics, stories, tasks, and moves from this catalog.*

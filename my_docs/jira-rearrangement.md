# Jira Rearrangement: Clean Board in Build Order

> Docs only. No code. No tickets are deleted. Every old ID lands somewhere: move, merge, or later.

| | |
|---|---|
| **Date** | 12 September 2026 |
| **Owner** | Head of Engineering |
| **Inputs** | `rmb-issues.json` 85 issues, Confluence journeys, CTO handbook, delivery directive, auth and onboarding sizing docs |
| **Today** | 10 epics, 26 stories, 39 tasks, 10 sub-tasks. All 85 To Do. 52 of 85 have empty descriptions. |
| **Target** | 8 epics in build order. Stories for user outcomes. Tasks and sub-tasks for build steps. Zero dupes. |

---

## Contents

* [Part A. How Jira levels work](#part-a-how-jira-levels-work)
* [Part B. What is wrong today](#part-b-what-is-wrong-today)
* [Part C. Target board in build order](#part-c-target-board-in-build-order)
* [Part D. Move merge later map for all 85](#part-d-move-merge-later-map-for-all-85)
* [Part E. Rules to keep it clean](#part-e-rules-to-keep-it-clean)

---

# Part A. How Jira levels work

Four levels only. Each has one job.

## Epic

A big outcome that spans roles and takes many tickets. Example: Account and Access. Rule: one epic per stage of the delivery order, not per team. Our board gets 8 epics. An epic is done when its stories are done and the path is watchable end to end.

## Story

One user visible outcome inside an epic. Written as: as a role, I want X, so that Y. Example: as an agent, I want to log in and land on my dashboard. Rule: a story must be demoable by a non team person. If it cannot be watched, it is not a story yet, it is a task.

## Task

One build step that is not user visible on its own. Example: point onboarding layout at `users.role`. Rule: every task belongs to exactly one story. A task with no parent story gets moved or closed.

## Sub-task

A checklist item inside a single story or task that one person finishes in one sitting. Example: add expiry copy to OTP screen. Rule: sub-tasks never span stories. If it spans two stories, split it.

## How they stack

Epic holds stories. Stories hold tasks. Tasks hold sub-tasks. Never skip a level. Never put the same work in two places. That is the whole system.

---

# Part B. What is wrong today

Seven problems, all verified in `rmb-issues.json`.

## B1. Stories and tasks are mixed with no rule

`RMB-80` PROPERTY FORM is a Task but holds 3 sub-tasks `RMB-81, RMB-82, RMB-83` and behaves like a story. `RMB-3` AGENT REGISTRATION is a Story with 4 sub-tasks. Same shape, different levels. The meeting cannot tell what is demoable.

## B2. Same work lives in two places

* `RMB-59` and `RMB-69` share the name Property Listing Mangement, one under owner, one under admin. Both spell management wrong.
* `RMB-8` field defect photos under on-site verification versus `RMB-76` upload image under listing. Same photos, two homes.
* `RMB-54` versus `RMB-63` are both Notifications with empty descriptions, one under user, one under owner.
* `RMB-55` versus `RMB-64` are both Activity History with empty descriptions.
* `RMB-1` epic and `RMB-2` story share the name AGENT USER MANAGEMENT, but `RMB-2` text describes a field surveyor mobile workspace, a different product from agent accounts.
* Doc upload appears three times: `RMB-61` owner, `RMB-35` validator, `RMB-41` upload status.

## B3. Items sit under the wrong parent

* `RMB-6` forgot and reset password sits under agent management, but recovery is shared auth for all roles. It belongs with `RMB-78`.
* `RMB-2` field mobile workspace sits under agent accounts, but it is field verification. It belongs with on-site work or its own later epic.
* `RMB-10` market intelligence, `RMB-12` occupancy, `RMB-14` zoning sit under on-site verification, but the delivery directive marks all three not in first MVP.
* `RMB-4` agent login sits under agent accounts while `RMB-49` registration and login sits under `RMB-78`. Same outcome, two homes.

## B4. Epic text describes the wrong thing

`RMB-78` is named AUTHENTICATION and ONBOARDING but its objective says create the Admin, user, and Owner dashboards. A reader cannot trust epic text.

## B5. Most tickets are not sprint ready

52 of 85 have empty descriptions. Per CTO rule a ticket with no description plus acceptance is not sprint ready. Examples: `RMB-59`, `RMB-76`, `RMB-54`, `RMB-63`, `RMB-55`, `RMB-64`, `RMB-49`.

## B6. One orphan with no parent

`RMB-85` PROPERTY VERIFICATION FEATURE is a task with no parent epic.

## B7. Names have typos that break search

AGENT USER MANGEMENT `RMB-1`, Listing Mangement `RMB-59` and `RMB-69`, Intergration `RMB-21` and `RMB-22`, Admn `RMB-65`, REST for RESET `RMB-6`. Search for management misses half the board.

---

# Part C. Target board in build order

Order follows the delivery directive: account, onboarding, one listing path, machine checks, admin review, seeker, admin ops, comms, pay last. MVP need and size reuse our sizing scales. Done pct reuses the feature audit where a sizing doc does not exist yet.

## E1. Account and Access • MVP 10 • Size 13 • Done 78

Goal: any role can register, verify mail, log in, recover access, and land home. Sizing doc `my_docs/auth-backlog-sizing.md` is the detail.

Stories and build steps. Full task detail lives in the auth sizing doc. Summary here:

* S1 Register and verify. A new person picks a role, makes an account, and proves the mail address. To build: stop signup with a clear error when the waitlist lookup fails instead of making an account with no tag. Prove both mail link types land and route. Read the role once from `users.role`.
* S2 Login for all roles plus admin login. A returning person signs in and lands on the right home. To build: sign in as each role and prove each lands home. Prove non admins cannot open admin pages.
* S3 Recovery and authed change. A locked person recovers by code and sets a new secret. A signed in person changes a secret from settings. To build: add code expiry text and a retry limit note. Fix the done mail to ask `full_name` only. Wire the settings screen to the real update call.
* S4 Guards and routing. Every hit lands somewhere valid, never a dead page. To build: prove each guard branch redirects right. Keep mail metadata only as a logged fallback behind `users.role`.
* S5 Growth attach without blocking. Waitlist persona and referral code travel with signup. To build: same stop on error branch as S1 for both lookups, so a failed lookup never makes a stripped account.

## E2. Supply Onboarding • MVP 10 • Size 13 • Done 60

Goal: agent and owner each finish a start form once, get exactly one row with verified false, and reach their dashboard. Sizing doc `my_docs/onboarding-backlog-sizing.md` is the detail.

Stories and build steps. Full task detail lives in the onboarding sizing doc. Summary here:

* S1 Handoff. A signed owner or agent with no row lands on the role start. Anyone with a row passes to their dashboard. To build: read the role once from `users.role` in the layout instead of mail metadata.
* S2 Agent onboarding save. An agent finishes 4 steps and gets exactly one row with verified false, then lands on the agent home. To build: add a server route that owns the write, enforces license uniqueness with a friendly duplicate message, and always writes verified false. Remove the direct browser insert. No visual change.
* S3 Owner onboarding save. An owner finishes 4 steps and gets exactly one row with verified false, then lands on the owner home. To build: same server pattern as S2 with a friendly already submitted message on conflict.
* S4 License paper to KYC. An agent uploads a license file at signup and an admin can open it from the verify queue. To build: add a file step that writes a KYC record with the file attached, and point the admin queue at verified false plus KYC paper.
* S5 Location decision. Operating place is captured and saved somewhere named. To build: PM names the store first, then wire save once. Until then the directory derives from listings.

Note: no step restyle until Launchpad per CTO freeze. Wiring only.

## E3. Listing Create, One Path • MVP 10 • Size 21 • Done 55

Goal: one wizard for owners and agents. Draft saves. Pin plus photos plus papers attach. Submit enters review exactly once. Kills the wizard in wizard at `owner/listings/new/details` versus embedded full form.

Stories and build steps:

* S1 One form and draft. Owners and agents use one wizard. A draft saves and resumes after refresh. To build: pick the canonical wizard, redirect the losing path to it, persist each step.
* S2 Photos and media. A listing carries photos with one featured image. To build: upload, set featured, delete, and list payloads that exclude document URLs and owner private data.
* S3 Geo pin required. Every submitted listing carries a real captured pin. To build: capture the pin on create, reject blank coordinates instead of saving zero, confirm the pin at review.
* S4 Papers attach. Listing documents attach after the listing exists, with a required set per listing type. To build: upload tied to the listing id with ownership checks.
* S5 Submit and edit. One submit action moves a listing into review exactly once. To build: server owned submit with a single state change, and edit limited to the owning lister.

## E4. Trust and Verification • MVP 10 • Size 21 • Done 50

Goal: machine evidence plus human stamp produce live plus verified, never machine alone. Queues read one state.

Stories and build steps:

* S1 Machine checks. Every submission gets duplicate, fraud, and quality evidence saved against it. The machine flags but never publishes. To build: run each check on submit, save results to the job record, show outcomes on the dashboard.
* S2 Validator review. An admin opens a submission with its papers, pin, and machine evidence, then approves or rejects with a saved report and a published status. To build: review screen per check, GPS confirm step, online inspection step, report save, status write, publish.
* S3 Review workflow and vetting. All queues read one shared state. A vetting approval makes live plus verified in one atomic write, and search plus detail enforce the same visibility rule. To build: unify queue queries, make approval atomic, share one predicate.
* S4 Field ops, later. Only if PM confirms the role exists. A field officer receives assignments, checks in by GPS, and uploads ground evidence. To build: assignments, check in and out, evidence upload tied to the vetting task.

## E5. Seeker and Inquiries • MVP 9 • Size 13 • Done 65

Goal: seeker finds live pins, opens one, enquires, saves if signed in. Owner and agent each see their own inbox.

Stories and build steps:

* S1 Search and filter. A seeker finds live verified pins with filters that match the listing data. To build: enforce the live plus verified rule in search, return card safe payloads, index the filter columns.
* S2 Details and save. A seeker opens one home and saves it when signed in. To build: detail page on the same visibility rule as search, plus saved homes.
* S3 Inquiry loop. A signed seeker messages the lister, each side sees one inbox, both can reply and close, guests reach the lister by mail. To build: create addressed to the right owner or agent record, inbox per role, reply and close actions, keep the guest mail path.
* S4 Dashboards read only. Overview counts come from real rows with no mock numbers. To build: replace placeholders with live counts.

## E6. Admin Ops • MVP 8 • Size 13 • Done 60

Goal: admin sees pending people and listings, decides with evidence, every high trust action writes audit.

Stories and build steps:

* S1 Queues on one state. An admin sees pending agents with their papers, machine cases from job state, and vetting cases from pending vetting, all reading the same state the APIs write. To build: rewrite each queue query against the canonical fields plus KYC paper.
* S2 People management. An admin browses real users, owners, and agents, and suspends through the active flag with an audit note. To build: lists from real rows, suspend writes `is_active` plus an audit record with actor, previous, next, and notes.
* S3 Reports and audit. Counts and funnels come from the database, not full table downloads. To build: aggregate queries in SQL with row caps.

## E7. Comms and Notifications • MVP 6 • Size 8 • Done 45

Goal: the right mail or note fires on inquiry, decision, and status change. No silent drops.

Stories and build steps:

* S1 Inquiry mails. A new inquiry mails the lister, a response mails the seeker. To build: send on create and on response with the listing reference inside.
* S2 Status mails. Live, rejected, and vetting appointment decisions mail the lister with the reason. To build: send on each status write.
* S3 Activity history, later. A read only feed after the pass path is green. To build: feed from existing rows, no new tracking.

## E8. Monetization, After Live • MVP 3 • Size 13 • Done 30

Goal: charge only after a listing can go live and the fee rule exists. Nothing here blocks MVP.

Stories and build steps stay in this order: research a provider, configure credentials, validate requests, test the flow, fix integration issues, integrate the gateway, initiate payment on an eligible listing, confirm payment, generate the receipt.

## Later, Not in First MVP

One holding epic so nothing is lost and nothing clutters the pass path: market intel, property risk, occupancy, physical access map, zoning, phone verify unless PM makes it a gate, plus the field mobile app slice if PM wants it at all.

---

# Part D. Move merge later map for all 85

Rule: move keeps the ID and changes parent. Merge closes one dup into the keeper and links it. Later parks out of MVP scope without deleting.

## D1. Into E1 Account and Access

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-49` | Registration and Login | Move | E1 S1, needs description plus acceptance |
| `RMB-4` | AGENT LOGIN | Move | E1 S2 |
| `RMB-6` | FORGOT AND REST PASSWORD | Move from RMB-1 | E1 S3, fix name to RESET |
| `RMB-65` | Admn Login and authentication | Move | E1 S2, fix name to Admin |
| `RMB-72` | Admin Profile and Access Management | Split | Access part to E1 S4, people part to E6 S2 |
| `RMB-3` account part | AGENT REGISTRATION | Split | Account half to E1 S1, form half stays E2 S2 |
| `RMB-42` | Create Agent Registration UI | Move from RMB-3 | E1 S1 UI step |
| `RMB-43` | Design Registration Form | Move from RMB-3 | E1 S1 UI step |
| `RMB-56` account part | Owner registration and login | Split | Account half to E1 S1 |

## D2. Into E2 Supply Onboarding

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-3` form part | AGENT REGISTRATION | Split | E2 S2, add acceptance |
| `RMB-5` | AGENT PROFILE MANAGEMENT | Move | E2 S2 edit rules plus E5 S4 view, split and link |
| `RMB-44` | Validate Required Files | Move from RMB-3 | E2 S4, license paper step |
| `RMB-45` | Verify Phone Number | Move from RMB-3 | E2 S2 only if PM makes phone a gate, else Later |
| `RMB-56` form part | Owner registration and login | Split | E2 S3 |
| `RMB-58` | Owner Profile management | Move | E2 S3 |
| `RMB-51` form part | User Profile management | Split | Edit rules to E2, view to E5 S4 |

## D3. Into E3 Listing Create

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-77` | LISTING FORM PIPELINE | Move | E3 S1 canonical path |
| `RMB-80` | PROPERTY FORM | Convert Task to Story | E3 S1, keeps `RMB-81, RMB-82, RMB-83` as sub-tasks |
| `RMB-81` | FILL INFORMATION | Keep | Sub-task of E3 S1 |
| `RMB-82` | UPLOAD IMAGE | Keep | Sub-task of E3 S2 |
| `RMB-83` | PROPERTY MAPPING | Keep | Sub-task of E3 S3 |
| `RMB-79` | PROPERTY UPLOAD | Merge | Into E3 S1, close as dup of `RMB-80` path |
| `RMB-75` | GEO-TAGGING FEATURE | Move | E3 S3 |
| `RMB-76` | IMAGE and UPLOAD IMAGE | Move | E3 S2, fix name, keeper with `RMB-8` |
| `RMB-8` | Visual and Media Asset Collection | Move from RMB-7 | E3 S2 listing photos, merged with `RMB-76`. Field defect use parks to Later. |
| `RMB-61` | Document Upload and verification | Move | Split. Listing papers to E3 S4, person papers to E2 S4. |
| `RMB-84` | SECURITY and AMENITIES | Move | E3 S1 details step |
| `RMB-9` | Edit Property listing | Move from RMB-7 | E3 S5 |
| `RMB-28` | Collect property listing Data | Move from RMB-26 | E3 S1 data contract |
| `RMB-59` | Property Listing Mangement, owner | Move | E3 S1 owner side, fix spelling |
| `RMB-60` | Property Information and details | Move | E3 S1 |
| `RMB-62` | Listing Status Management | Move | E3 S5, reads canonical status |

## D4. Into E4 Trust and Verification

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-27` | Run ML fraud detection | Move | E4 S1 |
| `RMB-29` | Generate Listing Quality score | Move | E4 S1 |
| `RMB-30` | Save ML analysing results | Move | E4 S1, fix spelling |
| `RMB-31` | Detect Duplicate property Listings | Move | E4 S1 |
| `RMB-32` | Display verification outcomes in the Dashboard | Move | E4 S1 display |
| `RMB-34` | Review property Submission | Move | E4 S2 |
| `RMB-35` | Verify Ownership Documents | Move | E4 S2, keeper for doc checks |
| `RMB-36` | Confirm GPS geo-tag location | Move | E4 S2, shared with E3 S3, link both |
| `RMB-37` | Conduct online inspection | Move | E4 S2 |
| `RMB-38` | Save verification Report | Move | E4 S2 |
| `RMB-39` | Update verification Status | Move | E4 S2 |
| `RMB-40` | Approve or reject Property | Move | E4 S2 |
| `RMB-41` | Upload verification status | Merge | Into E4 S2 publish step, close as dup |
| `RMB-15` | Property verification review workflow | Move from RMB-7 | E4 S3 |
| `RMB-85` | PROPERTY VERIFICATION FEATURE, orphan | Move | E4 S2, adopt orphan |
| `RMB-2` | AGENT USER MANAGEMENT, field workspace | Move from RMB-1 | E4 S4 later, rename to Field Verification Workspace |

## D5. Into E5 Seeker and Inquiries

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-52` | Property Search and Filtering | Move | E5 S1 |
| `RMB-53` | Property Details | Move | E5 S2 |
| `RMB-50` | User Dashboard Overview | Move | E5 S4 |
| `RMB-51` view part | User Profile management | Split | View to E5 S4 |
| `RMB-57` | Owner dashboard Overview | Split | Counts to E5 S4, listing rows to E3 S1. |
| New S3 | Inquiry loop | New story | No old ID. Old inbox lines split out of `RMB-46` and `RMB-47` scope text. |

## D6. Into E6 Admin Ops

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-66` | Admin Dashboard Overview | Move | E6 S1, counts only after queues have work |
| `RMB-67` | User Management | Move | E6 S2 |
| `RMB-68` | Owner Management | Move | E6 S2 |
| `RMB-69` | Property Listing Mangement, admin | Move | E6 S1, fix spelling, admin side only |
| `RMB-70` | Geo-tagging and verification oversight | Split | Queue view to E6 S1, map view later |
| `RMB-71` | Reports and Activity Monitoring | Move | E6 S3, aggregates in SQL |
| `RMB-72` people part | Admin Profile and Access Management | Split | People half to E6 S2 |

## D7. Into E7 Comms and Notifications

| Old ID | Old name | Action | Lands as |
|---|---|---|---|
| `RMB-54` | Notifications, user | Merge | Keeper E7 S1 with `RMB-63`, close one as dup |
| `RMB-63` | Notifications, owner | Merge | Into keeper E7 S1 |
| `RMB-73` | Notification and Alerts, admin | Move | E7 S1 and S2 |
| `RMB-55` | User Activity History | Merge | Keeper E7 S3 later with `RMB-64` |
| `RMB-64` | Owner Activity History | Merge | Into keeper E7 S3 later |

## D8. Stays in E8 Monetization

`RMB-17`, `RMB-18`, `RMB-19`, `RMB-20`, `RMB-21`, `RMB-22`, `RMB-23`, `RMB-24`, `RMB-25`. No moves. Fix Intergration spelling on `RMB-21` and `RMB-22` during the pass.

## D9. Owner epic remainder and later pile

`RMB-47` epic itself is retired and replaced by E2 S3, E3, E5 S4 slices above. Its children land as: `RMB-56` split E1 plus E2, `RMB-57` counts to E5 S4, `RMB-58` to E2 S3, `RMB-59` to E3 S1, `RMB-60` to E3 S1, `RMB-61` split per the D3 row, `RMB-62` to E3 S5, `RMB-63` merged to E7 S1, `RMB-64` merged to E7 S3 later.

Later pile, one holding epic, nothing deleted: `RMB-10`, `RMB-11`, `RMB-12`, `RMB-13`, `RMB-14`, `RMB-45` unless phone is a gate, field app slice of `RMB-2` if PM wants it at all.

## D10. Old epic shells

`RMB-16` stays as the E8 shell, rename only. `RMB-78` is rewritten with the E1 objective above, since its current text describes dashboards. All other old epics, `RMB-1`, `RMB-7`, `RMB-26`, `RMB-33`, `RMB-46`, `RMB-47`, `RMB-74`, `RMB-48`, retire after their children move. Typo names go with them. Retire means close as done-admin, children live on. Nothing is deleted.

---

# Part E. Rules to keep it clean

## E1. Ready rule

A ticket enters a sprint only with a description, one acceptance line, and a size. `RMB-49` today has no description, so it cannot enter until rewritten as E1 S1. Apply to all 52 empty ones during the move.

## E2. No dup rule

One work, one home. Before making a ticket, search the board for the noun. Listing management, notifications, activity history, and doc upload each get exactly one keeper named in Part D. Link the closed dup, never delete it, so history stays.

## E3. Level rule

Epic per stage in Part C order. Story per watchable outcome. Task per build step under one story. Sub-task per sitting under one task. `RMB-80` becomes a story to hold its three sub-tasks legally. No task holds sub-tasks across stories.

## E4. Order rule

Build E1, then E2, then E3, then E4, then E5, then E6, then E7, then E8. Do not start E8 payments until a listing can go live and the fee rule exists. Do not start field app until queues have work.

## E5. First sprint suggestion

E1 S4 guards plus role read, E1 S1 fail closed copy, E2 S1 layout role read, E3 S1 canonical path pick. Four small items that unblock every role. Sizes 5, 5, 5, 8. All have sizing detail in the auth and onboarding docs.

## E6. Name fixes in the same pass

Fix while moving, no extra tickets: MANGEMENT to MANAGEMENT `RMB-1`, Mangement `RMB-59` and `RMB-69`, Intergration `RMB-21` and `RMB-22`, Admn `RMB-65`, REST to RESET `RMB-6`, analysing to analyzing `RMB-30`.

---

## Appendix

Sources: `rmb-issues.json` 85 issues, `SUMMARY.md`, journeys `54657038` auth, `55017476` agent, `54100012` owner, `54788151` admin, `54100056` trust spine, directive `57475073`, MVP list `57507842`, CTO `47120385`, sizing `my_docs/auth-backlog-sizing.md` and `my_docs/onboarding-backlog-sizing.md`, schema `prisma/schema.prisma`.

Counts check: 10 epics plus 26 stories plus 39 tasks plus 10 sub-tasks equals 85. All 75 children land: 9 stay in E8, 6 pile to Later, 60 land in E1 through E7, including adopted orphan `RMB-85` and converted `RMB-80`. Of the 10 old shells, `RMB-16` stays as E8, `RMB-78` is rewritten as E1, the other 8 retire.

*End. Next: run the moves in Jira in Part C order, then size E3 listing create.*

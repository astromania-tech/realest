# Onboarding Backlog Sizing and Architecture Map

> Docs only. No code. Same design as auth. Code is the final source of truth.

| | |
|---|---|
| **Date** | 12 September 2026 |
| **Owner** | Head of Engineering |
| **Inputs** | Agent journey, owner journey, CTO handbook, risks R-04, live code, schema as truth |
| **Scope** | Onboarding only. Second in the sizing series. Full save is scored here. |
| **Head notes** | `app/onboarding/page.tsx` null is Intentional, layout renders. Dev comments are notes, not bugs. Tests are mentioned but never change points. CTO freeze: no step restyle until Launchpad templates land. |

---

## Contents

* [Part A. Scales](#part-a-scales)
* [Part B. Map](#part-b-map)
* [Part C. Feature cards](#part-c-feature-cards)
  * [F1. Handoff and role read](#f1-handoff-and-role-read--mvp-10--size-3--done-85)
  * [F2. Agent form and save](#f2-agent-form-and-save--mvp-10--size-8--done-65)
  * [F3. Owner form and save](#f3-owner-form-and-save--mvp-10--size-5--done-70)
  * [F4. Location handling](#f4-location-handling--mvp-7--size-3--done-10)
  * [F5. License and docs evidence](#f5-license-and-docs-evidence--mvp-9--size-8--done-30)
  * [F6. Submit safety and welcome](#f6-submit-safety-and-welcome--mvp-7--size-3--done-70)
* [Part D. Rank sheets](#part-d-rank-sheets)
* [Part E. Overall](#part-e-overall)

---

# Part A. Scales

## MVP need, 1 to 10

10 means MVP fails without it. 1 can skip for MVP.

* 10: blocks all supply roles. Handoff, agent save, owner save.
* 9: blocks trust. License paper.
* 7 to 8: blocks quality or team pace. Location at 7, submit safety at 7.
* 4 to 6: manual cover works. None in onboarding core.
* 1 to 3: can skip for MVP. None here.

## Size, 1 2 3 5 8 13 21

Breadth in files and layers.

* 1 to 2: Chore (one file and cleanup).
* 3: minor fix (few files, one layer).
* 5: major fix (screen plus one API).
* 8: Bug fix (screen plus API plus guard or data checks).
* 13: Feature fix (batch with review).
* 21: Feature add (full spine. Never used inside onboarding).

## Done, 0 to 100

Share that works today. 90 is polish left. 70 is one real gap. 10 to 30 is mostly missing. Intentional is neutral.

## Depth, 1 to 6

Layers touched. L1 screens in `components/onboarding`. L2 hook `lib/hooks/useOnboarding.ts`. L3 APIs, note none exists yet for save. L4 guard in `app/onboarding/layout.tsx` plus middleware. L5 data in `profiles`, `agents`, `owners`, `kyc_requests`. L6 mail via welcome API.

## Deps

Needs means what must be up. Blocks means what stops if it fails.

---

# Part B. Map

### Screens

| Route | File |
|---|---|
| `/onboarding` | `app/onboarding/page.tsx`, Intentional null |
| Layout gate | `app/onboarding/layout.tsx:12-68` |
| Agent form | `components/onboarding/AgentOnboarding.tsx`, 811 lines, 4 steps |
| Owner form | `components/onboarding/OwnerOnboarding.tsx`, 700 lines, 4 steps |
| Hook | `lib/hooks/useOnboarding.ts`, 316 lines |

### APIs

| API | File |
|---|---|
| `POST /api/onboarding/agent` | Missing, this is the R-04 gap |
| `POST /api/onboarding/owner` | Missing, same gap |
| `POST /api/email/welcome` | `app/api/email/welcome/route.ts` |

---

# Part C. Feature cards

---

## F1. Handoff and role read • MVP 10 • Size 3 • Done 85

Goal: signed owner or agent with no row lands on the role start. Anyone with a row passes to their dashboard. Stranger to login. File `app/onboarding/layout.tsx:12-68`.

What is done: session check works. Missing row checks on `agents` and `owners` by `profile_id` work. Redirects to `/agent`, `/owner`, `/admin`, `/profile` work. Null page is Intentional because layout renders the form.

What is left: layout line 28 reads role from mail metadata `app_metadata.role` or `user_metadata.user_type` instead of `users.role`. If metadata is missing or stale, a real owner bounces to login though the account exists.

What to build: point layout at the single `users.role` read. Keep metadata only as logged fallback. No UI change. No step restyle per CTO freeze.

Depth: two layers: guard plus data. Small file, every supply user passes it.

Deps: needs session plus `users.role`. Blocks both forms below.

---

## F2. Agent form and save • MVP 10 • Size 8 • Done 65

Goal: agent finishes 4 steps, basic plus professional plus photo and bio plus review, gets exactly one row with verified false, then lands on the agent home. Files `AgentOnboarding.tsx` plus hook lines 186-229.

What is done: steps render with progress. Location search UI works. Specialization toggle works. Terms gate works. Step 1 needs name, mail, phone. Steps 2 and 4 need license, agency, specs, terms. Profile upsert works. Agent insert with `verified: false` works functionally. Welcome mail fires. Redirect after 2 seconds works.

What is left: save runs from the browser straight into `agents`. It works but breaks the trust boundary. This is CTO `R-04`. There is no `POST /api/onboarding/agent` to own the write, enforce license unique, and force `verified: false` on the server. Double submit can hit a raw 409 with no friendly text. UX restyle is frozen until Launchpad, so wiring only.

What to build: add `POST /api/onboarding/agent` that upserts `profiles` and inserts `agents` with the session id, returns 409 on duplicate license or a profile id that is not the session user. Point the hook at it. Remove browser insert. Map 409 to friendly copy. No visual change.

Depth: four layers: screen, hook, data, mail. Highest risk is the write layer, not the steps.

Deps: needs session plus `users.role` plus F1. Blocks agent dashboard, first listing, and the verify queue.

---

## F3. Owner form and save • MVP 10 • Size 5 • Done 70

Goal: owner finishes 4 steps, basic plus company details plus photo and bio plus review, gets exactly one row with verified false, then lands on the owner home. Files `OwnerOnboarding.tsx` plus hook lines 230-246.

What is done: steps render. Step 2 needs company name. Profile upsert works. Owner insert with `verified: false` works functionally. Welcome and redirect work.

What is left: same browser write layer issue as F2, smaller blast radius because no license unique rule. No duplicate guard, so double submit can hit a raw 409.

What to build: same server pattern, `POST /api/onboarding/owner` or one route with type. Hook calls it. Friendly already submitted copy on conflict. No visual change.

Depth: three layers: screen, hook, data, plus mail fire. Simpler than agent.

Deps: needs session plus `users.role` plus F1. Blocks owner dashboard and the listing wizard.

---

## F4. Location handling • MVP 7 • Size 3 • Done 10

Goal: capture operating location to power the agent directory and later geo. Both forms show search, popular places, and a review echo of location.

What is done: search UI plus popular list plus review line `formData.location || "Not specified"` in both forms. That is display only.

What is left: `handleSubmit` lines 195-246 never save `location` anywhere. It is collected then dropped. Schema has no state on `profiles` or `agents`. Truth for place today is `properties.state` on listings. So the directory state gap persists.

What to build: short term keep the field and derive the directory from listings. Do not invent a column. Ask PM to name the store, bio prefix, new column, or listings only, then wire save once. Until then stop promising a saved location in copy or keep the field visibly optional.

Depth: two layers: screen plus decision. No data change until PM names it.

Deps: needs PM decision. Blocks directory filter quality, nothing else for MVP pass.

---

## F5. License and docs evidence • MVP 9 • Size 8 • Done 30

Goal: agent proves license at signup. Admin sees the paper in the verify queue. Without paper the queue is names only.

What is done: license number plus agency plus specs are collected, validated, and saved to `license_number`. That is text only.

What is left: neither form uploads a license file. Admin queue expects `license_certificate_url` which has no column in `agents`. That column was never truth. Paper truth is `kyc_requests.documents` JSON. So today an admin cannot open proof from the queue.

What to build: add a license file step that writes a `kyc_requests` row with `user_id`, `user_type` agent, `documents` JSON, and `submitted_at`, through the F2 server route. Point the admin queue at verified false plus KYC docs. Do not add an `agents` column. Schema stays truth.

Depth: four layers: screen, hook, API, data. Crosses into the verify queue, so review with admin owners.

Deps: needs F2 server route. Blocks trusted verification. Text license without paper keeps supply unverified.

---

## F6. Submit safety and welcome • MVP 7 • Size 3 • Done 70

Goal: exactly one row per person, clear errors, welcome mail, land on dashboard.

What is done: step validation gates next and submit. Error state shows. Success flag shows. Redirect fires after 2 seconds. Welcome mail fires without blocking completion, with a console warn on fail.

What is left: double click can double submit because the button state is the only guard and the insert has no friendly conflict path. Profile upsert is safe to repeat. Agent and owner inserts are not. Welcome fail is silent by design, confirm that policy stands for MVP.

What to build: keep the button disabled while loading, make the server route upsert by `profile_id` with conflict return, map conflicts to already submitted, dashboard link copy. Small diff.

Depth: two layers: hook plus API. Local and safe.

Deps: needs F2 and F3 routes. Blocks clean retry only.

---

# Part D. Rank sheets

### Screens and hook

| Item | Status | Done |
|:---|:---:|:---:|
| `/onboarding` page null | Intentional | NA |
| Layout gate | Partial | 80 |
| Agent form 4 steps | Partial | 65 |
| Owner form 4 steps | Partial | 70 |
| `useOnboarding` hook | Partial | 65 |
| Location UI display | Done display | 100 display, 10 saved |
| Review step | Done | 85 |

### APIs

| API | Status | Done |
|:---|:---:|:---:|
| `POST /api/onboarding/agent` | Missing | 0 |
| `POST /api/onboarding/owner` | Missing | 0 |
| `POST /api/email/welcome` | Done | 85 |

### Data writes today, browser path

| Write | Status | Done |
|:---|:---:|:---:|
| Profile upsert | Done via browser | 90, move to server |
| Agent insert verified false | Done via browser | 80, move to server |
| Owner insert verified false | Done via browser | 85, move to server |
| Location save | Missing | 10 |
| License file to KYC | Missing | 0 |

---

# Part E. Overall

| Card | MVP | Size | Done |
|:---|:---:|:---:|:---:|
| F1 Handoff | 10 | 3 | 85 |
| F2 Agent save | 10 | 8 | 65 |
| F3 Owner save | 10 | 5 | 70 |
| F4 Location | 7 | 3 | 10 |
| F5 License docs | 9 | 8 | 30 |
| F6 Submit safety | 7 | 3 | 70 |

## MVP Status Summary

Overall: MVP need 10 for supply. Batch size is 8 for the remaining work, including review. Current progress: 55 of 100 completed.

Why progress is at 55%: screens render and the browser path saves today, so the flow looks green in a demo. The 45 gap is the trust layer. Server owned writes, license unique, KYC paper, location decision, and friendly conflicts. That is the difference between a demo pass and a supply path that cannot be forged.

## Recommended order

Handoff role read, then agent and owner server routes, then license paper, then location decision, then submit idempotency. No step restyle until Launchpad per CTO freeze. One ID per PR with gate test first.

Agree in meeting: same scales as auth, Intentional null stays, left batch is 8 with proof apart, next is listing create in this exact style.

*End. Next: listing create sizing.*

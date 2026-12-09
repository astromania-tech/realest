# RealEST Database vs Route Mismatch Audit

> **Rule: Schema is the source of truth. We fix the calls, not the schema.**

| Field | Detail |
|---|---|
| **Date** | 11 September 2026 |
| **Prepared by** | Head of Engineering |
| **Prepared for** | CEO Review |
| **Source of truth** | `prisma/schema.prisma` (pulled from live Supabase) |
| **Scope** | Every call in `app/`, `lib/`, `components/` that reads or writes the database |
| **Result** | 10 places where the call does not match the schema |

---

## Executive Summary

The database was changed after some pages were built. The pages were not changed with it.

Each section below follows the same pattern:

1. **What the call was trying to do** - the plain goal of the page.
2. **What it asks for now** - the broken query.
3. **What the schema has** - the truth.
4. **Why it broke** - the rename or move that caused it.
5. **What the right call is** - the exact replacement.

### At a Glance

| # | Page Goal | Broken Part | Right Call Uses |
|---|---|---|---|
| 1 | Admin approves new agents | `verification_status`, `license_certificate_url` | `verified`, `license_number` + `kyc_requests.documents` |
| 2 | Public agent directory with state filter | `profiles.state` | `properties.state` through agent listings |
| 3 | Show premium badge and gate | `profiles.is_premium` | `payments` record |
| 4 | Show only published listings | `status = active` | `status = live` |
| 5 | Owner sees my properties | `properties.owner_id = user.id` | Two steps through `owners` |
| 6 | Buyer contacts owner | `owner_id = property.owner_id` | `owners.profile_id` |
| 7 | Admin suspends a user | Table `admin_actions` | Table `admin_audit_log` + `users.is_active` |
| 8 | Nearby search | `properties_within_radius` | Bounding box + `search_properties` |
| 9 | First name in email | `users.first_name` | `users.full_name` split in code |
| 10 | Super admin check | Role `system_owner` | Role `admin` |

---

## Table of Contents

1. [Admin Agent Approval](#1-admin-agent-approval)
2. [Agent Directory State Filter](#2-agent-directory-state-filter)
3. [Premium Badge and Gate](#3-premium-badge-and-gate)
4. [Published Status Filter](#4-published-status-filter)
5. [Owner Dashboard Lookup](#5-owner-dashboard-lookup)
6. [Inquiry Owner Link](#6-inquiry-owner-link)
7. [User Suspend and Audit](#7-user-suspend-and-audit)
8. [Nearby Search](#8-nearby-search)
9. [Password Email Name](#9-password-email-name)
10. [System Owner Role](#10-system-owner-role)
11. [Fix Order](#fix-order)
12. [Appendix](#appendix-files-touched)

---

## 1. Admin Agent Approval

**What the call was trying to do:**
Show admins a list of new agents waiting for approval. Each row shows name, agency, license number, and a link to view the license paper. Live updates remove a row once approved. Files: `app/(dashboard)/admin/agents/page.tsx:21`, `components/admin/VerifyAgentsList.tsx:25, 39, 46`, `components/admin/VerifyAgentRow.tsx:12-13`.

**What it asks for now (broken):**

```ts
.select("id, profile_id, verification_status, license_certificate_url")
.eq("verification_status", "pending")
```

Realtime filter: `verification_status=eq.pending`.

**What the schema has:**
`agents.verified` is true or false. `agents.license_number` is text. There is no `verification_status` and no `license_certificate_url`. See `prisma/schema.prisma:28-51`. License proof lives in `kyc_requests.documents` (JSON). Onboarding writes `verified: false` at `lib/hooks/useOnboarding.ts:222`.

**Why it broke:**
Old design used text status plus a direct file link. It was changed to a simple flag. The page kept the old names.

**What the right call is:**
Ask for the flag. Ask for KYC docs for the paper link.

```ts
// List pending agents
.from("agents")
.select("id, profile_id, agency_name, license_number, verified, profiles(full_name)")
.eq("verified", false)
.limit(50)

// License paper (replaces license_certificate_url)
.from("kyc_requests")
.select("documents, status")
.eq("user_id", agentProfileId)
.eq("user_type", "agent")
.order("submitted_at", { ascending: false })
.limit(1)

// Realtime (replaces verification_status=eq.pending)
filter: "verified=eq.false"
```

Map in code: `verified false` means pending. `verified true` means approved.

---

## 2. Agent Directory State Filter

**What the call was trying to do:**
Show a public list of trusted agents. Each card shows photo, name, agency, state label, and number of listings. A dropdown filters by state: Lagos, FCT, Ogun, Oyo. Files: `app/(public)/agents/page.tsx:4-29`, `components/agent/AgentCard.tsx:8, 32`.

**What it asks for now (broken):**

```ts
.select("id, agency_name, verified, profiles(full_name, avatar_url, state)")
.eq("verified", true)
.eq("profiles.state", stateFilter) // LA, FC, OG, OY
```

Card reads `a.profiles?.state`.

**What the schema has:**
`profiles` has no `state`. `agents` has no `state`. State only exists on `properties.state`. See `prisma/schema.prisma:157-196` and `201-243`. Onboarding asks for location at `components/onboarding/AgentOnboarding.tsx:266` but `lib/hooks/useOnboarding.ts:195-229` never saves it, so it is lost. Property form saves full names like `Lagos` at `components/agent/PropertyForm.tsx:79`, not codes like `LA`.

You were right to question the first version. Simply deleting the filter would hide the real goal. The goal is location search. The fix keeps that goal.

**Why it broke:**
The first design stored agent location on the profile. That column was never made truth. Location truth moved to listings.

**What the right call is:**
Get state from the agent's own listings. Filter in code. Fix dropdown values to full names.

```ts
// Step 1: get agents with their listing states (matches schema)
const { data: agents } = await supabase
  .from("agents")
  .select(`
    id, agency_name, license_number, verified, verification_date,
    profiles(full_name, avatar_url),
    properties:properties(id, state)
  `)
  .eq("verified", true)
  .limit(50);

// Step 2: derive display state in code (keeps card goal)
const items = (agents ?? []).map((a: any) => ({
  ...a,
  full_name: a.profiles?.full_name ?? null,
  state: a.properties?.[0]?.state ?? null, // first listing state
  properties_count: a.properties?.length ?? 0,
}));

// Step 3: filter in code (replaces broken profiles.state filter)
const filtered = stateFilter
  ? items.filter((a) => a.properties?.some((p: any) => p.state === stateFilter))
  : items;
```

Also change the dropdown in `app/(public)/agents/page.tsx:37-42` from `LA, FC, OG, OY` to `Lagos, FCT Abuja, Ogun, Oyo` to match `properties.state` values and `lib/utils/nigerianLocations.ts`.

---

## 3. Premium Badge and Gate

**What the call was trying to do:**
Three goals. Premium page shows a badge if you already pay. Analytics page shows an upgrade note if you do not pay. Billing page does the same. Files: `app/(dashboard)/owner/premium/page.tsx:32, 36`, `app/(dashboard)/owner/analytics/page.tsx:35-39, 77`, `app/(dashboard)/owner/billing/page.tsx:40`.

**What it asks for now (broken):**

```ts
.from("profiles").select("is_premium")
```

Then `profile?.is_premium`.

**What the schema has:**
No table has `is_premium`. Paid history lives in `payments(user_id, amount, type, status)`. See `prisma/schema.prisma:139-154`.

**Why it broke:**
Pages were built for a simple flag. Truth uses a payments record instead.

**What the right call is:**
Check for a paid payment. Keep the same UI logic.

```ts
// Replaces profiles.is_premium query
const { data: paid } = await supabase
  .from("payments")
  .select("id")
  .eq("user_id", user.id)
  .eq("status", "paid")
  .limit(1);

const isPremium = !!paid?.length;
```

Note: confirm the exact paid word your pay provider writes (`paid` vs `succeeded` vs `completed`). Use that word in place of `"paid"` above. The shape stays the same.

---

## 4. Published Status Filter

**What the call was trying to do:**
Show only live listings. Rent page shows `for_rent`. Events page shows `event_space`. Owner dashboard counts active cards. Favorites badge shows available. Files: `app/(public)/rent/page.tsx:44`, `app/(public)/events/page.tsx:44`, `components/dashboard/OwnerListings.tsx:58`, `components/dashboard/OwnerDashboardContent.tsx:46`, `app/(dashboard)/profile/favorites/page.tsx:172`.

**What it asks for now (broken):**

```ts
.eq("status", "active")
```

Badge: `property.status === "active" ? "available" : ...`

**What the schema has:**
Allowed values are `live, draft, pending_ml_validation, sold, rented, inactive`. There is no `active`. See `supabase/migrations/20260301000000_fix_properties_status_live.sql:19-26`. Correct use exists at `app/(public)/buy/page.tsx:44`.

**Why it broke:**
Simple rename. `active` became `live`. Five spots kept the old word and now return zero rows.

**What the right call is:**

```ts
// All five files
.eq("status", "live")

// OwnerDashboardContent.tsx:46
const activeListings = properties.filter((p) => p.status === "live").length;

// favorites/page.tsx:172
property.status === "live" ? "available" : "pending"
```

---

## 5. Owner Dashboard Lookup

**What the call was trying to do:**
Owner logs in and sees my properties and my inquiry inbox. Files: `app/(dashboard)/owner/page.tsx:27-39`, `app/(dashboard)/profile/[id]/page.tsx:78-91`, `app/(dashboard)/owner/inquiries/page.tsx:30`, `app/api/dashboard/listings/[id]/renew/route.ts:54`, `app/api/dashboard/listings/[id]/duplicate-check/route.ts:63`.

**What it asks for now (broken):**

```ts
.from("properties").select("*").eq("owner_id", user.id)
.from("inquiries").select("*").eq("owner_id", user.id)
```

Ownership check: `property.owner_id !== user.id`.

**What the schema has:**
`properties.owner_id` points to `owners.id`, not user id. User id lives in `owners.profile_id`. Chain is User -> Owners -> Properties. See `prisma/schema.prisma:201-243` and migration `20260403000000_fix_owners_profile_id_unique_and_property_fk.sql:30-40`. Same fault exists in RLS at `20260729000000_reapply_rls_policies_and_grants.sql:42`.

**Why it broke:**
Link was moved to enforce one owner row per profile. Code still jumps direct.

**What the right call is:**
Two steps in each file. Same pattern everywhere.

```ts
// Step 1: resolve owner id (matches schema)
const { data: owner } = await supabase
  .from("owners")
  .select("id")
  .eq("profile_id", user.id)
  .single();

// Step 2: use owner id (matches schema)
const { data: properties } = await supabase
  .from("properties")
  .select("*")
  .eq("owner_id", owner!.id);

const { data: inquiries } = await supabase
  .from("inquiries")
  .select("*, properties(title), profiles(full_name, email)")
  .eq("owner_id", user.id); // inquiries.owner_id stays user id, this one is correct
```

Note: `inquiries.owner_id` still points to profiles, so that part does not change. Only the properties part needs the two steps. Ownership check becomes `property.owner_id !== owner.id`.

---

## 6. Inquiry Owner Link

**What the call was trying to do:**
Buyer clicks contact on a live property. System fills in the owner, saves the message, blocks a second pending message for the same home. File: `app/api/inquiries/route.ts:296-337`.

**What it asks for now (broken):**

```ts
const property = await prisma.properties.findFirst({
  where: { id, status: "live" },
  select: { id: true, owner_id: true },
});
// then
owner_id: property.owner_id!
```

**What the schema has:**
`inquiries.owner_id` must be a profile id. `property.owner_id` is now an owners id. Copying it breaks the link. See `prisma/schema.prisma:55-69`.

**Why it broke:**
Side effect of the owner link move in section 5.

**What the right call is:**
Resolve the profile id through owners before saving.

```ts
const property = await prisma.properties.findFirst({
  where: { id: validatedData.property_id, status: "live" },
  select: {
    id: true,
    owner_id: true,
    owners: { select: { profile_id: true } },
  },
});

const inquiry = await prisma.inquiries.create({
  data: {
    property_id: validatedData.property_id,
    sender_id: user.id,
    owner_id: property!.owners!.profile_id, // profile id, matches schema
    message: validatedData.message,
    status: "pending",
  },
});
```

---

## 7. User Suspend and Audit

**What the call was trying to do:**
Admin suspends or bans a user, hides their homes, and writes an audit note. File: `app/api/admin/users/[id]/suspend/route.ts:80-161`.

**What it asks for now (broken):**

```ts
.from("profiles").update({ is_suspended, suspension_reason, is_banned })
.from("properties").update({ status: "unlisted", unlisted_reason })
.from("admin_actions").insert({ admin_id, action_type, target_id })
```

**What the schema has:**
Real table is `admin_audit_log(actor_id, action, target_id, metadata)`. See `prisma/schema.prisma:13-25` and correct use in `lib/audit.ts:20`. `profiles` has no suspend columns. `properties` status has no `unlisted`. `users.is_active` already exists for blocks.

**Why it broke:**
Route was written to a spec that was never made truth. The code comment at line 111 admits columns are missing.

**What the right call is:**

```ts
// Block user (matches schema)
await supabase.from("users").update({ is_active: false }).eq("id", id);

// Hide homes (uses valid status from schema)
await supabase
  .from("properties")
  .update({ status: "inactive" })
  .eq("owner_id", ownerId); // ownerId from section 5 lookup

// Audit (matches schema)
await supabase.from("admin_audit_log").insert({
  actor_id: user.id,
  action: "suspend_user",
  target_id: id,
  metadata: { action, reason, duration_days },
});
```

---

## 8. Nearby Search

**What the call was trying to do:**
Two goals. Explore page finds homes within X km of a point. Duplicate check finds homes within 0.5 km to warn about double posts. Files: `app/api/properties/explore/route.ts:103-109`, `app/api/properties/[id]/duplicate-check/route.ts:161`, `app/api/dashboard/listings/[id]/duplicate-check/route.ts:97`.

**What it asks for now (broken):**

```ts
supabase.rpc("properties_within_radius", { lat, lng, radius_km })
```

**What the schema has:**
No such function. Only `search_properties` exists. Lat and lng exist on `properties.latitude` and `properties.longitude`.

**Why it broke:**
Geo helper was coded but never shipped.

**What the right call is:**
Use a bounding box in Prisma, then exact math in code. `lib/utils/mapUtils.ts` already has distance math. Keep the same shape.

```ts
// Replaces the rpc call
const box = 0.05; // about 5 km, adjust by radius_km / 111
const candidates = await prisma.properties.findMany({
  where: {
    latitude: { gte: lat - box, lte: lat + box },
    longitude: { gte: lng - box, lte: lng + box },
    NOT: { id: propertyId },
  },
  select: { id: true, latitude: true, longitude: true, title: true },
});
```

Exact address and title checks in the same files already use Prisma and stay as is.

---

## 9. Password Email Name

**What the call was trying to do:**
After a password change, send an email that starts with Hi Ada, not Hi there. File: `app/api/auth/password-changed/route.ts:68-79`.

**What it asks for now (broken):**

```ts
.from("users").select("full_name, first_name")
```

Then `profile?.first_name`.

**What the schema has:**
`users.full_name` only. No `first_name`. See `prisma/schema.prisma:337-355`.

**Why it broke:**
Email wanted a split name that was never made truth.

**What the right call is:**
Ask only for what exists. Split in code. The split line already exists.

```ts
const { data: profile } = await supabase
  .from("users")
  .select("full_name")
  .eq("id", user.id)
  .single();

const firstName = profile?.full_name?.split(" ")[0] || "there";
```

---

## 10. System Owner Role

**What the call was trying to do:**
Support a super admin above normal admin. File: `lib/hooks/useUser.ts:9, 72, 333-341`, `lib/auth.ts:27`.

**What it asks for now (broken):**
Type `UserRole` includes `system_owner`. Code checks `role === "system_owner"`.

**What the schema has:**
`user_role` allows `user, agent, owner, admin` only. See `prisma/schema.prisma:642-648`. `fetchUserRole` at `lib/hooks/useUser.ts:122` reads `users.role`, so it can never return the fifth value.

**Why it broke:**
Front end added a role the schema never added.

**What the right call is:**
Map it to admin in code. Keep one code path.

```ts
// In fetchCompleteProfile, replaces system_owner branch
} else if (userRole === "admin") {
  // admin covers system_owner until schema adds it
}
```

Remove `system_owner` from the `UserRole` type or keep it as an alias to `admin`.

---

## Fix Order

1. **First:** 4 (status) and 5 (owner lookup). These blank out Rent, Events, and Owner Dashboard.
2. **Next:** 6 (inquiries) and 1 (agent approval). These block contact and vetting. Item 1 needs KYC docs join.
3. **Then:** 7 (suspend), 8 (nearby), 3 (premium). Confirm paid status word and geo radius with product.
4. **Last:** 2 (agent directory redo above), 9, 10. Item 2 keeps the state goal by deriving from listings.

## Appendix: Files Touched

- `app/(dashboard)/admin/agents/page.tsx`
- `app/(dashboard)/owner/page.tsx`
- `app/(dashboard)/owner/analytics/page.tsx`
- `app/(dashboard)/owner/billing/page.tsx`
- `app/(dashboard)/owner/premium/page.tsx`
- `app/(dashboard)/owner/inquiries/page.tsx`
- `app/(dashboard)/profile/[id]/page.tsx`
- `app/(dashboard)/profile/favorites/page.tsx`
- `app/(dashboard)/admin/users/[id]/page.tsx`
- `app/(public)/agents/page.tsx`
- `app/(public)/rent/page.tsx`
- `app/(public)/events/page.tsx`
- `app/api/auth/password-changed/route.ts`
- `app/api/admin/users/[id]/suspend/route.ts`
- `app/api/dashboard/listings/[id]/renew/route.ts`
- `app/api/dashboard/listings/[id]/duplicate-check/route.ts`
- `app/api/inquiries/route.ts`
- `app/api/inquiries/[id]/route.ts`
- `app/api/properties/explore/route.ts`
- `app/api/properties/[id]/duplicate-check/route.ts`
- `components/admin/VerifyAgentsList.tsx`
- `components/admin/VerifyAgentRow.tsx`
- `components/agent/AgentCard.tsx`
- `components/dashboard/OwnerListings.tsx`
- `components/dashboard/OwnerDashboardContent.tsx`
- `components/onboarding/AgentOnboarding.tsx` (location input, for product note)
- `lib/hooks/useUser.ts`
- `lib/hooks/useOnboarding.ts` (location drop note)
- `lib/audit.ts` (correct audit pattern)
- `lib/utils/mapUtils.ts` (distance helper)
- `lib/utils/nigerianLocations.ts` (state names)
- `prisma/schema.prisma` (truth, no change)

---

*End of audit. Schema is truth. All fixes above update the calls to match it.*

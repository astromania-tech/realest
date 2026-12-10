# RealEST Pages Catalog — Every Route, What It Was Meant To Be

| | |
|---|---|
| **Date** | 13 September 2026 |
| **Owner** | Engineering |
| **Scope** | `realest/app/` — all 120 `page.tsx` files, read from source |
| **Branch** | `develop` |
| **Method** | Each `page.tsx` (+ paired `*Client.tsx` where present) read directly. Docs used only for cross-check. Code is truth. |
| **Route groups** | `(auth)`, `(dashboard)`, `(marketing)`, `(public)`, `(email-links)`, `(legal)`, `(demo)` do NOT appear in URLs |

---

## Contents

* [How to read this doc](#how-to-read-this-doc)
* [Counts at a glance](#counts-at-a-glance)
* [0. Root](#0-root--2)
* [1. Auth](#1-auth-auth--8)
* [2. Owner dashboard](#2-owner-dashboard-dashboardowner--18)
* [3. Agent dashboard](#3-agent-dashboard-dashboardagent--4)
* [4. Profile / seeker dashboard](#4-profile--seeker-dashboard-dashboardprofile--7)
* [5. Admin](#5-admin-dashboardadmin--31)
* [6. Public marketplace](#6-public-marketplace-public--9)
* [7. Marketing](#7-marketing-marketing--14)
* [8. Email-links / pre-launch growth](#8-email-links--pre-launch-growth-emaillinks--7)
* [9. Legal](#9-legal-legal--3)
* [10. Analytics](#10-analytics-analytics--6)
* [11. Setting consoles](#11-setting-consoles-setting--5)
* [12. Onboarding + Demo](#12-onboarding--demo--7)
* [Appendix A: Gating and redirects](#appendix-a-gating-and-redirects)
* [Appendix B: Build state — live vs mock vs stub](#appendix-b-build-state--live-vs-mock-vs-stub)

---

## How to read this doc

Each entry follows the same shape:

**`URL` — One-line intent.**
File: `path/to/page.tsx`. What it renders and why it exists. Key UI and data source named.

Status tags used throughout:

* `LIVE` — reads/writes real Supabase / Prisma data.
* `MOCK` — renders hardcoded data, no DB write path.
* `SEO` — thin server wrapper for metadata + client component.
* `STUB` — intentionally empty or placeholder.
* `INTERNAL` — dev / demo only, never for end users.
* `STATIC` — static content page, no data layer needed.

---

## Counts at a glance

| Group | Pages | URLs |
|---|---|---|
| Root | 2 | `/`, 404 |
| Auth | 8 | `/login`, `/register`, `/forgot-password`, `/otp`, `/reset-password`, `/setup-password`, `/verify`, `/success` |
| Owner | 18 | `/owner` + analytics, billing, premium, list-property, listings, listings/new (7), listings/[id] (3), inquiries (2) |
| Agent | 4 | `/agent`, `/agent/properties`, `/new`, `/[id]/edit` |
| Profile | 7 | `/profile`, `/[id]`, `/edit`, `/favorites`, `/my-inquiries`, `/notifications`, `/change-password` |
| Admin | 31 | `/admin`, agents, analytics (2), cms (6), content, emails (4), settings (4), subadmins, support (2), users (2), validation (7) |
| Public | 9 | `/buy`, `/rent`, `/sell`, `/search`, `/property/[id]`, `/listing/[id]`, `/agents`, `/events`, `/safety` |
| Marketing | 14 | `/about`, `/blog` (2), `/careers`, `/contact`, `/explore` (2), `/help`, `/how-it-works`, `/list-with-us`, `/press`, `/realest-status`, `/testimonials`, `/verification` |
| Email-links | 7 | `/early-access`, `/sneak-peek`, `/refer`, `/waitlist`, `/poll`, `/poll/city`, `/poll/[id]` |
| Legal | 3 | `/privacy`, `/terms`, `/cookies` |
| Analytics | 6 | `/analytics` + engagement, monetization, platform, team, validation |
| Setting | 5 | `/setting` + data-lab, financials, security, validation |
| Onboarding + Demo | 7 | `/onboarding`, 6 demo pages |
| **Total** | **120** | |

---

## 0. Root — 2

### `/` — Mode-gated homepage. `STATIC` + `LIVE` (conditional)
File: `app/page.tsx`.
Checks `getAppMode()`, `shouldShowFullSite()`, `shouldEnableAuthentication()`. If not full-site, returns `<ComingSoonHero />`. Else `<Header />`, `<HeroSection />`, `<FeaturedProperties />`, `<Footer />`. Fetches `getAuthUser()` only when auth enabled. Dashboard auto-redirect block is commented out.

### `404` — Branded not-found recovery. `STATIC`
File: `app/not-found.tsx`.
Giant 404 with `AlertTriangle`, `StatusBadge(rejected)`, primary `Back to Home (/)`, secondary `Search Properties (/search)`, four cards to `/buy`, `/rent`, `/sell`, `/about`, support link to `/contact`.

---

## 1. Auth `(auth)` — 8

### `/login` — Sign in and land on the right dashboard. `LIVE`
File: `app/(auth)/login/page.tsx` → `LoginClient.tsx`.
Card `Welcome Back` with email + password (`Mail` / `Lock` / `Eye` toggle), `signInWithPassword()`, `?verified=true` / `?reset=true` success banners, inline error box. Post-login: owner/agent without `owners`/`agents` row → `/onboarding`; else owner → `/owner`, admin → `/admin`, agent → `/agent`, user → `/profile`. Links to `/forgot-password`, `/register`.

### `/register` — Two-step signup with growth attach. `LIVE`
File: `app/(auth)/register/page.tsx` → `RegisterClient.tsx`.
Step 1: role buttons user / owner / agent (`Users` / `Building` / `Briefcase`). Step 2: email / password / confirm + `waitlist role detected` banner. Logic: `GET /api/waitlist?email`, `signUpWithPassword()`, `POST /api/auth/sync-waitlist-context`, `POST /api/auth/attribute-referral` from `?ref` + `sessionStorage`. Pushes `/success?email=`.

### `/forgot-password` — Start reset via OTP. `LIVE`
File: `app/(auth)/forgot-password/page.tsx` → `ForgotPasswordClient.tsx`.
Single email card `Forgot Password?` with `isValidEmailFormat` inline error. Calls `sendHybridPasswordReset()`, pushes `/otp?email=&type=reset`. Links to `/login`, `/register`.

### `/otp` — Six-digit code gate for reset and signup. `LIVE`
File: `app/(auth)/otp/page.tsx` → `OtpClient.tsx`.
Six boxes with auto-advance, backspace nav, paste fill, auto-submit. 15-minute (`900s`) countdown pausing on `visibilitychange`. Resend gated until `timeLeft <= 240`. Expired state with `Clock` card. `type=reset` → `POST /api/auth/verify-reset-otp` → `/reset-password`; else `verifyOTP(email, code)` → role dashboard. Supports `?code=` autofill from email link.

### `/reset-password` — Set a new password from a reset session. `LIVE`
File: `app/(auth)/reset-password/page.tsx` → `ResetPasswordClient.tsx`.
`Shield` card with New + Confirm, five-rule checklist (8 chars / upper / lower / number / special) plus match indicator. Runs `handlePasswordResetSession(searchParams)`, `getCurrentUser()`, `resetPassword()`, fire-and-forget `POST /api/auth/password-changed`, `signOut()`. Success card → `/login?reset=true`.

### `/setup-password` — Activate an invited sub-admin account. `LIVE`
File: `app/(auth)/setup-password/page.tsx` → `SetupPasswordClient.tsx`.
Same shape as reset but copy reads `Set Up Your Account` / `Activate My Account` with `ShieldCheck`. Runs `handlePasswordResetSession()`; session error shows `Invite Link Expired` card. Success `Account Ready!` → `/admin`.

### `/verify` — Handle email magic-link clicks. `LIVE`
File: `app/(auth)/verify/page.tsx` → `VerifyClient.tsx`.
Auto-runs on mount. States: Verifying spinner, `Email Verified!`, `Link Expired`, `Verification Failed`, plus `Resend Verification Email`. Parses `?token` / `?code` / `#access_token` / `#refresh_token`, calls `setSession()` / `verifyOtp()` (PKCE exchange path commented). Routes by `user_type`: owner/agent → `/onboarding`, admin → `/admin`, else → `/profile`.

### `/success` — Post-signup check-email interstitial. `LIVE`
File: `app/(auth)/success/page.tsx` → `SuccessClient.tsx`.
`Mail` card `Check Your Email`, echoes `?email=`, notes link expiry in 24 hours, `Resend activation email` with 60s cooldown via `resendEmailVerification()`. Links to `/register`, `/login`.

---

## 2. Owner dashboard `(dashboard)/owner` — 18

All server pages in this group redirect to `/login` when no user and to `/` when `users.role !== owner`.

### `/owner` — Owner home. `LIVE`
File: `app/(dashboard)/owner/page.tsx`.
Loads `properties where owner_id` plus `inquiries where owner_id limit 10` with `properties(title)`, `profiles(full_name, email)`. Renders `<OwnerDashboardContent user, properties, inquiries />`.

### `/owner/analytics` — Listing performance, premium-gated. `MOCK`
File: `app/(dashboard)/owner/analytics/page.tsx`.
Reads `profiles.is_premium` for the `Premium Feature` badge. Hardcoded: 1250 views (`Eye`), 45 inquiries (`MessageSquare`), 3.6% conversion (`TrendingUp`), ₦250,000 revenue (`DollarSign`), plus `Top Performing Property` and `Recent Activity` cards. Wrapped in `Header` / `Footer`.

### `/owner/billing` — Plan and payment history. `MOCK`
File: `app/(dashboard)/owner/billing/page.tsx`.
Mock: Free vs Premium, next billing `2024-02-15`, ₦9,999/mo, `****1234` with Update button. Three-row history table (Date / Description / Amount / Status / Download), `Download All Invoices`, `Cancel Subscription` when premium.

### `/owner/premium` — Premium upsell. `MOCK`
File: `app/(dashboard)/owner/premium/page.tsx`.
Centered card `Premium Plan ₦9,999/month`, `Most Popular` vs `Premium Member` badge, eight-item checklist from `premiumFeatures` (analytics, support, featured, unlimited uploads, insights, marketing, verified badge, early access), three benefits (Grow Faster / Data Insights / Verified Trust), Upgrade / Manage button, Flutterwave + 30-day guarantee note.

### `/owner/list-property` — Legacy single-page list form. `LIVE`
File: `app/(dashboard)/owner/list-property/page.tsx`.
Renders `Header` / `Footer` plus `<ListPropertyForm userId={user.id} />` only. Kept for backward compat; the wizard below is the current path.

### `/owner/listings` — Manage all owner listings. `MOCK`
File: `app/(dashboard)/owner/listings/page.tsx`.
Client component with three mocks via `setTimeout` (Lekki Apartment active/verified, Banana Villa pending/under_review, Office draft). Header `My Listings` + `Add New Property → /owner/listings/new`. Four stats (Total / Active / Pending / Total Views), all/active/pending/draft filter, grid cards with gradient placeholder, `VerificationBadge`, status `Chip`, type icon, ₦ price + /month or /total, views/inquiries/photos, `DropdownMenu` (View `/listing/[id]`, Edit `/owner/listings/[id]`, Manage Media, Manage Documents).

### `/owner/listings/new` — Wizard landing, Step 0. `STATIC`
File: `app/(dashboard)/owner/listings/new/page.tsx`.
Hero `Create New Listing`, progress circles for six steps (type / details / location / media / documents / review), four `propertyTypes` (House / Apartment / Hotel / Office), `Continue → /owner/listings/new/type`, sidebar `Pro Tips`, `Quick Actions` (View Listings, View Analytics), `Need Help`.

### `/owner/listings/new/type` — Wizard Step 1, what are you listing. `STATIC`
File: `app/(dashboard)/owner/listings/new/type/page.tsx`.
Defines `PROPERTY_CATEGORIES` (residential / commercial / hospitality / land) and 21-item `PROPERTY_TYPES_DATA` (duplex, flat, detached_house, bungalow, mini_flat, self_contained, room_and_parlor, penthouse, terrace, single_room, shop, office, warehouse, showroom, hotel, event_center, restaurant, residential_land, commercial_land, mixed_use_land, farmland). Four category cards, `PropertyTypeModal` picker, selected-state panel, persists `?type=` via `history.replaceState`, `Continue to Details → /owner/listings/new/details?type=`.

### `/owner/listings/new/details` — Wizard Step 2, property details. `STATIC`
File: `app/(dashboard)/owner/listings/new/details/page.tsx`.
Requires `?type`, else pushes back to `/new/type`. Header `Property Details about your {type}`, card with `<PropertyListingForm initialData={{ property_type }}>`, footer `Back to Type` + `Continue to Location → /owner/listings/new/location?type=`.

### `/owner/listings/new/location` — Wizard Step 3, location. `STATIC`
File: `app/(dashboard)/owner/listings/new/location/page.tsx`.
Requires `?type`. Local state for address / city / state / postal / lat / lng. Street + City inputs, State `Select` with 36 states + FCT, optional postal, `Get Current Location` button, Map Preview card (`Map integration coming soon` + lat/lng readout), `Continue to Media`.

### `/owner/listings/new/media` — Wizard Step 4, photos and media. `STATIC`
File: `app/(dashboard)/owner/listings/new/media/page.tsx`.
Requires `?type`. Local `uploadedFiles: File[]`. Upload card (Choose Files, JPG/PNG/GIF/MP4/MOV, 10MB), preview grid (icon + filename), `Photo Tips`, `Back to Location` + `Continue to Documents → /owner/listings/new/documents?type=`.

### `/owner/listings/new/documents` — Wizard Step 5, legal documents. `STATIC`
File: `app/(dashboard)/owner/listings/new/documents/page.tsx`.
Requires `?type`. Same upload pattern (`accept .pdf,.doc,.docx,.jpg,.png`). File list (`FileText` icon + name + MB), `Required Documents` (Deed, C of O, Survey, Receipt), `Back to Media` + `Continue to Review`.

### `/owner/listings/new/review` — Wizard Step 6, review and publish. `MOCK`
File: `app/(dashboard)/owner/listings/new/review/page.tsx`.
Requires `?type`. Mock property (Modern 3BR Lekki ₦2.5M, 3bd / 2ba / 1200 sqft, five images, two docs, Pool/Gym/Security/Generator chips). `Property Information` grid, Photos + Documents count cards, Amenities chips, `Ready to Publish?` warning, `Back to Documents` + `Preview` + `Publish Listing` (mock 3s then push `/owner/listings`).

### `/owner/listings/[id]` — Edit one listing. `MOCK`
File: `app/(dashboard)/owner/listings/[id]/page.tsx`.
Client `EditListingPage` via `useParams().id` with mock fetch. Back to `/owner/listings`, `Edit Listing`, `Preview → /listing/[id]`, `Save Changes` via `form.requestSubmit()`, card with `<PropertyListingForm initialData onSubmit>` (mock save + push `/owner/listings`), footer links Manage Media, Manage Documents, View Inquiries. Includes skeleton and `Property Not Found` states.

### `/owner/listings/[id]/media` — Manage photos for one listing. `MOCK`
File: `app/(dashboard)/owner/listings/[id]/media/page.tsx`.
Mock three images with `is_featured` / `order`. Back to Edit + Preview, upload card (`accept image/*,video/*`), empty state, media grid with Featured `Chip`, star toggle `handleSetFeatured`, delete, file meta (size / date / type), `Photo Tips` card.

### `/owner/listings/[id]/documents` — Manage legal docs for one listing. `MOCK`
File: `app/(dashboard)/owner/listings/[id]/documents/page.tsx`.
Mock two docs (`property_deed.pdf` verified, `certificate_of_occupancy.pdf` pending). Back to Edit + Preview, upload card (`accept .pdf,.doc,.docx,.jpg,.png`, 10MB note), empty state, doc cards (name, type label, size, date, Verified / Pending `Chip`, view / download / delete), `Required Documents` checklist.

### `/owner/inquiries` — Renter inquiry inbox. `LIVE`
File: `app/(dashboard)/owner/inquiries/page.tsx`.
Loads `inquiries where owner_id` with `properties(id, title)`, `profiles(full_name, email, phone)`. Renders `Header` / `Footer` + `<OwnerInquiriesPage inquiries />`.

### `/owner/inquiries/[id]` — One inquiry plus reply. `LIVE`
File: `app/(dashboard)/owner/inquiries/[id]/page.tsx`.
Server with `params: { id }`, owner check, single fetch `inquiries eq id + owner_id` with property/profile, `notFound()` when missing. Back link, `Inquiry Details`, property title, From, status badge (new blue / viewed yellow / responded green), message box, `mailto:` / `tel:` contact, `Send Reply` form with `Textarea`.

---

## 3. Agent dashboard `(dashboard)/agent` — 4

### `/agent` — Agent home. `LIVE`
File: `app/(dashboard)/agent/page.tsx`.
Client. Loads `getCurrentUser()`, `profiles`, `agents where profile_id`, `properties where agent_id limit 5` plus total/live counts, `inquiries where receiver_id`. Header `Welcome {full_name}` + agency/license + `List Property → /agent/list-property`, stats (Total Properties / Inquiries / Avg Response 2.5h), tabs Recent Properties / Recent Inquiries, Quick Actions (List New, View All `/agent/properties`, Edit Profile `/agent/profile`).

### `/agent/properties` — Agent property list. `LIVE`
File: `app/(dashboard)/agent/properties/page.tsx`.
Server via Prisma. Verifies `users.role === agent` and `agents where profile_id`. Loads `properties where agent_id` (id / title / status / price / frequency / created_at). Renders `Manage Properties` + `New Property → /agent/properties/new` + `<PropertiesList properties />`.

### `/agent/properties/new` — Create property as agent. `LIVE`
File: `app/(dashboard)/agent/properties/new/page.tsx`.
Server with Prisma agent check. Renders `Create Property` + `<PropertyForm mode="create" />`.

### `/agent/properties/[id]/edit` — Edit agent-owned property. `LIVE`
File: `app/(dashboard)/agent/properties/[id]/edit/page.tsx`.
Server with `params: Promise<{ id }>`, role + agent check, `properties.findFirst where id + agent_id` (title / description / address / state / city / type / price / frequency / listing_type), redirects to `/agent/properties` when missing. Renders `Edit Property` + `<PropertyForm mode="edit" initial />`.

---

## 4. Profile / seeker dashboard `(dashboard)/profile` — 7

### `/profile` — End-user dashboard. `LIVE` + `MOCK`
File: `app/(dashboard)/profile/page.tsx`.
Client `UserDashboardPage`. Live: `supabase.auth.getUser()`, `profiles`, `/api/referral/me` summary. Mock: 12 saved, three searches, eight inquiries, 45 viewed plus saved/search/inquiry lists. Profile card (Avatar, name / email / phone / bio, Edit → `/profile/[id]`), four stat cards, `Referral And Rewards` card (count, queue rank, code, Copy Link, Open Referral Hub `/refer`, next milestone, invite form, entitlements), tabs Saved / Recent Searches / My Inquiries, Favorite Locations.

### `/profile/[id]` — Public profile view. `LIVE`
File: `app/(dashboard)/profile/[id]/page.tsx`.
Client via `useParams().id`. Loads `profiles eq id`, counts `properties owner_id`, active subset, `inquiries owner_id`. Renders `<ProfileUpload />`, name, Owner / Buyer / Admin chip, Joined date, Total / Active / Inquiries stats, `Contact Information` (email / phone), actions Send Message and View Listings, About bio.

### `/profile/edit` — Edit own profile. `LIVE`
File: `app/(dashboard)/profile/edit/page.tsx`.
Static server shell with `Edit Profile` metadata. Title + description + `<ProfileSettingsForm />` only.

### `/profile/favorites` — Saved properties. `LIVE`
File: `app/(dashboard)/profile/favorites/page.tsx`.
Loads `saved_properties where user_id` joined to `properties` (title, price, address, city, beds, baths, sqft, listing / property / verification / status). Header `My Favorites (count)`, empty state + `Browse Properties → /search`, grid cards linking `/property/[id]` with `VerificationBadge`, `PropertyStatusChip`, ₦ price, address, beds/baths/sqft, Saved date.

### `/profile/my-inquiries` — Sent inquiry history. `LIVE`
File: `app/(dashboard)/profile/my-inquiries/page.tsx`.
Loads `inquiries where user_id` joined to `properties(address, city)`. Header `My Inquiries (count)`, status `Chip` (pending warning / responded success / viewed primary), message, `Owner Response` box, Sent date, Viewed badge, `View Property → /property/[id]`, empty state.

### `/profile/notifications` — Notification preferences shell. `STUB`
File: `app/(dashboard)/profile/notifications/page.tsx`.
Local state only (email true, sms false, push true, marketing false). Four checkbox rows plus `Save Preferences` that only runs `console.log`. No Supabase wiring.

### `/profile/change-password` — Change password shell. `STUB`
File: `app/(dashboard)/profile/change-password/page.tsx`.
Local state for current / new / confirm, mismatch + minimum-8 validation, mock `setTimeout` + `alert`. Centered card with three password inputs and error box. No `updateUser()` wiring.

---

## 5. Admin `(dashboard)/admin` — 31

Every page below redirects to `/login` without a user and to `/` when `users.role !== admin`.

### `/admin` — Verification home. `LIVE`
File: `app/(dashboard)/admin/page.tsx`.
Server. Queries `properties where verification_status = pending` with `owners(profiles)`, `property_documents where pending`, plus verified/rejected counts. Renders `AdminDashboardContent` with user, pending properties, pending documents, verified and rejected counts.

### `/admin/agents` — Agent application queue. `LIVE`
File: `app/(dashboard)/admin/agents/page.tsx`.
Queries `agents where verification_status = pending limit 50` with `profiles(full_name)`, maps to `AgentItem`. Header `Verify Agents` + `<VerifyAgentsList initialAgents />`.

### `/admin/analytics/polls` — Poll results from email links. `LIVE`
File: `app/(dashboard)/admin/analytics/polls/page.tsx`.
Fetches `/api/admin/analytics/polls`. Four cards (Total Votes / Questions / Campaigns / Top Answer), `PollResultsCharts` for the `city` question, breakdown table City / Total / per-`refTag` / percent with `Badge` ref tags.

### `/admin/analytics/referrals` — Referral tracking. `LIVE`
File: `app/(dashboard)/admin/analytics/referrals/page.tsx`.
Fetches `/api/admin/analytics/referrals`. Four cards (Total Referrals Made / Active Referrers / Referred Signups / Waitlist Size), `Top Referrers` table (Name / Email / Code / Referrals / Status / Joined), `Referred Signups` table (Name / Email / Their Code / Referred By / Referrer Code / Joined).

### `/admin/cms` — CMS hub. `MOCK`
File: `app/(dashboard)/admin/cms/page.tsx`.
Mock `cmsStats` (totalUsers 1250, activeUsers 890, waitlist 3450). Four stat cards, six Quick Actions to `/admin/cms/users`, `/waitlist`, `/emails`, `/chat`, `/analytics`, `/admin/settings`, Recent Activity mock list.

### `/admin/cms/analytics` — Platform analytics view. `MOCK`
File: `app/(dashboard)/admin/cms/analytics/page.tsx`.
Mock `analyticsData` (users 1250, properties 567, inquiries 2340, Naira revenue, growth). Five overview cards, period `Select` + Refresh + Export (non-functional), tabs Users / Properties / Engagement / Revenue / Activity with static rows and recent-activity list.

### `/admin/cms/chat` — Live-chat support console mock. `MOCK`
File: `app/(dashboard)/admin/cms/chat/page.tsx`.
Mock `chatStats` plus two `activeChats` (Alice Johnson, Bob Smith with message arrays). Four stats (Active / Waiting / Avg Response / Resolved Today), left conversation list with Avatar + unread `Badge`, right window for `activeChats[0]` with bubbles, Input + Send, Quick Reply / Send File / Canned Response, footer View History / Export / Settings.

### `/admin/cms/emails` — Campaigns inside CMS. `LIVE`
File: `app/(dashboard)/admin/cms/emails/page.tsx`.
Reads `prisma.email_campaigns.findMany order desc take 100`. Stats: total sent (`sent_count` sum), failed sum, pending draft/scheduled, sent count. Tabs: Campaigns table (Campaign / Status / Recipients / Sent / Failed / Date + Eye to `/admin/emails/campaigns/[id]`), Templates tab with six groups totaling 34 linking to `/admin/emails`, History tab for sent/failed.

### `/admin/cms/users` — User overview inside CMS. `LIVE` + `MOCK`
File: `app/(dashboard)/admin/cms/users/page.tsx`.
Live counts from `users` with `profiles` (total / active / verified / banned / owners / agents / regular across seven cards). Search input + Role + Status selects + Apply. Tabs All / Owners / Agents / Banned; All tab is a live table (User / Role / Status / Activity / Properties / Inquiries / Joined + Eye to `/admin/cms/users/[id]`, Edit, Ban/Unban). Other tabs are placeholder text.

### `/admin/cms/waitlist` — Subscriber management. `LIVE`
File: `app/(dashboard)/admin/cms/waitlist/page.tsx`.
Queries `waitlist order desc`. Stats: total, new-this-week via seven-day filter, mock 12.5% conversion, average position. Actions: Send Email Campaign → `/admin/emails/campaigns/new` + Export List. Search input, table Position / Name / Email / Phone / Source / Joined + `<WaitlistRowActions />`.

### `/admin/content` — Review and media moderation. `MOCK`
File: `app/(dashboard)/admin/content/page.tsx`.
Two mock `pendingReviews` plus two mock `pendingMedia`. Tabs Reviews (2) / Media (2). Reviews table (Property / Reviewer / Rating / Review / Submitted + View / Approve / Reject), Media table (Property / Uploader / Type / File / Uploaded + Preview / Approve / Reject). No DB queries.

### `/admin/emails` — Template preview and audit. `STATIC`
File: `app/(dashboard)/admin/emails/page.tsx`.
Passes `templateMeta` and `CATEGORIES` from `@/emails/preview-registry` plus `adminEmail` into client `EmailPreviewDashboard`. No campaign list here.

### `/admin/emails/campaigns` — Canonical campaign list. `LIVE`
File: `app/(dashboard)/admin/emails/campaigns/page.tsx`.
Reads `prisma.email_campaigns` with `profiles(full_name)`. Stats total / sent / draft / failed / total sent. Header + New Campaign → `/new`. Four cards plus table Name / Template / Audience (Resend vs DB) / Status `Badge` / Sent + failed / Sent At / Created By + View to detail.

### `/admin/emails/campaigns/new` — Create campaign wizard. `LIVE`
File: `app/(dashboard)/admin/emails/campaigns/new/page.tsx`.
Client three steps. Step 1: 31 static `TEMPLATES` with category filter. Step 2: loads `/api/admin/emails/audiences` (`resendAudiences` + `dbSegments`), picks batch vs broadcast. Step 3: campaign name / subject / props JSON with validation. Save Draft `POST /api/admin/emails/campaigns` or Save + `POST .../[id]/send`, then push to detail.

### `/admin/emails/campaigns/[id]` — Campaign detail and send control. `LIVE`
File: `app/(dashboard)/admin/emails/campaigns/[id]/page.tsx`.
Client. Fetches `/api/admin/emails/campaigns/:id` and `.../recipients`, polls every 3s while `sending`. Header name + status `Badge`, Delivered / Failed / Sent At stats, Details grid (Template / Subject / Audience Type / Audience / Send Mode / Resend ID / Created By / Created At / Updated At), Template Props JSON `pre`, preview `iframe` to `/api/.../preview`, recipients list or audience ID, failed-count note, actions Send Now / Delete Draft / Refresh / Retry.

### `/admin/settings` — Global system settings form. `MOCK`
File: `app/(dashboard)/admin/settings/page.tsx`.
Mock `systemSettings` (siteName RealEST, description, contactEmail, maintenanceMode false, allowRegistrations true, emailNotifications true, maxUpload 10MB, NGN/USD). Cards for General inputs, Security and Access `Switch`es, Currency badges + select, Email SMTP host/port/user/pass, Save All Settings with no save logic.

### `/admin/settings/amenities` — Amenity dictionary. `MOCK`
File: `app/(dashboard)/admin/settings/amenities/page.tsx`.
Six mocks (Swimming Pool, Gym, Parking, Security, Generator, Air Conditioning with category / usageCount / isActive). Header Total / Active counts, Add Amenity `Dialog` (name / category / active), table Name / Category / Usage / Status + Edit `Dialog` + Delete. No DB.

### `/admin/settings/categories` — Property-type dictionary. `MOCK`
File: `app/(dashboard)/admin/settings/categories/page.tsx`.
Five mocks (Houses 245, Apartments 189, Commercial 67, Land 123, Hotels inactive 34). Add Category `Dialog`, table Name / Description / Properties / Status + Edit + Delete. No DB.

### `/admin/settings/monetization` — Fees, plans, payments config. `MOCK`
File: `app/(dashboard)/admin/settings/monetization/page.tsx`.
Mock `monetizationSettings` (platformFee 2.5, transactionFee 1.5, withdrawalFee 500, minimumWithdrawal 5000, Flutterwave / Paystack active, Stripe inactive, Basic 0 / Premium 9999 / Enterprise 29999). Fee inputs, plan cards with Edit Plan, payment-method table with `Switch` + Configure, Save with no persistence.

### `/admin/subadmins` — Sub-admin roster. `LIVE`
File: `app/(dashboard)/admin/subadmins/page.tsx`.
Queries `users where role = admin order desc`. Two columns: Create New Sub-Admin via `<SubAdminForm />`, Current Admins list with full_name / email / Added date.

### `/admin/support` — Ticket queue. `MOCK`
File: `app/(dashboard)/admin/support/page.tsx`.
Mock two open + one resolved tickets. Four cards Open / Resolved / High Priority / Total. Tabs Open / Resolved with tables Subject / User / Priority `Badge` / Status `Badge` / Created / Last Reply + Reply to `/admin/support/:id` + Close, resolved tab View link.

### `/admin/support/[id]` — One ticket plus reply. `MOCK`
File: `app/(dashboard)/admin/support/[id]/page.tsx`.
Mock ticket from `params.id` (Alice Johnson, High / Open, description + two replies). Ticket Information card, conversation bubbles with Admin `Badge`, reply `Textarea` + Send Reply / Mark Resolved / Close, sidebar Customer Information + Ticket Actions Escalate / Add Note / Delete. No DB fetch.

### `/admin/users` — Canonical user list. `LIVE`
File: `app/(dashboard)/admin/users/page.tsx`.
Selects all `users order desc`. Stats total / verified / active / banned from `is_active`. Cards plus search input + Search button, table Name / Email / Role / Status Active-Inactive / Joined + Edit to `/admin/users/:id` + Ban/Unban button.

### `/admin/users/[id]` — View and edit one user. `LIVE` + `MOCK`
File: `app/(dashboard)/admin/users/[id]/page.tsx`.
Queries `users by params.id`, `notFound()` when missing. Mock `userStats` (five properties, three active, 12 inquiries, last login). Left profile form (full_name / email / phone / role Select user-owner-agent-admin-banned / bio / is_verified / is_premium), statistics grid, right Account Status badges + actions Save Changes / Send Password Reset / Send Verification Email / Ban-Unban / Delete. No update logic wired.

### `/admin/validation` — Validation hub. `LIVE`
File: `app/(dashboard)/admin/validation/page.tsx`.
Queries `properties` with `owners(profiles)` for `pending`, `ml_review`, `vetting`, `duplicate_check`. Four count cards (Pending Review / ML Review / Physical Vetting / Duplicates), Pending Properties table (Property / Owner / Submitted / Status + Review to `/admin/validation/ml/:id`), Quick Links to ml / vetting / duplicates.

### `/admin/validation/ml` — ML-flagged queue. `LIVE`
File: `app/(dashboard)/admin/validation/ml/page.tsx`.
Queries `properties where ml_review`. Card with count, table Property / Owner / ML Score `ml_score` / Submitted + Review to `/admin/validation/ml/:id`.

### `/admin/validation/ml/[id]` — ML document decision. `LIVE` + `MOCK`
File: `app/(dashboard)/admin/validation/ml/[id]/page.tsx`.
Loads property + `owners(profiles)` + `property_documents where id + ml_review`, plus mock `mlAnalysis` (authenticity 85, duplicate Low, flagged Document quality + Location). Property Information (type / price / location / owner / description), Submitted Documents + View, sidebar ML Analysis bar / risk / issues / recommendation + Review Actions notes + Reject / Approve / Send to Physical Vetting.

### `/admin/validation/vetting` — Physical inspection queue. `LIVE`
File: `app/(dashboard)/admin/validation/vetting/page.tsx`.
Queries `properties where vetting`. Card with count, table Property / Owner / Location / Submitted / Status + Review to `/admin/validation/vetting/:id`.

### `/admin/validation/vetting/[id]` — Physical report review. `LIVE` + `MOCK`
File: `app/(dashboard)/admin/validation/vetting/[id]/page.tsx`.
Loads property + owners + documents `where id + vetting`, plus mock `vettingReport` (inspector John Adebayo, 2024-01-15, locationVerified true, Excellent, docs verified, 12 photos, Approve). Property Information, 12 inspection-photo placeholders + View All, sidebar Inspection Report (inspector / date / condition / docs / notes / recommendation) + Final Decision notes + Reject / Approve / Request Additional Info.

### `/admin/validation/duplicates` — Possible-duplicate queue. `LIVE`
File: `app/(dashboard)/admin/validation/duplicates/page.tsx`.
Queries `properties where duplicate_check`. Card with count, table Property / Owner / Location / Similarity Score `similarity_score` / Submitted + Review to `/admin/validation/duplicates/:id`.

### `/admin/validation/duplicates/[id]` — Duplicate comparison. `LIVE` + `MOCK`
File: `app/(dashboard)/admin/validation/duplicates/[id]/page.tsx`.
Loads property `where id + duplicate_check`, plus two mock `potentialDuplicates` (Similar 3BR 85%, Luxury Apartment 72% with location / price / owner). Left Current Property card (title / location / price / type / owner / submitted / description), right duplicate cards with match `Badge` + Compare Details, Resolution Decision notes + Mark as Duplicate-Remove / Not Duplicate-Approve / Request Clarification / Escalate.

---

## 6. Public marketplace `(public)` — 9

### `/buy` — Buy landing with live data. `LIVE`
File: `app/(public)/buy/page.tsx`.
Queries Supabase `properties where status = live, verification = verified, listing_type = for_sale limit 12`. Client-side title / address / city search. Hero `Find Dream Home`, grid `FOR SALE £price → /property/[id]` with `Bed` / `Bath` / `Ruler`.

### `/rent` — Rent landing with live data. `LIVE`
File: `app/(public)/rent/page.tsx`.
Same pattern with `status = active, verified, for_rent`. Hero `Perfect Rental`, grid `FOR RENT £price/month → /property/[id]`.

### `/sell` — Seller pitch. `STATIC`
File: `app/(public)/sell/page.tsx`.
Benefits Verified / Wide Reach / Insights / Free Valuation, four steps `01 List / 02 Verification / 03 Reach / 04 Close`, CTAs `→ /owner/list-property` and `Get Free Valuation` (no handler), stats `30K+ / 15 Days / 98%`.

### `/search` — Search entry with SEO metadata. `SEO`
File: `app/(public)/search/page.tsx`.
Server `generateMetadata(searchParams q / state / property_type / listing_type / bedrooms)` producing titles such as `3-Bed Apartments For Rent in Lagos | RealEST` plus canonical `https://realest.ng/search`. Renders `SearchPageClient`.

### `/property/[id]` — Owner-direct detail with SEO. `SEO` + `LIVE`
File: `app/(public)/property/[id]/page.tsx`.
Server `generateMetadata` via `prisma.properties where id, live, listing_source != agent` plus featured media → `title · For Sale/Rent | RealEST` + OG image. Renders `PropertyDetailClient`.

### `/listing/[id]` — Agent-listing detail with SEO. `SEO` + `LIVE`
File: `app/(public)/listing/[id]/page.tsx`.
Same as above but `where listing_source = agent` plus `agents.agency_name` / `profile.full_name` fallback `listed by verified agent`. OG `https://realest.ng/listing/:id`. Renders `ListingDetailClient`. The split exists to separate owner-direct SEO from agent-attributed SEO.

### `/agents` — Verified agent directory. `LIVE`
File: `app/(public)/agents/page.tsx`.
Server. Selects `agents where verified = true limit 50` with optional `?state` filter (`LA` / `FCT` / `OG` / `OY`). Maps to `AgentCard`, `No agents found` empty state. No marketing hero.

### `/events` — Venue-hire browse. `LIVE` + `STATIC`
File: `app/(public)/events/page.tsx`.
Queries `where active / verified / property_type = event_space`. Cards `EVENT SPACE £price/day → /property/[id]` with `capacity guests` and `amenities` chips, plus static section Weddings / Corporate / Birthday / Social with emoji.

### `/safety` — Safety education. `STATIC`
File: `app/(public)/safety/page.tsx`.
Three groups of four tips (Before Viewing / During Transactions / General Safety), eight `Red Flags` (upfront fees / pressure / untraceable payment and others), contacts Emergency `+1(555)911-REAL` / Fraud Line / `support@realest.ng`, verification value props, CTAs `→ /verification, /contact`.

---

## 7. Marketing `(marketing)` — 14

All pages below use `Header` + `Footer` except where noted. Content is static marketing copy.

### `/about` — Company story. `STATIC`
File: `app/(marketing)/about/page.tsx`.
Hero `Revolutionizing Real Estate`, Mission card (eliminate duplicates / fraud), stats `50K+ Customers / 30K+ Listed / 99% Verified / 4.9`, Story (`Problem We Saw` / `Our Solution`), Values (Trust / Community / Excellence / Passion), Team (Sarah Johnson CEO, Michael Chen CTO, Emily Rodriguez Head Verification), CTAs `→ /login, /contact`.

### `/blog` — Blog index. `MOCK`
File: `app/(marketing)/blog/page.tsx`.
Client `useState` with six Nigeria-focused mock posts, `searchQuery` + `selectedCategory` filter, Categories `All (24) / Trends (8) / Investment (6) / Home Buying (5) / Market Analysis (5)`, `Featured Articles` + `All Articles` grids `→ /blog/[slug]`, newsletter email + Subscribe, loading skeleton.

### `/blog/[slug]` — Blog article. `MOCK`
File: `app/(marketing)/blog/[slug]/page.tsx`.
Uses `useParams().slug`, mock post `Future of Real Estate…` with HTML `content` (Smart Homes / Sustainable / Urban Regen / Flexible / RealEST Role) via `dangerouslySetInnerHTML`, tags, meta author / date / readTime / views, gradient image placeholder, Save / Share buttons, author bio Adebayo Johnson, `Related Articles → /blog/[slug]`.

### `/careers` — Hiring page. `STATIC`
File: `app/(marketing)/careers/page.tsx`.
Hero `Shape Future of Real Estate`, stats `50+ Team / 15+ Countries / 4.9`, four Values cards, four hardcoded `openPositions` (Senior Full-Stack £80–120K Remote/London, Verification Specialist £35–45K London, UX/UI £50–70K Remote, Customer Success £40–55K Manchester) with requirement `Chip`s and `Apply Now` with no handler, six benefits.

### `/contact` — Contact and support. `STATIC`
File: `app/(marketing)/contact/page.tsx`.
Methods `hello@realest.ng / +1(555)123-4567 / Live Chat 9AM–6PM EST`, form name / email / subject / message with two-second fake submit → green `Message Sent Successfully`, office `123 Property Street… / Mon–Fri 9–6 EST`, three FAQs (verification / fee / response time).

### `/explore` — Browse hub. `MOCK`
File: `app/(marketing)/explore/page.tsx`.
Four categories `→ /explore/[slug]`: Houses 1250 / Apartments 890 / Hotels 340 / Offices 156. Two mock featured properties (Lekki 3BR rent ₦2.5M, Banana Island villa sale ₦15M) with `VerificationBadge geo-verified` + `PropertyStatusChip available`, CTA `→ /search`.

### `/explore/[category]` — Category listing. `MOCK`
File: `app/(marketing)/explore/[category]/page.tsx`.
Uses `useParams().category` with `categoryMap` for houses / apartments / hotels / offices. Generates three mocks per category (price / beds vary for hotels / offices), `Back to Explore`, `Filter Results` button with no logic, grid `→ /listing/[id]` with the same badges.

### `/help` — Help Center. `STATIC`
File: `app/(marketing)/help/page.tsx`.
Fake search `Search for help…`, `Popular Resources → /verification, /safety, /contact, /how-it-works`, four FAQ groups of three (Getting Started / Buying and Renting / Selling and Listing / Account and Support, 12 Q&A total), support cards Live Chat / Email / Phone, hours `Mon–Fri 9–6, Sat 10–4`.

### `/how-it-works` — Platform explainer. `STATIC`
File: `app/(marketing)/how-it-works/page.tsx`.
Four features (Verification / Direct Comm / Legal / Market Insights), `For Buyers` four steps (Search / Verify / Connect / Complete), `For Sellers` four steps (List / Verification / Reach / Close) with checklists, CTAs `→ /buy, /sell`.

### `/list-with-us` — Owner acquisition plus pricing. `STATIC`
File: `app/(marketing)/list-with-us/page.tsx`.
Four benefits, four-step process (Submit / Photography / Verification / Go Live), pricing Basic Free / Premium ₦25,000 Most Popular per listing / Enterprise Custom, three testimonials (Mrs Adebayo sold 2 wks +15%, Mr Okon leased 1 wk, Mrs Ibrahim 3 wks), CTAs `→ /dashboard/owner/listings/new, /owner/listings/new, /contact`.

### `/press` — PR and media. `STATIC`
File: `app/(marketing)/press/page.tsx`.
Four releases (£10M Series A 15 Dec 2024 / AI Inspection 28 Nov / 50K listings 10 Oct / Partnerships 5 Sep), stats `500+ Mentions / 50+ Countries`, media kit Logos / Brand Guidelines / Press Photos / Screenshots + `Download`, contact `press@realest.ng / +44 20 1234 5678`.

### `/realest-status` — Internal rebrand tracker. `INTERNAL`
File: `app/(marketing)/realest-status/page.tsx`.
Selectable Phases 1–5 (Foundation 100% / Components 95% / Navigation 85% / Patterns 100% / Visual Consistency CURRENT 95%) with progress bars and links `→ /form-showcase, /search, /property/demo, /design-showcase`. Panels for `Nigerian Market` eight items (BQ / NEPA / Naira / +234) and `Accessibility WCAG AA` eight items, stats `8 Forms / 50+ Components`. No `Header` / `Footer`.

### `/testimonials` — Social proof. `STATIC`
File: `app/(marketing)/testimonials/page.tsx`.
Six five-star verified entries (Sarah Adebayo buyer Lekki, Michael Okafor investor Abuja, Grace Nwosu seller PH, David Ibrahim agent Kano, Amara Eze buyer Enugu, John Okon developer Calabar), stats `50K+ / 4.9 / 99% / 30K+`, highlights Verified / Authentic / Trusted, CTAs `→ /register, /explore`.

### `/verification` — Trust explainer. `STATIC`
File: `app/(marketing)/verification/page.tsx`.
Stats `99.9% / 24hrs / 50K+`, four benefits (Fraud / Trust / Quality / Secure), four steps (Document / Review / Inspection / Approval), tiers Basic / Premium / Enterprise, red warning `Unverified risks`, CTAs `→ /sell, /contact`.

---

## 8. Email-links / pre-launch growth `(email-links)` — 7

Brand palette `#07402F` / `#ADF434`. These are the only non-home routes allowed in `coming-soon` lockdown.

### `/early-access` — Segmented capture. `LIVE`
File: `app/(email-links)/early-access/page.tsx`.
Picker buyer / owner / agent, firstName / lastName / email, `useEmailValidation` blocks duplicates with `already on waitlist → /refer`, `POST /api/waitlist source = early_access_*`, four perks (skip queue / three free listings / founder pricing / feedback), success `You are #position of total`.

### `/sneak-peek` — Product teaser. `STATIC`
File: `app/(email-links)/sneak-peek/page.tsx`.
Dark hero `Coming Soon / Nigerian real estate finally fixed`, six features with `undraw/*.svg` (Doc Verification / Geo-Tagging / Zero Duplicates / Agent Licensing ESVARBON + CAC / Analytics LGA / Instant Inquiries), stats `100% / 0 / 24h`, CTA `→ /early-access`. Form removed in current code.

### `/refer` — Referral hub. `LIVE`
File: `app/(email-links)/refer/page.tsx`.
Reads `?ref=` into `sessionStorage` + `GET /api/referral/resolve`, hero `Share RealEST…`, `Join & Get Link` opens `WaitlistModal`, when valid shows copyable `shareUrl` plus X / FB / LinkedIn / WhatsApp links, `Invite by email POST /api/referral/invite` with live validation, ladder 3 sneak peek / 5 move up / 10 early access / 20 Insider / 50 VIP / 100 Ambassador.

### `/waitlist` — Waitlist wrapper. `LIVE`
File: `app/(email-links)/waitlist/page.tsx`.
Thin eight-line server: `getWaitlistStats()` → `<WaitlistClient initialTotal>`. Exists to show position and count without a client fetch.

### `/poll` — Launch survey. `LIVE`
File: `app/(email-links)/poll/page.tsx`.
Server loads `prisma.poll_forms slug = realest-launch-intelligence-2026`, groups questions by six segments (buyer_renter / owner_landlord / agent / investor / developer_agency / bank_mortgage) → `PollPageClient`.

### `/poll/city` — City-vote receipt. `LIVE`
File: `app/(email-links)/poll/city/page.tsx`.
Reads `?answer` and `?ref`, `POST /api/poll/city`, hardcoded `CITIES` Lagos / Abuja / PH / Ibadan / Kano / Enugu with highlight, `Vote recorded / Thanks for voting X`, `useLocationSearch` dropdown to switch vote, CTA `→ /waitlist`.

### `/poll/[id]` — Poll result receipt. `LIVE`
File: `app/(email-links)/poll/[id]/page.tsx`.
Fetches `GET /api/poll/submission/:id`, dark hero `Poll Summary / role icon + label / emailed copy note / en-NG date`, numbered `answers` list, footer name / poll title / Ref id, link `→ /poll`.

---

## 9. Legal `(legal)` — 3

### `/privacy` — Privacy Policy. `STATIC`
File: `app/(legal)/privacy/page.tsx`.
`Last updated Dec 15 2024`, intro plus four-by-four sections (Collect / Use / Sharing / Security), `Your Rights` Access / Correct / Delete / Portability, `Cookies` Essential / Analytics / Marketing, contact `privacy@realest.ng`, `dpo@realest.ng`.

### `/terms` — Terms of Service. `STATIC`
File: `app/(legal)/terms/page.tsx`.
Sections Acceptance / Usage / Listings and Verification / Transactions (four each), Responsibilities, IP, Liability capped to 12 months of fees, Termination, Governing Law Nigeria, contact `legal@realest.ng`, `compliance@realest.ng`.

### `/cookies` — Cookie Policy. `STATIC`
File: `app/(legal)/cookies/page.tsx`.
Types Essential required / Analytics / Functional / Marketing with examples, five-row table `session_id / auth_token / _ga / theme_preference / fb_pixel` + duration / provider, manage via Browser / Banner / Third-Party, third parties Google / Social, CTA `→ /privacy`.

---

## 10. Analytics `analytics` — 6

### `/analytics` — Overview hub. `LIVE` + `MOCK`
File: `app/analytics/page.tsx`.
Server `getAnalyticsOverview()` with Supabase counts for `profiles` / `properties` / `inquiries` / `verified = approved` plus six-month `userGrowth LineChart`, four `MetricCard`s, five `NavigationTile`s to platform / monetization / engagement / validation / team. Revenue hardcoded `0`.

### `/analytics/engagement` — Engagement mock. `MOCK`
File: `app/analytics/engagement/page.tsx`.
`MetricCard` Sessions 125k / Duration 8m32s / Bounce 24.5%, `AreaChart` dailyActiveUsers seven days, `BarChart` inquiryTrends Jan–Jun, Top Viewed `/search 45.2K / /explore 32.8K / /how-it-works 28.1K / /contact 21.5K`.

### `/analytics/monetization` — Revenue mock. `MOCK`
File: `app/analytics/monetization/page.tsx`.
TotalRevenue 328K / Fees 16.4K / Fee 5%, `BarChart` revenue + fees Jan–Jun, `PieChart` Listing 45 / Premium 30 / Transaction 25, Top Earning Lekki ₦2.5M / VI ₦1.8M / Ikeja ₦1.2M.

### `/analytics/platform` — Platform growth. `LIVE` + `MOCK`
File: `app/analytics/platform/page.tsx`.
`getPlatformMetrics()` counts plus 12-month `LineChart`, `MetricCard` Users / Properties / Inquiries, Status Live 1234 / Pending 567 / Rejected 89 (hardcoded), Recent Activity feed at 2m / 5m / 10m.

### `/analytics/team` — Team mock. `MOCK`
File: `app/analytics/team/page.tsx`.
Agents 12 / Response 4.2h / Satisfaction 4.8–5, `BarChart` validations / accuracy for five agents, `RadarChart` skills Document / Location / Photo / Pricing / Compliance, Leaderboard Funmi 267–97% / Chioma 223–96% / Adebayo 245–94%.

### `/analytics/validation` — Validation mock. `MOCK`
File: `app/analytics/validation/page.tsx`.
Total 15420 / Time 2.4d / Approval 87.3%, `LineChart` mlAccuracy 92.5–94.7 Jan–Jun, `BarChart` Documents / Location / Photos / Pricing approved / rejected / pending, Queue ML 1247 / Awaiting 834 / Review 456 / Revision 123.

---

## 11. Setting consoles `setting` — 5

Dark `gray-950` system-owner consoles. All `MOCK` unless noted. Breadcrumb references `/admin`.

### `/setting` — Global Control overview. `MOCK`
File: `app/setting/page.tsx`.
Health pill `99.7%`, sidebar Global / Validation / Financials / Security / Data Lab, SVG health gauge (uptime / response / errors), `Global Activity Map LIVE 2847`, `Validation Pipeline ML 23 / Physical 8`, `Financial Snapshot ₦1.25M today`, `Active Alerts x3`, buttons to subpages.

### `/setting/data-lab` — ML and data health. `MOCK`
File: `app/setting/data-lab/page.tsx`.
Fraud Detector v2.1 accuracy 94.7 / precision / recall / F1 plus secondaries Geotag 89.3 / Duplicate 97.1 / Price 91.8 (training), Data Quality 92.4% + issues Missing Photos 234 / Addresses 156, Predictions listing 78.5 → 82.1 + Lagos +12.4 / Abuja +8.7 / PH −3.2, Performance 145ms / 1250min / 0.02%, alerts + Retrain / Report / Audit.

### `/setting/financials` — Revenue console in NGN. `MOCK`
File: `app/setting/financials/page.tsx`.
KPIs Today ₦1.25M / Week ₦8.75M / Month ₦35M / Growth 9.4%, Breakdown rental 51.4 / sales 36.6 / commercial 12 with Progress, Profitability margins 28.9 / 35 / 32.1%, Tiers landlord_2 / agent_1 / tier_10m_50m / flat_20k, Renewals rental 78.5 / sales 65.2 / commercial 82.1 + Dec 38.5M / Jan 41.2M / Feb 39.8M, alerts + Pricing Simulation / Export / Adjust Tiers.

### `/setting/security` — Access and incidents. `MOCK`
File: `app/setting/security/page.tsx`.
KPIs Active 1247 / Failed 23 / Incidents 47 / Logs 1247, Roles system_owner 1 / admin 12 / owner 234 / agent 89 / user 1456, Incidents suspicious_login / unauthorized_access / data_export + critical 2 / high 3, Audit 45k logs / compliance 98.7% / backup 4h, Access 2FA / IP-whitelist / rate-limit / geo-fence, alerts + Emergency Lockdown / Audit Report / Access Policies.

### `/setting/validation` — Verification oversight. `MOCK` + `LIVE` component
File: `app/setting/validation/page.tsx`.
ML Drift 94.7% vs baseline 96.2 + 24h bar chart (`Drifting` badge), Vetting 2.3h / 4.1h / 6.4h + utilization 78% + bottlenecks, `<ValidationQueuePanel />` (live component), Geotag 87.3% avg 45.2m with Lagos 92.1 / Abuja 89.4 / PH 85.6 / Kano 83.2 / Ibadan 86.9, alerts + Retrain / Metrics / Settings.

---

## 12. Onboarding + Demo — 7

### `/onboarding` — Supply onboarding entry. `STUB`
File: `app/onboarding/page.tsx`.
Returns `null`. Intended as the post-signup start step for owners and agents (middleware still redirects missing `owners` / `agents` rows here). Real forms live in `components/onboarding/` but are not mounted on this route.

### `/api-testing` — API QA console. `INTERNAL`
File: `app/(demo)/api-testing/page.tsx`.
1210 lines. JWT textarea + user / owner / agent / admin presets, custom method + URL + JSON tester, tabs Properties / Search / Inquiries / Uploads / Admin / Realtime hitting `/api/profile`, `/api/properties`, `/api/geocode`, `/api/inquiries`, `/api/saved-properties`, `/api/notifications`, `/api/upload/signed-url`, `/api/admin/properties`, Nigerian fields `nepa_status / has_bq / security_type`, JSON response viewer.

### `/design-showcase` — Full design catalog. `INTERNAL`
File: `app/(demo)/design-showcase/page.tsx`.
50KB+. Palette 60-30-10 `#242834 / #7D53FF / #B6FF00`, typography Lufga / Neulis Neue / Space Grotesk / JetBrains Mono, Buttons neon / violet, `StatusBadge` / `PropertyStatusChip` / `AmenityBadge` (Power / Water / Security / Internet / BQ / Parking / Pool / Gym / Generator / Inverter / Solar) + `PropertyTypeBadge`, example property cards, `ProfileDropdown` / `ProfileUpload`, 4px spacing, grid.

### `/design-test` — Token smoke test. `INTERNAL`
File: `app/(demo)/design-test/page.tsx`.
Minimal swatches, font samples, button variants and sizes, badges including BQ / Gated / Power / Water, three cards (enhanced / standard / gradient), gradients, hover and focus demos, Light / Dark toggle.

### `/form-showcase` — Form pattern library. `INTERNAL`
File: `app/(demo)/form-showcase/page.tsx`.
Grid of eight filterable patterns: property-listing six-step / user-registration / contact / advanced-search / profile-settings five-tab / property-verification five-step admin / review five-star / quick-inquiry. Live render on click (demo `console.log` / `alert`). Footer notes Nigerian states / LGAs / BQ / NEPA / Naira.

### `/map-demo` — Map harness. `INTERNAL`
File: `app/(demo)/map-demo/page.tsx`.
39 lines. Full-height `<PropertyMap showFilters showLegend>`. Lists Phase 4 goals: progressive zoom / offline cache / keyboard / contrast / mobile / ARIA.

### `/phase2-demo` — Phase 2 demo shell. `INTERNAL`
File: `app/(demo)/phase2-demo/page.tsx`.
10 lines. Lazy `dynamic(import Phase2DemoContent, ssr: false)`. Exists to demo Phase 2 marketing content in isolation.

---

## Appendix A: Gating and redirects

Source: `proxy.ts`, `lib/supabase/middleware.ts`, `lib/appMode.ts`, `next.config.mjs`.

* Modes via `NEXT_PUBLIC_APP_MODE` (default `full-site`): `coming-soon`, `full-site`, `demo`, `development`.
* `coming-soon` lockdown allows only `/`, `/sneak-peek`, `/early-access`, `/refer`, `/waitlist`, `/poll` (+ `/poll/[id]`), `/not-found`, plus `/api/waitlist`, `/api/poll/*`, `/api/referral/*`. Bearer-authed `/api/*` passes through. Everything else rewrites to `/not-found`.
* Auth enabled in all modes except `coming-soon` (unless release date passed).
* Guest-only `/login`, `/register`, `/forgot-password` redirect confirmed users by role (owner/agent → `/onboarding`, admin → `/admin`).
* Protected prefixes `/admin`, `/agent`, `/owner`, `/profile`, `/onboarding` redirect to `/login` when signed out, to `/success` when email unconfirmed, and owners/agents without onboarding rows to `/onboarding`.
* Branch map: `main → coming-soon`, `staging → full-site`, `develop → development`.
* Path redirects in `next.config.mjs`: `/properties/:id → /property/:id`, `/properties → /search`, `/owner/properties* → /owner/listings*`, `/owner/billing/:invoiceNumber → /owner/billing`, `/settings/:path* → /setting/:path*`, `/admin/vetting/tasks/:id → /admin/validation/vetting/:id`, `/support → /help`, `/list → /owner/list-property`, `/status → /realest-status`, `/join → /register`, `/unsubscribe → /profile/notifications`, `/admin/setup-password → /setup-password`.

---

## Appendix B: Build state — live vs mock vs stub

| State | Pages | Notes |
|---|---|---|
| `LIVE` | Auth (8), owner home + inbox + agent + profile favorites/inquiries (wired reads), admin queues + campaigns + users + waitlist, public buy/rent/agents/events, email-links capture + poll + referral, analytics overview/platform (counts) | Trust path works end to end for reads; writes vary by route |
| `MOCK` | Owner analytics/billing/premium/listings + wizard review + edit/media/docs, admin CMS/content/settings/support/users-detail, marketing blog/explore, analytics engagement/monetization/team/validation, all five setting consoles | Renders real layout with hardcoded numbers; safe to demo, not safe to treat as data |
| `STUB` | `/onboarding`, `/profile/notifications`, `/profile/change-password` | Null page or local-state-only form; middleware and nav already point here, wiring is the gap |
| `INTERNAL` | `/realest-status`, six `(demo)` pages, `/api-testing` | Keep out of sitemap and lockdown allow-list |
| `STATIC` / `SEO` | Legal (3), most marketing, `/search`, `/property/[id]`, `/listing/[id]` | No wiring gap; content or metadata wrappers by design |

Known gaps worth sizing next: mount onboarding forms on `/onboarding`; wire notification prefs and password change; replace owner listing mocks with Prisma reads; add persistence to admin settings/amenities/categories/monetization/support/content; add handlers to dead CTAs (`Get Free Valuation`, `Apply Now`, newsletter, chat send, export/download buttons); confirm `/sell` pricing vs `/owner/premium` ₦9,999 vs `/list-with-us` ₦25,000 copy.

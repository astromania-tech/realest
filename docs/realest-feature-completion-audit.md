# RealEST Feature Completion Audit

Date: September 1, 2026

## Staging Branch Check

This document was checked against the remote `origin/staging` branch on September 1, 2026.

Staging commit checked:

- `fde7bef` - Merge branch `main` into `staging`

Result:

- The feature map is still valid for staging.
- The same major app routes, API routes, Prisma models, and TODO/mock areas are present.
- No meaningful code difference was found between the current `main` branch and `origin/staging` during this review.
- These audit docs are not yet present on `origin/staging`, so they still need to be added through the normal team workflow if the team wants them available there.

Possible additions from the staging check:

- Add a Jira mapping section for specific backlog items when the team shares more tickets.
- Add a launch readiness owner for each feature area.
- Add a "validated by QA" column once testing starts.
- Add links from each feature area to the matching Jira epic or ticket.

## 1. Overall Completion Estimate

These estimates are based on code inspection, routes, APIs, database models, docs, and TODO/mock markers.


| Area                                 | Estimate |
| ------------------------------------ | -------- |
| Product screens and feature coverage | 70%      |
| Backend/API coverage                 | 65%      |
| Production readiness                 | 45%      |
| Testing and QA readiness             | 25%      |
| Overall realistic completion         | 60%      |


## 3. Technology and Structure

### Frontend

RealEST uses:

- Next.js 16
- React 19
- Tailwind CSS v4
- HeroUI v3
- Some Shadcn UI components
- React Hook Form and Zod for forms and validation
- Leaflet and Google Maps tools for map/location features

The app is structured with the Next.js App Router. Routes are grouped by area:

- `app/(auth)` for login, register, reset password, OTP, and verification
- `app/(public)` for public marketplace pages
- `app/(marketing)` for marketing/content pages
- `app/(dashboard)` for owner, agent, admin, and profile pages
- `app/(email-links)` for waitlist, referral, poll, and campaign flows
- `app/api` for backend API routes



### Backend

The backend is built inside the Next.js app using API routes. It uses:

- Prisma
- Supabase PostgreSQL
- Supabase Auth
- Supabase Storage
- Resend for email
- PostgreSQL-backed validation jobs

There is no separate backend service yet. The current app works as a full-stack Next.js application.

### Database

The Prisma schema includes models for:

- users and profiles
- owners and agents
- properties
- property details
- property documents
- property media
- inquiries
- saved properties
- reviews
- notifications
- payments
- waitlist
- polls
- email campaigns
- validation jobs
- referrals
- rewards
- admin audit logs

Database structure already supports a wide product vision.

## 4. Feature Completion Table


| Feature Area                       | Current Status    | Completion | Notes                                                                                                |
| ---------------------------------- | ----------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| Public website and marketing pages | Partly done       | 75%        | Many pages exist, but some content is still static or placeholder.                                   |
| Property search and discovery      | Mostly done       | 70%        | Search pages, filters, listing pages, and APIs exist. Map/data integration still needs work.         |
| Property listing creation          | Partly done       | 60%        | APIs and validation exist, but the owner multi-step UI still has TODOs.                              |
| Property media and document upload | Partly done       | 55%        | Models and routes exist, but some upload UI actions are not fully connected.                         |
| Property verification and vetting  | Partly done       | 60%        | Admin validation flows exist, but ML validation is still placeholder/simulated in docs.              |
| Admin dashboard                    | Mostly done       | 70%        | Broad admin routes exist for users, agents, validation, emails, support, CMS, and settings.          |
| Auth and account access            | Mostly done       | 80%        | Login, register, reset password, OTP, setup password, and verification pages exist.                  |
| Onboarding                         | Not fully done    | 40%        | Owner and agent onboarding components exist, but the main onboarding page is not wired.              |
| User profile                       | Partly done       | 60%        | Profile, edit profile, favorites, inquiries, and notifications exist. Some actions still have TODOs. |
| Inquiries and lead flow            | Partly done       | 65%        | Inquiry APIs and owner response routes exist. Notifications still need integration.                  |
| Waitlist and referrals             | Mostly done       | 80%        | Waitlist, referrals, ranking, and rewards structure exist. Needs scale testing.                      |
| Polls and engagement               | Mostly done       | 75%        | Poll pages, models, and submission APIs exist. Needs production testing.                             |
| Email campaigns                    | Mostly done       | 75%        | Admin campaign routes, templates, previews, and audience sync exist. Needs background job hardening. |
| Analytics and reporting            | Partly done       | 50%        | Many analytics pages exist, but some metrics are placeholder.                                        |
| Payments and monetization          | Early stage       | 30%        | Payment model and monetization settings exist, but full payment flow is not clear yet.               |
| Notifications                      | Early/partly done | 45%        | Notification model and API exist, but important notification sends are still TODO.                   |
| API documentation                  | Mostly done       | 80%        | OpenAPI generation and API docs exist. Needs regular sync with route behavior.                       |
| Security and permissions           | Partly done       | 60%        | Role checks and middleware exist, but route-level hardening and tests are still needed.              |
| Testing and QA                     | Weak              | 25%        | Some smoke scripts exist, but `npm test` currently does not run real tests.                          |
| Background jobs and queues         | Partly done       | 50%        | Validation worker exists, but there is no Redis or message broker yet.                               |




## 5. Feature Details



### 5.1 Public Website and Marketing



Implemented:

- Home page
- About page
- Contact page
- Careers page
- Help page
- Press page
- How it works page
- List with us page
- Testimonials page
- Verification page
- RealEST status page
- Terms, privacy, and cookies pages
- Blog routes
- Explore routes

Not fully done:

- Blog pages still use mock data.
- Explore pages still use mock data in some places.
- Some team/testimonial images are placeholders.
- Content management is not fully proven end-to-end.

Completion estimate: 75%

### 5.2 Property Search and Discovery

This is one of the core parts of the product.

Implemented:

- Public search page
- Buy page
- Rent page
- Sell page
- Property detail page
- Listing detail page
- Agent public page
- Property API routes
- Search API route
- Saved property route
- Favorites route
- Reviews route
- Location/geocode routes

Not fully done:

- Map component still has TODOs to replace some calls with actual APIs.
- Some fallback images are placeholders.
- Real-world search performance still needs testing with larger data.
- Geospatial search should be tested with enough real property records.

Completion estimate: 70%

### 5.3 Property Listing Creation and Management

RealEST supports listing creation from both owner and agent areas.

Implemented:

- Owner listing routes
- Agent property routes
- Property creation API
- Dashboard listing API
- Property validation schema
- Duplicate-check routes
- Property edit/detail routes
- Listing renew route

Not fully done:

- Owner multi-step listing form still has TODOs for saving progress.
- Location step says map integration is coming soon.
- Media step still has TODOs for upload.
- Document step still has TODOs for upload.
- Review step still has TODOs for final submit.
- Some owner listing detail pages use mock data.

Completion estimate: 60%

### 5.4 Media and Document Upload



Implemented:

- `property_media` model
- `property_documents` model
- Media API routes
- Document API routes
- Upload signed URL route
- Storage-oriented flow in the backend
- Admin document validation route

Not fully done:

- Some upload pages still use mock data.
- Some upload actions are still TODO.
- Delete media/document actions are still TODO in some UI pages.
- Setting featured image still needs API wiring in some UI pages.
- Document upload route has a TODO to trigger ML validation.

Completion estimate: 55%

### 5.5 Verification, ML Validation, and Vetting



Implemented:

- Validation admin pages
- Duplicate validation pages
- ML validation pages
- Physical vetting pages
- Validation API routes
- Validation job model
- Validation worker script
- Admin routes for vetting and ML updates
- Duplicate resolution route
- Document/image validation routes
- CAC search route

Not fully done:

- Docs still describe ML as placeholder/simulated in some areas.
- Real ML service integration is not complete.
- The physical vetting operation flow needs more clarity.
- Vetting team mobile app is not implemented.
- Notifications after approval/rejection are still TODO in some places.
- Status transitions need to be reviewed and made consistent across the app.

Completion estimate: 60%

### 5.6 Admin Dashboard



Implemented:

- Admin dashboard landing page
- User management
- Agent management
- Sub-admin management
- Property validation
- Duplicate review
- ML review
- Physical vetting
- Email campaign management
- CMS-style pages
- Support pages
- Settings pages
- Admin analytics pages
- Audit log model

Not fully done:

- Some admin areas may still depend on static or incomplete data.
- Permission checks need a route-by-route review.
- Settings pages need clearer persistence.
- Support/chat workflows need production validation.
- Analytics data needs to be confirmed as real and complete.

Completion estimate: 70%

### 5.7 Auth and User Accounts

The account system has a strong foundation.

Implemented:

- Login
- Register
- OTP
- Forgot password
- Reset password
- Setup password
- Verify account
- Success page
- Signup API
- Forgot/reset password APIs
- Referral attribution during auth
- Waitlist context sync during auth

Not fully done:

- The resend verification flow should be reviewed.
- Edge cases need testing.
- Auth-related emails depend on correct environment variables.
- Full QA coverage is missing.

Completion estimate: 80%

### 5.8 Onboarding



Implemented:

- Owner onboarding component
- Agent onboarding component
- Role-aware onboarding idea exists in the app structure

Not fully done:

- Main onboarding page currently returns nothing.
- Onboarding is not fully connected to user state.
- Onboarding completion flow needs to be wired.
- The app should clearly know when a user has completed onboarding.

Completion estimate: 40%

### 5.9 User Profile



Implemented:

- Profile page
- Edit profile page
- Favorites page
- My inquiries page
- Notifications page
- Change password page
- Profile API
- Saved properties API

Not fully done:

- Notification settings save logic is still TODO.
- Password change logic is still TODO.
- Profile stats are mocked in one profile view.
- More permission and data ownership checks should be tested.

Completion estimate: 60%

### 5.10 Inquiries and Messaging



Implemented:

- Public inquiry API
- Guest inquiry API
- Owner inquiry dashboard routes
- Owner inquiry response route
- Inquiry close route
- Inquiry detail routes
- Contact owner/agent forms on listing pages

Not fully done:

- Notification sending is still TODO.
- Email alerts for inquiry events need to be confirmed.
- Agent-owned property inquiry flow should be reviewed.
- There is no full message broker or async queue for high-volume notifications.

Completion estimate: 65%

### 5.11 Waitlist, Referrals, and Rewards



Implemented:

- Waitlist page and API
- Referral invite API
- Referral resolve API
- Referral profile route
- Referral event model
- Reward catalog model
- Reward entitlement model
- Reward redemption model
- First listing waiver redemption route
- Waitlist rank history model
- Email-link referral pages

Not fully done:

- Ranking should be tested for performance as data grows.
- Abuse prevention should be reviewed.
- Reward business rules should be confirmed with product.

Completion estimate: 80%

### 5.12 Polls and Engagement

Polls are implemented as a structured engagement feature.

Implemented:

- Poll pages
- City poll page
- Poll detail page
- Poll catalog API
- Poll submit API
- Poll submission detail API
- Poll response and submission models
- Poll analytics route

Not fully done:

- Needs testing with real campaign traffic.
- Needs product rules for poll lifecycle and reporting.
- Admin analytics should be checked against real data.

Completion estimate: 75%

### 5.13 Email Campaigns



Implemented:

- Admin email campaign pages
- New campaign page
- Campaign detail page
- Email render route
- Email preview route
- Send test route
- Campaign send route
- Recipients route
- Audience sync route
- React Email templates
- Resend integration

Not fully done:

- Bulk sending should use a stronger queue/retry system before high volume.
- Build/runtime depends on Resend environment variables.
- Need delivery status tracking and failure handling.
- Audience sync should be tested with real data.

Completion estimate: 75%

### 5.14 Analytics and Reporting



Implemented:

- Admin analytics overview route
- Poll analytics
- Referral analytics
- General analytics pages
- Platform analytics page
- Engagement analytics page
- Monetization analytics page
- Team analytics page
- Validation analytics page

Not fully done:

- Some revenue metrics are placeholder because there is no full transaction table yet.
- Event tracking is not clearly complete.
- Dashboards need to be checked against real product questions.
- Data definitions should be agreed with product.

Completion estimate: 50%

### 5.15 Payments and Monetization



Implemented:

- Payment model
- Owner billing page
- Owner premium page
- Admin monetization settings page
- First listing waiver reward flow

Not fully done:

- No clear full payment provider integration was found.
- No complete transaction lifecycle is visible yet.
- Billing invoices are redirected to billing overview because invoice detail is not built.
- Revenue analytics are placeholder.

Completion estimate: 30%

### 5.16 Notifications



Implemented:

- Notification model
- Notification API route
- Notification profile page

Not fully done:

- Important events still have TODOs for sending notifications.
- Inquiry notifications are not fully wired.
- Property approval/rejection notifications are not fully wired.
- Realtime notifications are not clearly complete.

Completion estimate: 45%

### 5.17 API Documentation



Implemented:

- API docs route
- OpenAPI JSON route
- API generation scripts
- API docs verification script
- Endpoint scaffold script
- Generated API spec flow

Not fully done:

- Docs need to stay synced with route changes.
- Some older docs still mark routes as TODO, even though some route files now exist.
- API behavior should be verified against real requests.

Completion estimate: 80%

### 5.18 Security, Access Control, and Production Hardening



Implemented:

- Auth middleware
- User roles
- Owner, agent, admin, and user route areas
- Admin-only API patterns
- Prisma-based server data access
- Environment setup documentation

Not fully done:

- Route-by-route authorization should be reviewed.
- Prisma service access can bypass Supabase RLS if not carefully guarded.
- TypeScript build errors are currently ignored in Next config.
- Rate limiting is not strong enough for production scale.
- More audit logging may be needed around admin actions.

Completion estimate: 60%

### 5.19 Testing and QA



Implemented:

- Route lockdown smoke script
- Validation smoke script
- Full listing e2e script
- API docs verification script
- Filename check script

Not fully done:

- `npm test` currently only prints `no tests`.
- There is no strong unit test suite.
- There is no strong integration test suite.
- Critical flows need automated coverage.
- Role-based permission tests are needed.

Completion estimate: 25%

### 5.20 Background Jobs, Redis, and Message Broker

RealEST has a basic background job pattern, but not a mature queue system yet.

Implemented:

- `property_validation_jobs` model
- Validation worker script
- API routes for validation jobs
- Retry route for failed validation jobs
- Process route for validation jobs

Not implemented:

- Redis
- BullMQ or similar queue
- RabbitMQ, Kafka, or another message broker
- Strong async email queue
- Strong retry/dead-letter queue
- Distributed rate limiting

Do we need Redis or a message broker now?

For launch, RealEST can probably continue with the current PostgreSQL-backed validation jobs if usage is low and the team keeps the scope controlled.

For growth, RealEST will likely need Redis or a proper queue system for:

- email campaign sending
- inquiry notifications
- validation processing
- ML document processing
- retry handling
- rate limiting
- background analytics jobs

Completion estimate: 50%

## 6. Launch-Ready Features



### Public site basics



- Main public pages exist.
- Legal pages exist.
- Core marketplace pages exist.
- The app has a good visual foundation.

Remaining launch checks:

- Replace placeholder images.
- Confirm all page copy.
- Remove demo-only pages from public navigation if needed.



### Auth basics



- Login, register, reset password, setup password, OTP, and verification screens exist.
- Auth APIs exist.
- Supabase Auth is already part of the architecture.

Remaining launch checks:

- Test all auth emails through Doppler-provided env values.
- Test expired/invalid links.
- Test failed login and reset flows.



### Property browsing basics

Why it is close:

- Search, buy, rent, listing detail, and property detail pages exist.
- Property APIs exist.
- Public data fetching patterns exist.

Remaining launch checks:

- Confirm search results only show approved/live properties.
- Test property detail page with real data.
- Confirm empty states and error states.



### Waitlist and referrals

Why it is close:

- Waitlist routes and referral routes exist.
- Reward structure exists.
- Email-link pages exist.

Remaining launch checks:

- Test ranking with real data.
- Test duplicate signups.
- Confirm referral rules with product.



### Email templates and basic campaign tooling

Why it is close:

- Templates exist.
- Preview and send-test routes exist.
- Campaign pages and APIs exist.

Remaining launch checks:

- Confirm Resend env values.
- Test audience sync.
- Avoid large sends until queue/retry is stronger.



## 7. Needs Integration



### Owner listing creation

What exists:

- Multi-step pages exist.
- Backend property creation exists.
- Validation schema exists.

What needs integration:

- Save each step.
- Upload media.
- Upload documents.
- Submit final listing.
- Show real listing status after submit.



### Media and documents

What exists:

- API routes and models exist.
- Upload signed URL route exists.

What needs integration:

- Connect UI upload actions to the real API.
- Connect delete actions.
- Connect set-featured image action.
- Trigger validation after document upload.



### Onboarding

What exists:

- Owner and agent onboarding components exist.

What needs integration:

- Wire the main onboarding route.
- Save onboarding state.
- Redirect users based on onboarding completion.



### Notifications

What exists:

- Model and API exist.

What needs integration:

- Send notification when inquiry is created.
- Send notification when owner/agent responds.
- Send notification when property is approved or rejected.
- Save user notification settings.



### Admin settings

What exists:

- Admin settings pages exist.

What needs integration:

- Persist settings.
- Define which settings are real system config and which are UI-only.
- Protect settings behind admin permissions.



### Analytics

What exists:

- Analytics pages and routes exist.

What needs integration:

- Connect all metrics to real data.
- Define product-level metrics clearly.
- Add event tracking where needed.



## 8. Needs Cleanup



### Mock and placeholder data

Examples found:

- Blog pages use mock posts.
- Explore pages use mock properties.
- Owner listing detail/media/document pages use mock data.
- Profile stats are mocked.
- Settings page uses mock system data.
- Some images use placeholder URLs.

Recommended cleanup:

- Replace mock data with API calls.
- Mark demo-only pages clearly.
- Remove mock data from production routes.



### TypeScript build setting

Current concern:

- Next config currently ignores TypeScript build errors.

Why it matters:Why it matters:Why it matters:Why it matters:Why it matters:Why it matters:Why it matters:

- This can hide real production issues.
- It makes the build pass even when type safety is broken.

Recommended cleanup:

- Fix TypeScript errors.
- Turn `ignoreBuildErrors` off before production launch.



### UI library split

Current concern:

- The project uses HeroUI, Shadcn, Radix, and other UI pieces.
- The component migration doc says Shadcn still dominates the component layer.

Why it matters:

- More UI libraries can increase bundle size.
- It can make the design system harder to maintain.

Recommended cleanup:

- Continue moving high-traffic pages toward the selected design system.
- Keep Shadcn only where the team has agreed it is needed.



### Status naming

Current concern:

- Some areas use different property status names and transitions.

Why it matters:

- Verification depends on clear status changes.
- Admin and owner screens need to agree on what each status means.

Recommended cleanup:

- Define one property lifecycle.
- Apply it across schema, APIs, UI, and docs.



### Old or stale docs

Current concern:

- Some docs still mark routes as TODO even when route files now exist.

Why it matters:

- New engineers may not know which docs are current.

Recommended cleanup:

- Mark old docs as historical.
- Keep one current source of truth for product and engineering status.



## 9. Future Phase

These features should not block an MVP unless product says otherwise.

### Real ML validation service

Current state:

- Validation structure exists.
- Placeholder/simulated ML is still described in docs.

Future work:

- Pick the real ML/OCR service.
- Process documents in background.
- Store confidence scores and findings.
- Add manual review fallback.



### Vetting team mobile app

Current state:

- Admin vetting pages exist.
- A dedicated vetting mobile app is not implemented.

Future work:

- Build mobile flow for field agents.
- Capture GPS, timestamps, photos, notes, and final decision.



### Advanced duplicate detection

Current state:

- Duplicate routes and admin pages exist.

Future work:

- Image hashing.
- Fuzzy address matching.
- Geospatial clustering.
- Better confidence scoring.



### Full payments and monetization

Current state:

- Payment model exists.
- Monetization settings exist.
- Full payment lifecycle is not complete.

Future work:

- Choose payment provider.
- Add checkout/payment flow.
- Add invoices.
- Add transaction history.
- Connect monetization analytics.



### Strong async infrastructure

Current state:

- PostgreSQL-backed jobs exist.
- No Redis or message broker exists.

Future work:

- Add Redis/BullMQ or another queue system when volume grows.
- Move email campaigns, notifications, ML jobs, and retries into background workers.



### Advanced analytics

Current state:

- Analytics pages exist.
- Some metrics are placeholder.

Future work:

- Define events.
- Track funnels.
- Track owner/agent conversion.
- Track verification turnaround time.
- Track inquiry-to-response rate.



## 10. Recommended MVP Focus

The best MVP focus should be the main product loop:

1. A user can sign up and complete onboarding.
2. An owner or agent can create a listing.
3. The listing can include location, media, and documents.
4. Admin can review and approve or reject the listing.
5. Approved listings appear in public search.
6. A user can send an inquiry.
7. The owner or agent can respond.
8. The user and owner/agent receive the right notifications.

If this loop is working well, RealEST will feel like a real marketplace even if some future features are not ready yet.

## 11. Recommended Short-Term Work Plan



### Priority 1: Finish the core listing flow

Work needed:

- Wire owner listing step saving.
- Wire document upload.
- Wire media upload.
- Wire final submit.
- Show submitted listing in owner dashboard.
- Confirm property status after submit.

- This is the heart of the product.



### Priority 2: Finish onboarding

Work needed:

- Wire the onboarding route.
- Save onboarding completion.
- Redirect users correctly by role.

Why:

- Without onboarding, the role-based experience is incomplete.



### Priority 3: Finish inquiry notifications

Work needed:

- Notify owner/agent when inquiry is created.
- Notify user when owner/agent responds.
- Respect notification settings.

Why:

- A marketplace needs fast communication.



### Priority 4: Clean up mock data from launch paths

Work needed:

- Replace mock owner listing data.
- Replace mock media/document data.
- Replace mock profile stats.
- Replace mock blog/explore data or hide those pages from launch.

Why:

- Mock data can make the product look more complete than it really is.



### Priority 5: Add basic tests around core flows

Work needed:

- Auth flow tests.
- Listing creation tests.
- Admin approval tests.
- Search visibility tests.
- Inquiry tests.
- Permission tests.

Why:

- The product has many roles, so regressions can happen easily.



## 12. Main Risks



### The product is broad

There are many features in the app already. This is good, but it also means the team can spread effort across too many areas at once.

Recommendation:

- Protect the MVP loop first.
- Treat other features as launch support or future phase.



### Some features look complete from the UI but are not complete in behavior



Several pages exist, but some still use mock data or TODO comments.

Recommendation:

- Track feature completion by end-to-end behavior, not by page existence.



### Testing is behind the product size

The codebase has many user roles and admin actions, but the test setup is still light.

Recommendation:

- Start adding tests for new work immediately.
- Add focused tests for the most important existing flows.



### Background processing is still basic

Email campaigns, notifications, ML validation, and retries will need better background processing as usage grows.

Recommendation:

- Do not add Redis/message broker too early if launch traffic is small.
- Plan for Redis or a queue once campaigns, validation jobs, or notifications increase.



## 13. Final View

RealEST already has a strong foundation and a lot of product thinking in the codebase.

The product is not at zero. It is also not fully done.

The right way to manage it now is to separate work clearly:

- Launch-ready: features that only need final QA and small cleanup.
- Needs integration: features with screens and APIs that are not fully connected.
- Needs cleanup: features with mock data, TODOs, or inconsistent behavior.
- Future phase: features that are valuable but should not block MVP.

My recommendation is to focus the next engineering effort on completing the core marketplace loop before expanding the product further.

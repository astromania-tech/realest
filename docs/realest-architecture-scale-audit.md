# RealEST Architecture, Scale, and Infrastructure Audit

Date: August 31, 2026

Scope: This audit is only for the `realest` codebase.

This is a practical engineering review of what the project currently has, what is missing, where scale risks may appear, and what we should plan for as traffic grows.

## 1. Short Summary

RealEST is already more than a basic property listing app. It is a marketplace with public discovery, auth, role-based dashboards, listing management, validation workflows, email operations, referrals, waitlist, polls, admin tooling, and reporting.

The current architecture can work for early usage, but the product has enough background work that we should plan for Redis and a real job/message system before traffic grows too much.

My view:

- For 100 to 500 active users, the current setup can work if Supabase, Vercel, Resend, and Doppler are configured properly.
- For 1,000 active users, we should add Redis for rate limiting and caching, and we should improve background job handling.
- For 5,000 active users, we should not rely only on in-memory rate limiting or a simple polling worker. We should use a proper queue/job system, stronger database indexing, better observability, and clear worker deployment.

## 2. What The Project Currently Has

### Product areas

The app currently includes:

- public search and property discovery
- property detail pages
- buy, rent, sell, agents, events, safety, and marketing pages
- authentication flows
- onboarding flows
- profile dashboard
- owner dashboard
- agent dashboard
- admin dashboard
- listing creation and management
- property media and document upload
- inquiry flows
- saved properties
- notifications
- waitlist
- referral and rewards system
- poll system
- admin validation workflows
- email campaign tooling
- OpenAPI documentation generation

### Frontend framework

The frontend is built with:

- Next.js 16
- React 19
- Tailwind CSS 4
- HeroUI
- Radix UI components
- React Hook Form
- Leaflet and React Leaflet for maps
- Recharts for charts

This is a modern frontend stack and should be fine for the product. The main frontend concern is not the framework. The main concern is keeping the dashboards and admin flows clean as the product grows.

### Backend framework

The backend is mostly handled through Next.js API routes.

Current API surface:

- 90 API route handlers under `app/api`
- public property APIs
- auth APIs
- dashboard APIs
- admin APIs
- email APIs
- validation APIs
- referral and waitlist APIs
- system health/status APIs
- upload APIs

This is a large API surface for a single Next.js app. It is okay for now, but as the team grows, we should be careful that the app does not become hard to reason about.

### Database and data access

The database is Supabase Postgres.

The app uses:

- Supabase Auth
- Supabase Storage
- Supabase client
- Prisma
- Supabase Edge Functions

The Prisma schema currently has 28 models and 1 enum.

Main data models include:

- `users`
- `profiles`
- `owners`
- `agents`
- `properties`
- `property_details`
- `property_documents`
- `property_media`
- `inquiries`
- `saved_properties`
- `reviews`
- `notifications`
- `waitlist`
- `referral_events`
- `reward_catalog`
- `reward_entitlements`
- `reward_redemptions`
- `poll_forms`
- `poll_questions`
- `poll_submissions`
- `poll_submission_answers`
- `email_campaigns`
- `property_validation_jobs`
- `admin_audit_log`
- `payments`
- `kyc_requests`

The schema already covers marketplace, verification, waitlist, referrals, rewards, polls, email campaigns, and admin audit logging.

## 3. Do We Have A Message Broker?

No, not in the usual sense.

I did not find a real external message broker such as:

- RabbitMQ
- Kafka
- SQS
- BullMQ
- Redis Streams

What the project currently has is a database-backed job table:

- `property_validation_jobs`

The validation worker polls the app every few seconds through:

- `scripts/validation-worker.mjs`
- `app/api/admin/validation/jobs/process/route.ts`
- `lib/validation/validation-job-worker.ts`

So the current setup is closer to a simple Postgres job queue than a true message broker.

### Do we need a message broker?

Yes, but not immediately for tiny traffic.

For early usage, the current Postgres-backed queue can work if the number of validation jobs is low.

But RealEST has several workflows that are naturally background jobs:

- document validation
- image validation
- duplicate checks
- email confirmations
- referral notifications
- admin notifications
- campaign sends
- audience sync
- ranking recomputation
- upload processing
- future payment/reward workflows

As these grow, doing too much inside request handlers or simple polling will become risky.

### Recommendation

Use stages:

1. Short term: keep the Postgres job table, but make it safer and more efficient.
2. Near term: add a proper background job layer for validation and emails.
3. Later: split long-running validation work into a dedicated worker service.

Good options:

- Supabase/Postgres job queue if we want to stay close to the current stack
- Upstash QStash if we want serverless HTTP jobs
- BullMQ with Redis if we want stronger worker control
- SQS if we move deeper into AWS-style infrastructure

For this project, I would start simple: Redis for rate limiting/cache first, then a proper queue for validation and email jobs.

## 4. Do We Have Redis?

No.

I did not find Redis or Upstash packages in the app dependencies.

There is also an in-memory rate limiter in the waitlist API. That only works inside one running server instance. It does not work well across serverless deployments or multiple instances.

### Do we need Redis?

Yes, I think we will need Redis as the product grows.

Redis would be useful for:

- global rate limiting
- caching popular search results
- caching property detail pages
- short-lived session or token helper data
- temporary upload state
- queue state if we use BullMQ
- deduping repeated background jobs
- basic counters and throttles

### When should we add Redis?

Recommended timing:

- 100 active users: not required
- 500 active users: useful, especially for rate limiting
- 1,000 active users: recommended
- 5,000 active users: needed

For a serverless Next.js app, Upstash Redis is a good fit because it has HTTP-based access and works well with Vercel-style deployments.

Current Upstash Redis pricing shows:

- Free: 256 MB data, 10 GB bandwidth, 500k monthly commands
- Pay as you go: $0.20 per 100k commands
- Fixed plan: starts around $10/month

Source: https://upstash.com/pricing/redis

## 5. User Scale Planning

Important note: "active users" can mean two things.

- Monthly active users: users who log in or use the app in a month
- Concurrent active users: users online at the same time

Supabase Auth pricing is based on monthly active users, but infrastructure stress is more tied to concurrent users, search traffic, uploads, and validation jobs.

The table below assumes normal marketplace usage, not all users uploading files at the same time.

| Scale | What It Means | Current Setup | What We Need |
|---|---|---|---|
| 100 active users | Small beta or internal launch | Should be fine | Supabase Pro, Doppler, Resend, basic monitoring |
| 500 active users | Early real usage | Mostly fine | Add Redis rate limiting, review slow routes, verify indexes |
| 1,000 active users | Real product traction | Needs hardening | Redis, better caching, queue cleanup, stronger logs, test key flows |
| 5,000 active users | Growing marketplace | Current setup will need upgrades | Dedicated worker, proper job queue, DB tuning, storage/egress monitoring, stronger observability |
| 10,000+ active users | Larger marketplace | Needs planned scale architecture | read replicas if needed, search strategy, queue system, CDN/storage tuning, clear service boundaries |

### 100 active users

Expected needs:

- Supabase Pro can handle this
- Micro or Small compute should be enough
- No Redis required yet
- Current validation worker can work
- Basic admin/manual operations are okay

Main thing to watch:

- environment setup
- auth flow
- listing submission
- email sending
- file uploads

### 500 active users

Expected needs:

- Supabase Pro still enough
- Small compute is safer than Micro
- Redis becomes useful for rate limiting
- Add simple caching for repeated search/filter queries
- Watch database query volume

Main thing to watch:

- search endpoint performance
- waitlist/referral writes
- validation job backlog
- email send throttling

### 1,000 active users

Expected needs:

- Supabase Pro still likely enough from a pricing quota view
- Medium compute may be needed depending on query load
- Redis should be added
- Background jobs should not depend only on request lifecycle
- Search should be tested with realistic property volume

Main thing to watch:

- Prisma connection behavior
- slow queries
- storage bandwidth
- Resend limits
- file upload size and processing time

### 5,000 active users

Expected needs:

- Supabase Pro can still fit MAU pricing, but compute may need Medium or Large
- Redis should be required
- A real job queue should be used for validation and emails
- Worker deployment should be explicit
- Rate limits should cover auth, waitlist, inquiries, uploads, and admin actions
- More detailed monitoring should be in place

Main thing to watch:

- concurrent database connections
- large search/filter queries
- media storage growth
- egress from property images
- validation job backlog
- email campaign load

## 6. Supabase Pricing Estimate

Current official Supabase pricing says:

- Free includes 50,000 monthly active users, 500 MB database, 5 GB egress, and 1 GB file storage
- Pro starts at $25/month
- Pro includes 100,000 monthly active users
- Pro includes 8 GB database disk per project, then $0.125 per GB
- Pro includes 250 GB egress, then $0.09 per GB
- Pro includes 100 GB file storage, then about $0.0213 per GB
- Pro includes 2 million Edge Function invocations, then $2 per million
- Pro includes 5 million Realtime messages, then $2.50 per million
- Pro includes 500 Realtime peak connections, then $10 per 1,000

Sources:

- https://supabase.com/pricing
- https://supabase.com/docs/guides/platform/billing-on-supabase
- https://supabase.com/docs/guides/platform/manage-your-usage/compute
- https://supabase.com/docs/guides/storage/pricing
- https://supabase.com/docs/guides/realtime/limits

### Estimated Supabase monthly cost

These are rough estimates for one production project.

| Scale | Suggested Supabase Plan | Suggested Compute | Estimated Supabase Cost |
|---|---|---|---|
| 100 active users | Pro | Micro | ~$25/month |
| 500 active users | Pro | Small | ~$30/month |
| 1,000 active users | Pro | Small to Medium | ~$30 to ~$75/month |
| 5,000 active users | Pro | Medium to Large | ~$75 to ~$126/month |
| 10,000+ active users | Pro or Team | Large+ | ~$126+/month, depending on traffic and storage |

Why the cost does not jump from 100 to 5,000 users:

Supabase Pro includes 100,000 monthly active users. So for 100, 500, 1,000, and 5,000 monthly active users, the auth MAU charge should still be $0 extra.

The likely cost drivers will be:

- database compute
- file storage
- image/media egress
- realtime connections/messages
- Edge Function usage
- log drains
- point-in-time recovery
- multiple environments/projects

### Important pricing note

If the team uses separate Supabase projects for development, staging, and production, compute cost can increase per project.

For example:

- 1 production project on Pro + Small compute is around $30/month
- 3 projects on Small compute can be closer to $60/month after the included compute credit, based on Supabase's compute billing examples

## 7. Database Model Review

The database model is already broad and useful. It supports most of the product direction.

Good signs:

- separate `users` and `profiles`
- separate `owners` and `agents`
- property metadata is split across property, details, documents, and media
- saved properties are modeled
- inquiries are modeled
- admin audit log exists
- validation jobs are modeled
- waitlist, referrals, rewards, and polls are modeled
- email campaigns are modeled

Main concerns:

1. Prisma and Supabase are both used for data access
Prisma bypasses Supabase RLS, so route-level authorization must be correct everywhere.

2. The schema is doing many product jobs
Marketplace, onboarding, validation, growth, email, rewards, polls, and admin operations all live in one schema. That is fine early, but it needs discipline.

3. Search will need more attention
The search route uses filters, text matching, joins, counts, pagination, and a bounding-box geo filter. This should be tested with real property counts.

4. Validation jobs need stronger concurrency controls
The current queue flow marks jobs as processing, but as worker count grows, we should be careful about double-processing and lock behavior.

5. Waitlist ranking can become expensive
`recomputeWaitlistRankings()` loads active waitlist rows and updates them one by one. This is okay at small size, but can become slow as waitlist grows.

## 8. Main Bottlenecks To Watch

### Search

Search is likely to become one of the highest-traffic areas.

Watch for:

- slow text search
- slow filters
- count query cost
- joins with media, owners, agents, and details
- page load speed on mobile

Recommendation:

- test with thousands of properties
- add database indexes based on real query patterns
- consider caching popular searches
- consider a search engine later if Postgres search is not enough

### Uploads and media

Property images and documents can grow storage and egress quickly.

Watch for:

- large image uploads
- unoptimized public images
- repeated image downloads
- document size growth
- storage bucket access rules

Recommendation:

- enforce upload size and file type limits
- optimize images
- use CDN/cached delivery properly
- track storage and egress monthly

### Validation jobs

Validation is product-critical.

Watch for:

- job backlog growth
- failed validation jobs
- long-running OCR/image checks
- retry behavior
- worker downtime

Recommendation:

- create dashboard metrics for queued, processing, failed, completed
- add a real queue before 5,000 active users
- keep validation work outside normal user request time

### Email

Email is used for waitlist, referrals, auth-like flows, notifications, and campaigns.

Watch for:

- Resend rate limits
- campaign send failures
- invalid email addresses
- duplicate sends
- background sends tied to request lifecycle

Recommendation:

- send campaigns through background jobs
- keep send status per campaign
- retry failures safely
- avoid sending too much during user-facing requests

### Rate limiting

Only the waitlist route has an in-memory limiter pattern.

Watch for:

- signup spam
- waitlist spam
- inquiry spam
- upload abuse
- password reset abuse
- admin endpoint abuse

Recommendation:

- add Redis-backed rate limiting
- apply it to auth, waitlist, inquiries, uploads, and public write endpoints

### TypeScript build safety

`next.config.mjs` currently has `typescript.ignoreBuildErrors: true`.

That means production builds can pass even if TypeScript has errors.

Recommendation:

- keep it only if there is a known short-term reason
- create a plan to remove it before production launch
- make `npm run typecheck` part of CI

## 9. Feature Audit

### Strong product areas already present

- public marketplace pages
- auth and onboarding
- role-based dashboards
- owner listing flows
- admin validation flows
- waitlist and referrals
- reward engine
- email templates and campaigns
- OpenAPI generation
- geocoding and map support
- legal/marketing pages

### Areas that need clearer product rules

- exact meaning of verified listing
- owner verification vs agent verification
- listing approval lifecycle
- what is MVP vs post-launch
- what admin users can do
- which analytics are real vs placeholder
- how payments will work
- how KYC will work

### Areas that need stronger engineering rules

- rate limiting standard
- background job standard
- logging and monitoring standard
- test strategy
- deployment environment rules
- database migration rules
- route authorization checklist

## 10. Recommended Roadmap

### Now

- Keep Supabase Pro
- Keep Doppler for env management
- Confirm staging and production envs
- Add Redis-backed rate limiting
- Add core route tests for auth, listing ownership, inquiries, and admin access
- Review slow queries with realistic seed data

### Next

- Move validation and campaign work into a stronger background job system
- Add queue metrics and admin visibility
- Optimize waitlist ranking recomputation
- Add caching for common search and property detail reads
- Remove or reduce TypeScript build bypass

### Later

- Split validation worker into a dedicated service
- Consider a proper search engine if property search becomes heavy
- Add read replicas if read traffic grows
- Add better observability and alerting
- Add CDN/image optimization strategy for media-heavy pages

## 11. Final Recommendation

RealEST can run at early scale with the current architecture, but it should not stay this way too long.

The two most important infrastructure additions are:

1. Redis for rate limiting and caching
2. A stronger background job/message system for validation, email, and async workflows

For 100 to 500 active users, we can keep things simple.

For 1,000 active users, Redis and better monitoring should be in place.

For 5,000 active users, a proper queue/worker setup should be treated as required, not optional.


https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent
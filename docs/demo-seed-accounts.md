# RealEST development demo accounts

> **Development only.** These are synthetic fixtures for the hosted RealEST development Supabase project. Do not copy these accounts or records into production. The shared password is intentionally simple for local product testing.

## Sign-in

- Password for every account: `password`
- Email confirmation: pre-confirmed by the seed script
- Login URL: the running RealEST development app's sign-in page
- Email domain: `example.com` (reserved for examples; these are not real inboxes)

## Owner accounts

| # | Name | Email | Base location | Demo business |
|---:|---|---|---|---|
| 1 | Amara Okafor | `demo.owner01@example.com` | Lekki, Lagos | Amara Homes & Assets |
| 2 | Tunde Adebayo | `demo.owner02@example.com` | Ikeja, Lagos | Adebayo Property Portfolio |
| 3 | Chinwe Nwosu | `demo.owner03@example.com` | Victoria Island, Lagos | Harbour View Property Co. |
| 4 | Ibrahim Musa | `demo.owner04@example.com` | Gwarinpa, Abuja | Musa Living Properties |
| 5 | Ngozi Eze | `demo.owner05@example.com` | GRA Phase 2, Port Harcourt | Riverside Keys |
| 6 | Oluwaseun Balogun | `demo.owner06@example.com` | Jericho, Ibadan | Balogun Residential Holdings |
| 7 | Adaeze Okeke | `demo.owner07@example.com` | Independence Layout, Enugu | Coal City Homes |
| 8 | Osagie Igbinedion | `demo.owner08@example.com` | GRA, Benin City | Edo Heritage Properties |
| 9 | Kemi Ojo | `demo.owner09@example.com` | Ibara, Abeokuta | Ojo Homes |
| 10 | Emeka Ekwueme | `demo.owner10@example.com` | Wuse 2, Abuja | Capital District Estates |

## Agent accounts

| # | Name | Email | Base location | Demo agency |
|---:|---|---|---|---|
| 1 | Bola Adeyemi | `demo.agent01@example.com` | Lekki, Lagos | Northstar Realty Lagos |
| 2 | Chidi Ezeani | `demo.agent02@example.com` | Ikeja, Lagos | Mainland Property Partners |
| 3 | Fatima Bello | `demo.agent03@example.com` | Jabi, Abuja | Savannah Gate Realty |
| 4 | Tari Ebiye | `demo.agent04@example.com` | Port Harcourt | Creekside Realty |
| 5 | Yetunde Fashola | `demo.agent05@example.com` | Bodija, Ibadan | Oluyole Realty Network |
| 6 | Nkem Udeh | `demo.agent06@example.com` | New Haven, Enugu | Eastern Reach Properties |
| 7 | Osahon Aigbe | `demo.agent07@example.com` | Ugbowo, Benin City | Edo Key Realty |
| 8 | Damilola Akinyemi | `demo.agent08@example.com` | Laderin, Abeokuta | Gateway Homes Advisory |
| 9 | Zainab Sani | `demo.agent09@example.com` | Gwarinpa, Abuja | Cedar & Stone Realty |
| 10 | Ifeoma Nnamdi | `demo.agent10@example.com` | Oniru, Lagos | Atlantic Shore Realty |

## Seeded data and behavior

- 20 confirmed Supabase Auth accounts: 10 owners and 10 agents.
- 20 public `users` rows, 20 `profiles` rows, and 10 rows each in `owners` and `agents`.
- Four demo listings per account (80 total), with property details and one featured image each.
- Listings cover homes, apartments, rentals, sales and short lets across Lagos, Abuja, Port Harcourt, Ibadan, Enugu, Benin City and Abeokuta.
- Listings are marked `live` and `verified` so they appear in public search in the development app. They are synthetic fixtures, not real properties; descriptions and property-detail metadata explicitly record `physically_verified: false` and the development-only visibility override.
- Three compressed local property images are stored under `public/demo-property-media/`; profiles use the existing local placeholder avatar.
- No existing records are deleted. Re-running the seed updates the same demo accounts/listings rather than creating duplicates. It refuses to take over any matching email not already marked as a demo seed account.

Run or refresh the seed from the repository root (new and refreshed demo listings are live/verified for development visibility):

```bash
DEMO_SEED_TARGET=development npm run db:seed:demo
```

To publish the existing 80 seed-tagged listings without resetting account passwords or profile data:

```bash
DEMO_SEED_TARGET=development npm run db:publish:demo
```

Read-only target and collision check:

```bash
DEMO_SEED_TARGET=development npm run db:seed:demo -- --dry-run
```

Both commands are pinned to the configured development Supabase project and require `DEMO_SEED_TARGET=development`; they refuse production mode and unexpected database hosts. The publish command requires exactly 80 matching demo listings and does not modify unrelated properties.

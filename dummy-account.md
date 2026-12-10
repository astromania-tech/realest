# RealEST QA Dummy Accounts

> Local/test-environment credentials only. Do not use these accounts in production, share them outside the development team, or commit this file. The file is ignored by Git.

QA run: 2026-11-02  
Purpose: visual browser testing of the `cto-payment` and `cto-ml` branches against the Supabase test project.

## cto-payment

| Persona | Email | Password | Onboarding status |
|---|---|---|---|
| Property owner | `qa.ctopayment.owner.20261102@example.com` | `RealEST_QA_Owner_2026!` | Completed; owner dashboard reachable |

## cto-ml

| Persona | Email | Password | Onboarding status |
|---|---|---|---|
| Real estate agent | `qa.ctoml.agent.20261102@example.com` | `RealEST_QA_Agent_2026!` | Completed; agent dashboard reachable |
| Buyer/renter | `qa.ctoml.buyer.20261102@example.com` | `RealEST_QA_Buyer_2026!` | Login verified; buyer dashboard reachable |

## QA notes

- Accounts were created only for local QA and confirmed in the Supabase test project so protected flows could be exercised without a working email provider.
- `RESEND_API_KEY` is not configured in the local environment, so verification and welcome-email delivery are skipped or return a visible failure response.
- No real payment method or payment transaction was submitted.

# Listing write-state checks

This gate and source-contract eval protect the listing lifecycle write boundary.

- `npm test` runs the parser and route/form contract tests.
- `npm run eval:listing-write-state` checks that all supported listing write paths apply the same policy.

Only `draft` and `pending_ml_validation` are accepted as client write intents. An omitted create intent remains a draft; explicit submit intent becomes `pending_ml_validation`. The APIs assign the persisted state, and clients cannot write verification outcomes. Dashboard creation remains draft-only. Dashboard updates use an explicit scalar-field allowlist so client payloads cannot overwrite owner, agent, listing-source, or vetting assignment fields. Admin moderation and vetting routes retain their own server-side transitions.

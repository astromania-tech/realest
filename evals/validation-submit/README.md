# Validation submit idempotency eval

Run with `npm run eval:validation-submit`.

This deterministic eval models accepted submits, retries, asset-route callers, and correction resubmits. It also checks that the SQL unique constraint and form ordering enforce the model at the database and worker boundaries. Pass threshold: 19/19 cases.

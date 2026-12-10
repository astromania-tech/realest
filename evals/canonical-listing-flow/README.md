# Canonical listing flow eval

Run `npm run eval:canonical-listing-flow` from the repository root.

The deterministic cases cover the shared route, legacy redirects, owner/admin
access, assigned-agent role and property scoping on GET/PUT, draft field persistence
and restoration from authorized media/document rows, public snapshot redaction while
retaining road/BQ metadata, the server-backed review step, and media/document API paths.
The gate counterparts are `lib/listings/canonical-flow.test.ts` and
`lib/listings/draft-persistence.test.ts`.

## Manual demo

Use a verified owner or assigned agent account in the local demo environment and
open `/listings/new`. Enter a listing type and basic fields, advance to the next
step, then refresh. The wizard should return to the saved step with those fields
filled from the draft. Continue through location, property details, features, and
uploads; refresh again on the uploads step to confirm saved URLs remain visible.
The final review step should show the values last saved by the API. Use Previous
to edit a field and return to Review to see the server-backed update.

The first save still follows the listing identity gate. Verify identity approval
before this walkthrough; no demo callback or mock save is used by `/listings/new`.

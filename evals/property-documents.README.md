# Property documents eval

Run `npm run eval:property-documents` from the repository root.

This deterministic eval checks that uploaded property papers are posted with the
saved listing ID before the listing enters review, access is limited to the
owner, assigned agent, or admin, upload/API failures remain failures, and agent
license values are not property document categories.

## Demo notes

- Sign in as the listing owner or its assigned agent.
- Create a draft through `POST /api/properties`, then upload a PDF/DOC/DOCX in
  `PropertyListingForm` and choose its paper type.
- The form records metadata through `POST /api/properties/{id}/documents` while
  the listing is still a draft. That route stores `property_id` from `{id}` and
  the selected document type, then the form submits the listing for review.
- A different agent must receive 404 for another agent's listing. Admin access
  is allowed; seekers and unrelated roles are denied.

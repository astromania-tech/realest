# Property coordinate eval

Checks that malformed or missing coordinates cannot be submitted as `(0, 0)`, that valid coordinates on either zero axis remain accepted, and that coordinate-free drafts and partial updates still work.

## Run

```bash
npm run eval:property-coordinates
```

Pass threshold: `1.0`.

The affected user path is an authenticated owner or agent submitting a property through `POST /api/properties`. The browser form also validates before submission. The eval is deterministic and does not contact a database.

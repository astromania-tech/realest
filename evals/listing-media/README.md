# Listing media eval

The deterministic source-contract eval checks that media CRUD stays tied to listing ownership, permitted listing statuses, the upload MIME/size contract, the owner page's persisted API flow, and serialization of featured writes on the parent property row.

Run it with `npm run eval:listing-media`. The eval does not connect to Supabase; authenticated route behavior and storage cleanup still need an environment-backed smoke test before merge.

# Listing pin deterministic eval

Run with `npm run eval:listing-pin`. The local, deterministic cases cover draft omission, invalid and sentinel coordinates, owner and agent submit attempts, stale pins after an address change, and the requirement that a complete pin be present in each submit request. The pass threshold is 100%; no external service or model is called.

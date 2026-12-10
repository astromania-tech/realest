-- One durable validation job per accepted listing submit. Existing/manual jobs remain unkeyed.
alter table public.properties
  add column if not exists validation_submission_key text;

alter table public.property_validation_jobs
  add column if not exists idempotency_key text;

create unique index if not exists idx_property_validation_jobs_idempotency_key
  on public.property_validation_jobs (idempotency_key)
  where idempotency_key is not null;

#!/usr/bin/env bash
set -euo pipefail

static_dir="${CLIENT_BUNDLE_STATIC_DIR:-.next/static}"
if [[ ! -d "$static_dir" ]]; then
  printf 'Client bundle directory not found: %s\n' "$static_dir" >&2
  exit 2
fi

if grep -R -a -F -q -- 'SUPABASE_SERVICE_ROLE_KEY' "$static_dir"; then
  printf 'Service-role environment variable name found in the client bundle.\n' >&2
  exit 1
fi

service_role_key="${SUPABASE_SERVICE_ROLE_KEY:-}"
if [[ -z "$service_role_key" && -f .env ]]; then
  service_role_key="$(node --input-type=commonjs -e 'const fs = require("node:fs"); const { processEnv } = require("@next/env"); processEnv([{ path: ".env", contents: fs.readFileSync(".env", "utf8"), env: {} }], process.cwd(), { info() {}, error() {} }, true); process.stdout.write(process.env.SUPABASE_SERVICE_ROLE_KEY || "");')"
fi

if [[ -z "$service_role_key" ]]; then
  printf 'SUPABASE_SERVICE_ROLE_KEY is unavailable; refusing to skip the value scan.\n' >&2
  exit 2
fi

if grep -R -a -F -q -- "$service_role_key" "$static_dir"; then
  printf 'Configured service-role key value found in the client bundle.\n' >&2
  exit 1
fi

printf 'Client bundle scan passed (key value was not printed).\n'

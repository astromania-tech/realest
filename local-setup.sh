#!/usr/bin/env bash
# Deterministic local bootstrap for a fresh clone.
# Does not touch remote/production Supabase.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if command -v fnm >/dev/null 2>&1; then
  eval "$(fnm env --shell bash)"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required (20+). Install via fnm, then re-run."
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required for local Supabase."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker daemon is not running. Start Docker, then re-run."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing npm dependencies..."
  npm install
fi

if [ ! -f supabase/config.toml ]; then
  echo "Creating supabase/config.toml..."
  npx --yes supabase init --yes
fi

if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo "Wrote .env.local from .env.example."
fi

echo "Starting local Supabase..."
npx --yes supabase start

echo "Writing local keys into .env.local from supabase status..."
npx --yes supabase status -o env | node scripts/write-local-supabase-env.mjs .env.local

echo "Ensuring Postgres extensions..."
docker exec supabase_db_realest psql -U postgres -d postgres -c "CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm;"

echo "Pushing Prisma schema to local Postgres..."
npx prisma db push --accept-data-loss

echo "Installing auth.users -> public.users trigger..."
docker exec -i supabase_db_realest psql -U postgres -d postgres < "$ROOT/scripts/sql/local_auth_handle_new_user.sql"

echo
echo "Local stack is up."
echo "  App:     npm run dev:demo     -> http://localhost:3000"
echo "  Studio:  http://127.0.0.1:54323"
echo "  Mail:    http://127.0.0.1:54324"
echo "  API:     http://127.0.0.1:54321"

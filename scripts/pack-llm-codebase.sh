#!/usr/bin/env bash
# Pack RealEST source for LLM / ChatGPT analysis.
# Excludes build artifacts, deps, secrets, git history, and heavy assets
# (fonts, logos, mockups) that are not useful for code analysis.
#
# Usage:
#   ./scripts/pack-llm-codebase.sh
#   ./scripts/pack-llm-codebase.sh /path/to/output.zip
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$ROOT/../realest-llm-codebase.zip}"
STAMP="$(date +%Y%m%d-%H%M%S)"

# Always write to an absolute path
OUT="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"

echo "Packing RealEST codebase from: $ROOT"
echo "Output: $OUT"

# Remove previous archive at the same path so zip doesn't merge into it
rm -f "$OUT"

cd "$ROOT"

zip -r "$OUT" . \
  -x './node_modules/*' \
  -x './.next/*' \
  -x './.git/*' \
  -x './.git/worktrees/*' \
  -x './.vercel/*' \
  -x './.turbo/*' \
  -x './coverage/*' \
  -x './out/*' \
  -x './build/*' \
  -x './dist/*' \
  -x './uploads/*' \
  -x './backup*/*' \
  -x './.env' \
  -x './.env.*' \
  -x './*.zip' \
  -x './prisma/migrations.bak/*' \
  -x './prisma/migrations.bak2/*' \
  -x './lib/prisma/internal/*' \
  -x '*/*.tsbuildinfo' \
  -x '*/.DS_Store' \
  -x '*/Thumbs.db' \
  -x './.cursor/*' \
  -x './.idea/*' \
  -x './playwright-report/*' \
  -x './test-results/*' \
  -x './public/fonts/*' \
  -x './docs/mockups/*' \
  -x './public/*.svg' \
  -x './public/*.png' \
  -x './public/*.jpg' \
  -x './public/*.jpeg' \
  -x './public/*.webp' \
  -x './public/*.ico' \
  -x './public/icons/*' \
  -x './public/assets/*' \
  -x './docs/*.pdf' \
  -x './docs/*.html' \
  -x './package-lock.json' \
  -x './.lint-last.txt' \
  -x './supabase/.temp/*'

SIZE="$(du -h "$OUT" | cut -f1)"
COUNT="$(unzip -l "$OUT" | tail -1 | awk '{print $2}')"
UNCOMP="$(unzip -l "$OUT" | tail -1 | awk '{print $1}')"

echo ""
echo "Done."
echo "  Archive      : $OUT"
echo "  Size (zip)   : $SIZE"
echo "  Uncompressed : $((UNCOMP / 1024 / 1024)) MB"
echo "  Entries      : $COUNT"
echo "  Stamp        : $STAMP"
echo ""
echo "Excluded: node_modules, .next, .git, .env*, fonts, logos/icons,"
echo "          mockups, PDFs, package-lock.json"
echo "Safe to upload for analysis."

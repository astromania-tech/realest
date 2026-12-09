#!/usr/bin/env bash

# Create a portable ZIP of the RealEST source tree.
#
# Usage:
#   ./scripts/archive-codebase.sh
#   ./scripts/archive-codebase.sh /path/to/realest-source.zip
#   ./scripts/archive-codebase.sh --include-runtime-assets /path/to/full.zip
#
# The default archive is written beside the repository so it cannot include
# itself. Local secrets, dependencies, build output, caches, logs, and other
# generated files are intentionally excluded.

set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
REPO_NAME="$(basename -- "${REPO_ROOT}")"
STAMP="$(date +%Y%m%d-%H%M%S)"
INCLUDE_RUNTIME_ASSETS=0

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  sed -n '1,12p' "$0"
  echo
  echo "Default mode creates a source-focused archive and omits large design/runtime assets."
  echo "Use --include-runtime-assets when the public assets are required to run the app."
  exit 0
fi

if [[ "${1:-}" == "--include-runtime-assets" ]]; then
  INCLUDE_RUNTIME_ASSETS=1
  shift
fi

if [[ $# -gt 1 ]]; then
  echo "Usage: $0 [--include-runtime-assets] [output.zip]" >&2
  exit 2
fi

if [[ $# -eq 1 ]]; then
  OUTPUT="$1"
  if [[ "$OUTPUT" != /* ]]; then
    OUTPUT="$(pwd)/${OUTPUT}"
  fi
else
  if (( INCLUDE_RUNTIME_ASSETS )); then
    OUTPUT="$(dirname -- "${REPO_ROOT}")/${REPO_NAME}-source-with-assets-${STAMP}.zip"
  else
    OUTPUT="$(dirname -- "${REPO_ROOT}")/${REPO_NAME}-source-${STAMP}.zip"
  fi
fi

OUTPUT_DIR="$(dirname -- "${OUTPUT}")"
mkdir -p -- "${OUTPUT_DIR}"

if [[ -e "${OUTPUT}" ]]; then
  echo "Refusing to overwrite existing file: ${OUTPUT}" >&2
  echo "Choose a different output path or remove the old archive manually." >&2
  exit 1
fi

if ! command -v zip >/dev/null 2>&1; then
  echo "Error: the 'zip' command is required but was not found." >&2
  exit 1
fi

if ! command -v unzip >/dev/null 2>&1; then
  echo "Error: the 'unzip' command is required for archive verification but was not found." >&2
  exit 1
fi

# Keep this list explicit. The goal is to preserve source, configuration,
# migrations, scripts, tests, documentation, and project metadata while
# avoiding machine-specific or reproducible/generated content.
EXCLUDES=(
  # Version-control and dependency directories
  '.git/*'
  '*/.git/*'
  'node_modules/*'
  '*/node_modules/*'

  # Next.js and other build output
  '.next/*'
  '*/.next/*'
  'out/*'
  '*/out/*'
  'build/*'
  '*/build/*'
  'dist/*'
  '*/dist/*'
  'coverage/*'
  '*/coverage/*'
  '.turbo/*'
  '*/.turbo/*'
  '.vercel/*'
  '*/.vercel/*'

  # Local uploads, generated clients, and tool caches
  'uploads/*'
  '*/uploads/*'
  'lib/generated/prisma/*'
  '*/lib/generated/prisma/*'
  '.cache/*'
  '*/.cache/*'
  '.nyc_output/*'
  '*/.nyc_output/*'
  '.react-email/*'
  '*/.react-email/*'
  'supabase/.temp/*'
  '*/supabase/.temp/*'

  # Local secrets and machine-specific configuration
  '.env'
  '.env.*'
  '*/.env'
  '*/.env.*'
  'opencode.json'
  'opencode.jsonc'
  'AGENTS.md'
  '*/AGENTS.md'
  '.zed/state.json'
  '*/.zed/state.json'
  '.zed/recent_projects.json'
  '*/.zed/recent_projects.json'
  '.obsidian/*'
  '*/.obsidian/*'

  # Backups, logs, temporary files, and editor leftovers
  'backup*'
  '*/backup*'
  '*.log'
  '*.log.*'
  '*-debug.log*'
  '*-error.log*'
  '*.tsbuildinfo'
  '*.tmp'
  '*.temp'
  '*.swp'
  '*~'
  '.DS_Store'
  '*/.DS_Store'
)

if (( ! INCLUDE_RUNTIME_ASSETS )); then
  # Source-focused mode keeps application code, text documentation, config,
  # tests, migrations, and small metadata files. It omits large visual/design
  # payloads that are not needed for code review or backend work.
  EXCLUDES+=(
    'public/fonts/*'
    'public/*.svg'
    'public/*.png'
    'public/*.jpg'
    'public/*.jpeg'
    'public/*.webp'
    'public/*.gif'
    'public/*.ico'
    'public/assets/*'
    'public/icons/*'
    'docs/mockups/*'
    'docs/atlassian-exports/*'
    'docs/*.pdf'
    'docs/*.docx'
    'docs/*.zip'
    'my_docs/*.pdf'
    'my_docs/*.docx'
    'my_docs/*.zip'
  )
fi

ZIP_ARGS=("${OUTPUT}" .)
for pattern in "${EXCLUDES[@]}"; do
  ZIP_ARGS+=( -x "${pattern}" )
done

echo "Creating source archive..."
echo "Repository: ${REPO_ROOT}"
echo "Output:     ${OUTPUT}"
if (( INCLUDE_RUNTIME_ASSETS )); then
  echo "Mode:       source plus runtime assets"
else
  echo "Mode:       source-focused"
fi

(
  cd -- "${REPO_ROOT}"
  zip -q -r "${ZIP_ARGS[@]}"
)

ARCHIVE_SIZE="$(du -h -- "${OUTPUT}" | awk '{print $1}')"
FILE_COUNT="$(unzip -Z1 -- "${OUTPUT}" | wc -l | tr -d ' ')"

echo
echo "Archive created successfully."
echo "Files: ${FILE_COUNT}"
echo "Size:  ${ARCHIVE_SIZE}"
echo "Path:  ${OUTPUT}"

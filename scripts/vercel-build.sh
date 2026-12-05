#!/usr/bin/env bash
# Vercel build. Production pushes Convex functions to the shared deployment
# (incredible-skunk-751) and builds against it. Previews get their own Convex preview
# deployment, named after the branch and seeded on creation, when CONVEX_DEPLOY_KEY in
# Vercel's Preview environment is a preview deploy key. See CLAUDE.md.
set -euo pipefail

if [ "${VERCEL_ENV:-}" = production ]; then
  bunx convex dev --once
  exec bun run build
fi

case "${CONVEX_DEPLOY_KEY:-}" in
  preview:*)
    exec bunx convex deploy \
      --cmd 'bun run build' \
      --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL \
      --preview-run seed:all
    ;;
  *)
    # Never push a branch's functions to the shared deployment from a preview.
    echo "CONVEX_DEPLOY_KEY isn't a preview key, so this preview uses the shared backend."
    exec bun run build
    ;;
esac

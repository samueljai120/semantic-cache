#!/usr/bin/env bash
#
# Vault-guard — load secrets from the macOS Keychain ("the vault") into the
# environment, then exec the given command.
#
# Why: secrets live in the Keychain, never in committed files. The repo's
# .env.local holds only non-secret config + pointers. This wrapper injects the
# real secrets at launch.
#
# Safe everywhere:
#   - off macOS (no `security`)            -> no-op, command runs as-is
#   - a Keychain entry is missing          -> skipped, command runs as-is
#   - the var is already set (Vercel/CI)   -> left untouched (real env wins)
#
# Store a secret:
#   security add-generic-password -s ask-your-data -a SUPABASE_SECRET_KEY -w 'sb_secret_…' -U
#
set -euo pipefail

SERVICE="ask-your-data"

# Keychain account names to load. Account name == env var name.
SECRETS=(OPENROUTER_API_KEY COHERE_API_KEY SUPABASE_SECRET_KEY)

if command -v security >/dev/null 2>&1; then
  for VAR in "${SECRETS[@]}"; do
    # Don't clobber a value the real environment already provides (prod/CI).
    if [ -z "${!VAR:-}" ]; then
      VALUE="$(security find-generic-password -s "$SERVICE" -a "$VAR" -w 2>/dev/null || true)"
      if [ -n "$VALUE" ]; then
        export "$VAR=$VALUE"
      fi
    fi
  done
fi

exec "$@"

#!/usr/bin/env bash
# Supabase containers talk to Postgres over a Docker bridge. On some Linux
# hosts, iptables-legacy still has FORWARD policy DROP and only accepts the
# default docker0 bridge, so those connections time out and `supabase start`
# exits with DbSetupError. Docker Desktop does not use this table.
set -euo pipefail

if ! command -v iptables-legacy >/dev/null 2>&1; then
  exit 0
fi

rules="$(sudo -n iptables-legacy -S FORWARD 2>/dev/null || true)"
if [[ -z "$rules" ]]; then
  exit 0
fi

if grep -q '^-P FORWARD DROP$' <<<"$rules"; then
  sudo -n iptables-legacy -P FORWARD ACCEPT
  echo "Set iptables-legacy FORWARD to ACCEPT so local Supabase containers can reach Postgres."
fi

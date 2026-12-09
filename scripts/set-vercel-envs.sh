#!/bin/bash
# Lê valores do .env.local e seta cada um na Vercel (production).
set -e

if [ ! -f ".env.local" ]; then
  echo "ERRO: .env.local não encontrado"
  exit 1
fi

SITE_URL="${SITE_URL:?defina SITE_URL=https://seu-site.vercel.app}"

apply_override() {
  case "$1" in
    NEXT_PUBLIC_SITE_URL) echo "$SITE_URL" ;;
    WEB_API_BASE_URL) echo "$SITE_URL" ;;
    GOOGLE_REDIRECT_URI) echo "$SITE_URL/api/google-calendar/oauth/callback" ;;
    *) echo "$2" ;;
  esac
}

should_skip() {
  case "$1" in
    OWNER_WHATSAPP_JID|WHATSAPP_BRIDGE_URL) return 0 ;;
    *) return 1 ;;
  esac
}

while IFS='=' read -r key value; do
  [[ "$key" =~ ^[[:space:]]*# ]] && continue
  [[ -z "$key" ]] && continue
  key=$(echo "$key" | xargs)
  [[ -z "$key" ]] && continue

  if should_skip "$key"; then
    echo "[skip] $key"
    continue
  fi

  value=$(apply_override "$key" "$value")
  [[ -z "$value" ]] && continue

  echo "[set] $key"
  vercel env rm "$key" production --yes 2>/dev/null || true
  echo -n "$value" | vercel env add "$key" production 2>&1 | tail -1
done < .env.local

echo "Done."

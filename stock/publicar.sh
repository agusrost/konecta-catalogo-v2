#!/usr/bin/env bash
# Publica la app de Stock en Cloudflare (lo corre GitHub Actions, workflow "Publicar Stock").
# No toca el catálogo: es otro Worker ("konecta-stock") con su propia base D1 ("konecta-stock").
set -uo pipefail
cd "$(dirname "$0")"
W=../node_modules/.bin/wrangler

paso() {
  local nombre="$1"; shift
  echo "::group::$nombre"
  "$@" 2>&1 | tee /tmp/paso.log
  local rc=${PIPESTATUS[0]}
  echo "::endgroup::"
  if [ "$rc" -ne 0 ]; then
    local fin; fin=$(tail -c 1500 /tmp/paso.log | tr '\n' ' ' | sed 's/%/%25/g')
    echo "::error title=Falló: $nombre::$fin"
    exit "$rc"
  fi
}

[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || { echo "::error::Falta el secreto CLOUDFLARE_API_TOKEN"; exit 1; }
[ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || { echo "::error::Falta el secreto CLOUDFLARE_ACCOUNT_ID"; exit 1; }

paso "Listar bases D1" sh -c "$W d1 list --json > /tmp/d1.json"
ID=$(jq -r '.[] | select(.name=="konecta-stock") | .uuid' /tmp/d1.json)
if [ -z "$ID" ]; then
  paso "Crear base D1 konecta-stock" $W d1 create konecta-stock --location enam
  paso "Listar bases D1" sh -c "$W d1 list --json > /tmp/d1.json"
  ID=$(jq -r '.[] | select(.name=="konecta-stock") | .uuid' /tmp/d1.json)
  echo "::notice::Base D1 konecta-stock creada"
fi
[ -n "$ID" ] || { echo "::error::No se encontró la base D1 konecta-stock"; exit 1; }
sed -i "s/REEMPLAZAR_AL_CREAR_LA_BASE_EN_CLOUDFLARE/$ID/" wrangler.jsonc

paso "Migraciones de la base (solo agregan)" $W d1 migrations apply DB --remote

echo "::group::Publicar el Worker (con stock.konecta.com.ar)"
$W deploy 2>&1 | tee /tmp/deploy.log; rc=${PIPESTATUS[0]}
echo "::endgroup::"
if [ "$rc" -ne 0 ]; then
  fin=$(tail -c 1200 /tmp/deploy.log | tr '\n' ' ' | sed 's/%/%25/g')
  echo "::warning title=No se pudo usar stock.konecta.com.ar::$fin"
  # Sin la dirección propia: se publica igual en *.workers.dev para no frenar las pruebas.
  python3 - <<'PY'
import re
p = "wrangler.jsonc"; s = open(p).read()
s = re.sub(r'\n\s*"routes":[^\n]*', "", s)
open(p, "w").write(s)
PY
  paso "Publicar el Worker (solo workers.dev)" $W deploy
  cp /tmp/paso.log /tmp/deploy.log
fi
if [ -n "${GOOGLE_SA_JSON:-}" ]; then
  paso "Cuenta de Google (para la planilla)" sh -c 'printf "%s" "$GOOGLE_SA_JSON" | '"$W"' secret put GOOGLE_SA_JSON'
  SA=$(printf "%s" "$GOOGLE_SA_JSON" | jq -r '.client_email // empty')
  [ -n "$SA" ] && echo "::notice title=Cuenta automática de Google::$SA"
else
  echo "::warning::Falta el secreto GOOGLE_SA_JSON: no se va a poder copiar a la planilla."
fi
URL=$(grep -oE 'https://[a-z0-9.-]+\.workers\.dev' /tmp/deploy.log | head -1)
DOM=$(grep -q 'stock.konecta.com.ar' /tmp/deploy.log && echo "https://stock.konecta.com.ar" || true)
[ -n "$DOM" ] && echo "::notice title=Dirección::$DOM" && echo "### Publicado en $DOM" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
[ -n "$URL" ] && echo "::notice title=Dirección alternativa::$URL" && echo "### También en $URL" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
exit 0

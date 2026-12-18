#!/usr/bin/env bash
# Publicación en Cloudflare (lo corre GitHub Actions). Cada paso que falla deja
# un aviso con el final de su salida, visible en la pestaña Actions.
set -uo pipefail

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

paso "Verificar acceso a Cloudflare" npx wrangler whoami

paso "Listar bases D1" sh -c 'npx wrangler d1 list --json > /tmp/d1.json'
ID=$(jq -r '.[] | select(.name=="konecta-catalogo") | .uuid' /tmp/d1.json)
if [ -z "$ID" ]; then
  paso "Crear base D1" npx wrangler d1 create konecta-catalogo --location enam
  paso "Listar bases D1" sh -c 'npx wrangler d1 list --json > /tmp/d1.json'
  ID=$(jq -r '.[] | select(.name=="konecta-catalogo") | .uuid' /tmp/d1.json)
  echo "::notice::Base D1 creada"
fi
[ -n "$ID" ] || { echo "::error::No se encontró la base D1"; exit 1; }
sed -i "s/REEMPLAZAR_AL_CREAR_LA_BASE_EN_CLOUDFLARE/$ID/" wrangler.jsonc

paso "Listar buckets R2" sh -c 'npx wrangler r2 bucket list > /tmp/r2.txt'
if ! grep -q "konecta-catalogo-archivos" /tmp/r2.txt; then
  paso "Crear bucket R2" npx wrangler r2 bucket create konecta-catalogo-archivos
  echo "::notice::Bucket R2 creado"
fi

# Subdominio *.workers.dev para la dirección de prueba (se registra una sola vez)
API="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/subdomain"
SUB=$(curl -s -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "$API" | jq -r '.result.subdomain // empty')
if [ -z "$SUB" ]; then
  for nombre in konecta konecta-repuestos konecta-ar catalogo-konecta; do
    R=$(curl -s -X PUT -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
      --data "{\"subdomain\":\"$nombre\"}" "$API")
    if [ "$(echo "$R" | jq -r '.success')" = "true" ]; then SUB=$nombre; echo "::notice::Subdominio registrado: $nombre.workers.dev"; break; fi
    echo "No se pudo usar $nombre: $(echo "$R" | jq -c '.errors')"
  done
  [ -n "$SUB" ] || { echo "::error title=Subdominio workers.dev::No se pudo registrar. Último error: $(echo "$R" | jq -c '.errors')"; exit 1; }
  sleep 5
fi

paso "Migraciones de la base (solo agregan)" npx wrangler d1 migrations apply DB --remote
for f in seed/flyers/*.webp; do
  paso "Subir flyer inicial $(basename "$f")" npx wrangler r2 object put "konecta-catalogo-archivos/flyers/inicial/$(basename "$f")" \
    --file "$f" --content-type image/webp --remote
done

paso "Publicar el Worker" npx wrangler deploy
URL=$(grep -oE 'https://[a-z0-9.-]+\.workers\.dev' /tmp/paso.log | head -1)

if [ -n "${ADMIN_PASSWORD_HASH:-}" ]; then
  paso "Contraseña del panel" sh -c 'printf "%s" "$ADMIN_PASSWORD_HASH" | npx wrangler secret put ADMIN_PASSWORD_HASH'
else
  echo "::warning::Falta el secreto ADMIN_PASSWORD_HASH: el panel /config no va a dejar entrar."
fi

if [ -n "${GOOGLE_SA_JSON:-}" ]; then
  paso "Cuenta de Google Drive" sh -c 'printf "%s" "$GOOGLE_SA_JSON" | npx wrangler secret put GOOGLE_SA_JSON'
fi

if [ -n "$URL" ]; then
  echo "::notice title=Dirección de prueba::$URL"
  echo "### Publicado en $URL" >> "$GITHUB_STEP_SUMMARY"
else
  echo "::warning::Publicado, pero no apareció la dirección workers.dev (puede faltar elegir el subdominio en Workers & Pages)."
fi

# Sincronizar en el momento (así los cambios de lectura se ven sin esperar a la próxima hora)
TOKEN=$(openssl rand -hex 24)
paso "Clave interna de sincronización" sh -c "printf '%s' '$TOKEN' | npx wrangler secret put SYNC_TOKEN"
sleep 15
SYNC=$(curl -s -m 90 -X POST -H "x-sync-token: $TOKEN" https://konecta.com.ar/interno/sincronizar || true)
echo "::notice title=Sincronización al publicar::$(echo "$SYNC" | cut -c1-400)"

# Diagnóstico de datos (solo lectura)
q(){ npx wrangler d1 execute DB --remote --json --command "$1" 2>/dev/null | jq -c '.[0].results' | cut -c1-900; }
echo "::notice title=Últimas sincronizaciones::$(q "SELECT id, started_at, status, trigger, total, actualizaciones, substr(error,1,200) e FROM sync_runs ORDER BY id DESC LIMIT 6")"
echo "::notice title=Producto 17072::$(q "SELECT sku, price_list_1, price_list_2, price_list_4, grupo, familia, description, updated_at FROM products WHERE sku='17072'")"
echo "::notice title=Ajustes::$(q "SELECT key, value FROM settings WHERE key IN ('sync_force_next','price_list_client','price_list_distributor','sync_every_hours')")"
echo "::notice title=Migraciones::$(q "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 3")"

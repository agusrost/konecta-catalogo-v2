#!/usr/bin/env bash
# Versión de PRUEBA (lo corre GitHub Actions al subir cambios a la rama "prueba").
# - Copia la base real (solo lectura: export) a una base aparte "konecta-catalogo-prueba".
# - Publica un Worker aparte, sin dominio y sin reloj: konecta-catalogo-prueba.<cuenta>.workers.dev
# konecta.com.ar y su base NO se modifican.
set -uo pipefail
paso() {
  local nombre="$1"; shift
  echo "::group::$nombre"; "$@" 2>&1 | tee /tmp/paso.log; local rc=${PIPESTATUS[0]}; echo "::endgroup::"
  if [ "$rc" -ne 0 ]; then echo "::error title=Falló: $nombre::$(tail -c 1500 /tmp/paso.log | tr '\n' ' ' | sed 's/%/%25/g')"; exit "$rc"; fi
}
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] || { echo "::error::Falta CLOUDFLARE_API_TOKEN"; exit 1; }

paso "Verificar acceso" npx wrangler whoami
paso "Listar bases" sh -c 'npx wrangler d1 list --json > /tmp/d1.json'
RID=$(jq -r '.[] | select(.name=="konecta-catalogo") | .uuid' /tmp/d1.json)
[ -n "$RID" ] || { echo "::error::No se encontró la base real"; exit 1; }
sed -i "s/REEMPLAZAR_AL_CREAR_LA_BASE_EN_CLOUDFLARE/$RID/" wrangler.jsonc
paso "Copiar la base real (exportar, solo lectura)" npx wrangler d1 export konecta-catalogo --remote --output /tmp/real.sql
if jq -e '.[] | select(.name=="konecta-catalogo-prueba")' /tmp/d1.json >/dev/null; then
  paso "Borrar la copia anterior de prueba" npx wrangler d1 delete konecta-catalogo-prueba -y
fi
paso "Crear base de prueba" npx wrangler d1 create konecta-catalogo-prueba --location enam
paso "Listar bases" sh -c 'npx wrangler d1 list --json > /tmp/d1.json'
PID=$(jq -r '.[] | select(.name=="konecta-catalogo-prueba") | .uuid' /tmp/d1.json)
[ -n "$PID" ] || { echo "::error::No se creó la base de prueba"; exit 1; }
sed -i "s/REEMPLAZAR_PRUEBA/$PID/" wrangler.jsonc
paso "Cargar la copia en la base de prueba" npx wrangler d1 execute konecta-catalogo-prueba --remote --env prueba --file /tmp/real.sql -y
paso "Migraciones en la base de prueba" npx wrangler d1 migrations apply DB --remote --env prueba
paso "Publicar versión de prueba" npx wrangler deploy --env prueba
URL=$(grep -oE 'https://[a-z0-9.-]+\.workers\.dev' /tmp/paso.log | head -1)
if [ -n "${ADMIN_PASSWORD_HASH:-}" ]; then
  paso "Contraseña del panel (prueba)" sh -c 'printf "%s" "$ADMIN_PASSWORD_HASH" | npx wrangler secret put ADMIN_PASSWORD_HASH --env prueba'
fi
# Trae los datos actuales de Zeus a la copia (sin freno: es una copia de prueba)
TOKEN=$(openssl rand -hex 24)
paso "Clave de sincronización (prueba)" sh -c "printf '%s' '$TOKEN' | npx wrangler secret put SYNC_TOKEN --env prueba"
sleep 15
npx wrangler d1 execute konecta-catalogo-prueba --remote --env prueba --command "INSERT INTO settings (key, value) VALUES ('sync_force_next','1') ON CONFLICT(key) DO UPDATE SET value='1'" >/dev/null 2>&1
SYNC=$(curl -s -m 90 -X POST -H "x-sync-token: $TOKEN" "$URL/interno/sincronizar" || true)
echo "::notice title=Sincronización de la prueba::$(echo "$SYNC" | cut -c1-300)"
q(){ npx wrangler d1 execute konecta-catalogo-prueba --remote --env prueba --json --command "$1" 2>/dev/null | jq -c '.[0].results' | cut -c1-600; }
echo "::notice title=Base de prueba::$(q "SELECT COUNT(*) productos, SUM(active) activos FROM products") $(q "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1") $(q "SELECT marca, COUNT(*) n FROM products GROUP BY marca")"
echo "::notice title=Dirección de prueba::$URL"

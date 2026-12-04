# Konecta · Catálogo digital (versión nueva, Cloudflare)

Cloudflare Workers + Hono + D1. Reemplaza al catálogo de Replit (agusrost/CatalogoBrillante), que sigue en línea hasta aprobar esta versión.

## Qué hay hasta ahora

- `/config`: panel de administración con usuario y contraseña (usuario `konecta`; la contraseña se guarda solo como hash en el secreto `ADMIN_PASSWORD_HASH`, nunca en el código).
  - Sesión con cookie HttpOnly de 8 horas, bloqueo tras 5 intentos fallidos por IP durante 15 minutos y protección contra envíos desde otros sitios.
  - Resumen, sincronización manual, historial de ingresos y cambios, y ajustes (lista de precios por tipo de usuario, días en Nuevos ingresos).
- Sincronización con la API de maspedidos cada 3 horas, que detecta productos nuevos, reposiciones, cambios y bajas. La primera carga deja todo como existente.
- `/api/products`: el precio se decide en el servidor según la sesión. El invitado nunca lo recibe.
- `/api/auth/login`: login de clientes y distribuidores (los usuarios se cargan con la migración).
- `/config/usuarios`: solicitudes pendientes, aprobar como Cliente o Distribuidor, acceso temporal (30 días, hasta 3 veces), rechazar, editar y crear usuarios. Registro público en `/registro`.
- `/config/novedades`: importar PDF de marketing. Cada página se convierte en imagen en el navegador (pdf.js propio en `/public/vendor`) y se guarda en R2 junto con el PDF original. Se puede pausar, borrar y fijar vigencia.
- `/config/avisos`: textos de la barra superior con link opcional, orden y fechas.
- Portada (paleta A "Blanco puro"): barra de avisos rotativa, carrusel con hasta 7 flyers al azar, visor ampliado (cerrar con botón, Esc o tocando afuera), buscador y Nuevos ingresos. Búsqueda en `/buscar`, login en `/ingresar`.
- `/adminkon2025` ya no existe (404).

## Desarrollo local

```bash
npm install
node scripts/hash-password.mjs            # genera el hash de la contraseña del panel
echo "ADMIN_PASSWORD_HASH='<hash>'" > .dev.vars
npx wrangler d1 migrations apply konecta-catalogo --local
npx wrangler dev
```

## Publicación (cuando se apruebe)

```bash
npx wrangler d1 create konecta-catalogo   # copiar el database_id en wrangler.jsonc
npx wrangler r2 bucket create konecta-catalogo-archivos
npx wrangler d1 migrations apply konecta-catalogo --remote
npx wrangler secret put ADMIN_PASSWORD_HASH
npx wrangler deploy
```

El dominio konecta.com.ar no se toca hasta la aprobación final.

# Notificaciones Push (app cerrada) - Kerix

Esto permite notificaciones cuando la app está cerrada. Requiere Web Push (VAPID) + un trigger en Supabase.

## 1) Generar claves VAPID
En tu máquina (una vez):

```bash
npx web-push generate-vapid-keys
```

Obtendrás:
- **Public Key** (va al cliente)
- **Private Key** (va SOLO al servidor / secrets)

## 2) Configurar la clave pública en el cliente
Edita `js/notifications.js` y reemplaza:

```js
var VAPID_PUBLIC_KEY = 'REEMPLAZA_CON_TU_VAPID_PUBLIC_KEY';
```

por tu Public Key.

## 3) Crear tabla de suscripciones en Supabase
Ejecuta el SQL:

- `sql/push_subscriptions.sql`

en el SQL Editor de Supabase.

## 4) Desplegar Edge Function (envío de push)
La función está en:

- `supabase/functions/send-push/index.ts`

Configura secrets (en Supabase):

```bash
supabase secrets set VAPID_PUBLIC_KEY="TU_PUBLIC_KEY" VAPID_PRIVATE_KEY="TU_PRIVATE_KEY" VAPID_SUBJECT="mailto:tu-correo@ejemplo.com"
```

Despliega:

```bash
supabase functions deploy send-push --no-verify-jwt
```

> Nota: `--no-verify-jwt` se usa porque este proyecto no usa Supabase Auth; el webhook/trigger lo llamará internamente. Para mayor seguridad, protege el endpoint (ver abajo).

## 5) Crear el trigger (Database Webhook)
En Supabase Dashboard:
- Database → Webhooks → Create webhook
- Table: `public.mensajes`
- Events: `INSERT`
- Type: `HTTP Request` (POST)
- URL: URL de tu función `send-push`
- Header: `Content-Type: application/json`

Así, cada mensaje nuevo dispara la notificación al destinatario.

## 6) Probar
1. Abre la app, inicia sesión (PIN de acceso).
2. Menú (☰) → **Notificaciones** (acepta permiso).
3. Verifica que se guardó una fila en `push_subscriptions`.
4. Envía un mensaje desde otro usuario/dispositivo.
5. Cierra la app (o deja en segundo plano) y confirma que llega la notificación.

## Seguridad (recomendado para periodistas/ONG)
- **No expongas la Private Key** nunca en el cliente.
- El SQL incluido usa políticas RLS permisivas para el modelo anon actual. Para endurecer:
  - Mueve INSERT/SELECT/DELETE de `push_subscriptions` a una Edge Function con `service_role`.
  - Restringe SELECT público de la tabla.
  - Protege `send-push` con un secreto compartido (header) o verifica firma del webhook.
- El contenido del push es genérico (“Nuevo mensaje cifrado”) para no filtrar metadatos sensibles en la notificación.
- Web Push mejora entrega, pero no garantiza anonimato total frente a adversarios de red/estado (usa HTTPS, dispositivos confiables y políticas RLS estrictas en todas las tablas).
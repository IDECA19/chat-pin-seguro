-- RLS / Policies para Kerix (modelo actual: anon + PIN, sin Supabase Auth)
-- Ejecutar en Supabase SQL Editor.
-- IMPORTANTE (seguridad): con anon key no hay identidad autenticada real en el servidor.
-- Estas policies habilitan el funcionamiento del app, pero NO garantizan aislamiento perfecto
-- contra un atacante que use tu anon key directamente. Para periodistas/ONG en alto riesgo:
--   1) usar Supabase Auth (o tokens firmados) y policies basadas en auth.uid(), o
--   2) mover lecturas/escrituras/borrados sensibles a Edge Functions con service_role.
-- Aun así, el contenido de mensajes/archivos va cifrado E2EE en cliente.

-- =========================
-- MENSAJES
-- =========================
alter table public.mensajes enable row level security;

-- Limpieza de policies previas (si existían)
drop policy if exists "mensajes_select_anon" on public.mensajes;
drop policy if exists "mensajes_insert_anon" on public.mensajes;
drop policy if exists "mensajes_delete_anon" on public.mensajes;
drop policy if exists "mensajes_update_anon" on public.mensajes;

-- SELECT: necesario para descargar historial (filtrado por pins en el cliente)
create policy "mensajes_select_anon"
on public.mensajes
for select
to anon
using (true);

-- INSERT: necesario para enviar mensajes
-- Restringimos forma básica del payload.
create policy "mensajes_insert_anon"
on public.mensajes
for insert
to anon
with check (
  pin_remitente is not null
  and pin_destinatario is not null
  and length(trim(pin_remitente)) = 8
  and length(trim(pin_destinatario)) = 8
  and pin_remitente <> pin_destinatario
  and mensaje_cifrado is not null
);

-- DELETE (modo compatibilidad): permite borrado desde cliente.
-- RIESGO CONOCIDO: con anon key el borrado no está ligado a identidad autenticada.
-- MODO RECOMENDADO (fase 4): desplegar Edge Function `delete-messages` (prueba de posesión de clave privada)
-- y luego REVOCAR esta policy:
--   drop policy if exists "mensajes_delete_anon" on public.mensajes;
-- El cliente intentará primero la Edge Function y solo usa fallback directo si está disponible.
create policy "mensajes_delete_anon"
on public.mensajes
for delete
to anon
using (true);

-- (Opcional) UPDATE: solo si en el futuro marcas "leido". Hoy no es requerido.
-- create policy "mensajes_update_anon"
-- on public.mensajes
-- for update
-- to anon
-- using (true)
-- with check (true);

-- Recomendado: índices para rendimiento
create index if not exists idx_mensajes_remitente_destinatario on public.mensajes(pin_remitente, pin_destinatario);
create index if not exists idx_mensajes_destinatario_remitente on public.mensajes(pin_destinatario, pin_remitente);
create index if not exists idx_mensajes_enviado_en on public.mensajes(enviado_en);

-- =========================
-- USUARIOS (clave pública por PIN)
-- =========================
alter table public.usuarios enable row level security;

drop policy if exists "usuarios_select_anon" on public.usuarios;
drop policy if exists "usuarios_insert_anon" on public.usuarios;
drop policy if exists "usuarios_update_anon" on public.usuarios;

-- SELECT: necesario para obtener la clave pública del contacto
create policy "usuarios_select_anon"
on public.usuarios
for select
to anon
using (true);

-- INSERT: necesario para publicar la clave pública propia (primera vez).
-- El cliente usa insert con ignoreDuplicates (no UPDATE) para no sobrescribir claves existentes.
create policy "usuarios_insert_anon"
on public.usuarios
for insert
to anon
with check (
  pin is not null
  and length(trim(pin)) = 8
  and clave_publica is not null
);

-- UPDATE intencionalmente NO permitido para anon.
-- Motivo: evitar secuestro de clave pública (MITM) por cualquier cliente con anon key.
-- Si en el futuro se necesita rotación de claves, hacerlo vía Edge Function/RPC con prueba criptográfica.
-- (No crear policy usuarios_update_anon)

-- =========================
-- STORAGE: bucket chat-files (adjuntos cifrados E2EE)
-- =========================
-- Crea el bucket si no existe (en Dashboard: Storage > New bucket, nombre: chat-files, privado).
-- Las policies de storage van sobre storage.objects.

-- Permitir subir archivos cifrados al bucket chat-files
drop policy if exists "chat_files_insert_anon" on storage.objects;
create policy "chat_files_insert_anon"
on storage.objects
for insert
to anon
with check (bucket_id = 'chat-files');

-- Permitir descargar archivos cifrados del bucket chat-files
drop policy if exists "chat_files_select_anon" on storage.objects;
create policy "chat_files_select_anon"
on storage.objects
for select
to anon
using (bucket_id = 'chat-files');

-- (Opcional) permitir borrar archivos propios si se implementa
-- drop policy if exists "chat_files_delete_anon" on storage.objects;
-- create policy "chat_files_delete_anon"
-- on storage.objects
-- for delete
-- to anon
-- using (bucket_id = 'chat-files');

-- =========================
-- REALTIME (broadcast) / nota
-- =========================
-- El app usa Realtime Broadcast (canales), no postgres_changes sobre mensajes.
-- Si usas postgres_changes en el futuro, deberás ajustar policies y la publicación.

-- =========================
-- VERIFICACIÓN RÁPIDA
-- =========================
-- 1) Confirmar RLS activo:
-- select tablename, rowsecurity from pg_tables where schemaname='public' and tablename in ('mensajes','usuarios');
-- 2) Probar borrado desde la app (Limpiar chat). Si falla, revisa el mensaje de consola.
-- 3) Para endurecer de verdad: migrar a Supabase Auth o proxy Edge Function con service_role.

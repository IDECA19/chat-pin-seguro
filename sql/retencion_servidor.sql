-- Retención automática en servidor (reduce datos/tráfico en Supabase)
-- Ejecutar en Supabase SQL Editor.

-- Opción A: borrar mensajes antiguos (ej. > 30 días) manualmente/programado
-- delete from public.mensajes where enviado_en < now() - interval '30 days';

-- Opción B: pg_cron (si está habilitado en tu proyecto Supabase)
-- select cron.schedule(
--   'kerix-purge-mensajes-30d',
--   '0 3 * * *', -- diario 03:00 UTC
--   $$ delete from public.mensajes where enviado_en < now() - interval '30 days'; $$
-- );

-- Opción C: Storage lifecycle para adjuntos (configurar en Dashboard > Storage > Lifecycle)
-- Recomendado: expirar objetos en bucket chat-files a 30 días.

-- Nota: la app también purga por chat al abrirlo según "Auto-destrucción en servidor"
-- en Ajustes. El cron del servidor es el más eficiente para reducir almacenamiento total.

-- Tabla para suscripciones Web Push (una por dispositivo/navegador por PIN)
-- Ejecutar en Supabase SQL Editor.

create table if not exists public.push_subscriptions (
  id bigserial primary key,
  pin text not null,
  endpoint text not null unique,
  subscription jsonb not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_pin on public.push_subscriptions(pin);

-- Actualiza updated_at
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
before update on public.push_subscriptions
for each row execute function public.set_updated_at();

-- RLS (ajusta según tu modelo de auth; este proyecto usa PIN anónimo sin auth de Supabase)
alter table public.push_subscriptions enable row level security;

-- Política simple para el modelo actual (anon). RECOMENDADO: endurecer con auth real.
drop policy if exists "push_sub_insert" on public.push_subscriptions;
create policy "push_sub_insert" on public.push_subscriptions
for insert to anon with check (true);

drop policy if exists "push_sub_select" on public.push_subscriptions;
create policy "push_sub_select" on public.push_subscriptions
for select to anon using (true);

drop policy if exists "push_sub_update" on public.push_subscriptions;
create policy "push_sub_update" on public.push_subscriptions
for update to anon using (true) with check (true);

drop policy if exists "push_sub_delete" on public.push_subscriptions;
create policy "push_sub_delete" on public.push_subscriptions
for delete to anon using (true);

-- NOTA DE SEGURIDAD (importante para ONG/periodistas):
-- Este modelo permite que cualquiera con la anon key lea suscripciones si conoce el endpoint/pin.
-- Lo ideal es usar Supabase Auth (usuarios reales) o un Edge Function con service_role para
-- insertar/consultar suscripciones, y NO exponer SELECT público. Ver README-push.md.

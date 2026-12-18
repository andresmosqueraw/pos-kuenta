-- =====================================================================
-- 5) Accesos pendientes por email
-- Permite asignar locales a alguien que todavía no se ha registrado.
-- Cuando esa persona crea su cuenta, el acceso pasa solo a acceso_restaurante.
--
-- Uso:
--   insert into public.acceso_pendiente (email, restaurante_id, rol)
--   select 'persona@ejemplo.com', id, 'cajero' from public.restaurante
--   where nombre in ('Ana Gourmet', 'Anita Gourmet')
--   on conflict do nothing;
-- =====================================================================

create table if not exists public.acceso_pendiente (
  email text not null,
  restaurante_id bigint not null references public.restaurante (id) on delete cascade,
  rol text not null default 'cajero' check (rol in ('admin', 'cajero')),
  creado_en timestamptz not null default now(),
  primary key (email, restaurante_id)
);

-- Sin políticas: solo se administra desde SQL / panel de Supabase
alter table public.acceso_pendiente enable row level security;

create or replace function public.aplicar_accesos_pendientes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null then
    insert into public.acceso_restaurante (user_id, restaurante_id, rol)
    select new.id, p.restaurante_id, p.rol
    from public.acceso_pendiente p
    where lower(p.email) = lower(new.email)
    on conflict do nothing;

    delete from public.acceso_pendiente where lower(email) = lower(new.email);
  end if;
  return new;
end;
$$;

revoke all on function public.aplicar_accesos_pendientes() from public, anon, authenticated;

drop trigger if exists aplicar_accesos_pendientes on auth.users;
create trigger aplicar_accesos_pendientes
  after insert on auth.users
  for each row execute function public.aplicar_accesos_pendientes();

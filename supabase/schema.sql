-- =====================================================================
-- NIDO · Base de datos para Supabase
-- Todo lleva el prefijo nido_ para poder compartir proyecto con otras apps (p. ej. Finanzas)
-- sin tocar sus tablas.
-- Pega TODO este archivo en Supabase → SQL Editor → New query → Run.
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- ---------- 1. Perfiles (nombre y email de cada persona) ----------
create table if not exists public.nido_profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text unique,
  name       text,
  created_at timestamptz not null default now()
);
alter table public.nido_profiles enable row level security;

drop policy if exists "nido perfil: ver el propio" on public.nido_profiles;
create policy "nido perfil: ver el propio" on public.nido_profiles
  for select using (id = auth.uid());

drop policy if exists "nido perfil: editar el propio" on public.nido_profiles;
create policy "nido perfil: editar el propio" on public.nido_profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Crea el perfil automáticamente cuando alguien se registra
create or replace function public.nido_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.nido_profiles (id, email, name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists nido_on_auth_user_created on auth.users;
create trigger nido_on_auth_user_created
  after insert on auth.users
  for each row execute function public.nido_handle_new_user();
revoke all on function public.nido_handle_new_user() from public, anon, authenticated;

-- Perfiles para usuarios que ya existieran antes de ejecutar este archivo
insert into public.nido_profiles (id, email, name)
select id, lower(email), coalesce(raw_user_meta_data->>'name', split_part(email, '@', 1))
from auth.users
on conflict (id) do nothing;

-- ---------- 2. Elementos de la app (listas, tareas, notas, medidas…) ----------
-- Todo se guarda en una sola tabla: "col" dice qué es (tasks, notes, measures…)
-- y "data" guarda el contenido. Así se pueden añadir apartados nuevos sin tocar la base.
create table if not exists public.nido_items (
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  col        text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, col, id)
);
create index if not exists nido_items_user_col on public.nido_items (user_id, col);
alter table public.nido_items enable row level security;
alter table public.nido_items replica identity full;

-- ---------- 3. Notas compartidas ----------
create table if not exists public.nido_note_shares (
  owner_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  note_id      text not null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  seen_at      timestamptz,
  primary key (owner_id, note_id, recipient_id)
);
create index if not exists nido_note_shares_recipient on public.nido_note_shares (recipient_id);
alter table public.nido_note_shares enable row level security;
alter table public.nido_note_shares replica identity full;

-- Permisos de items: cada persona solo ve y toca lo suyo,
-- y además puede LEER las notas que otra persona le ha compartido.
drop policy if exists "nido items: ver lo propio o compartido" on public.nido_items;
create policy "nido items: ver lo propio o compartido" on public.nido_items
  for select using (
    user_id = auth.uid()
    or (col = 'notes' and exists (
      select 1 from public.nido_note_shares s
      where s.owner_id = nido_items.user_id and s.note_id = nido_items.id and s.recipient_id = auth.uid()))
  );

drop policy if exists "nido items: crear lo propio" on public.nido_items;
create policy "nido items: crear lo propio" on public.nido_items
  for insert with check (user_id = auth.uid());

drop policy if exists "nido items: editar lo propio" on public.nido_items;
create policy "nido items: editar lo propio" on public.nido_items
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "nido items: borrar lo propio" on public.nido_items;
create policy "nido items: borrar lo propio" on public.nido_items
  for delete using (user_id = auth.uid());

-- Permisos de note_shares
drop policy if exists "nido compartir: ver" on public.nido_note_shares;
create policy "nido compartir: ver" on public.nido_note_shares
  for select using (owner_id = auth.uid() or recipient_id = auth.uid());

drop policy if exists "nido compartir: crear mis notas" on public.nido_note_shares;
create policy "nido compartir: crear mis notas" on public.nido_note_shares
  for insert with check (
    owner_id = auth.uid() and recipient_id <> auth.uid()
    and exists (select 1 from public.nido_items i where i.user_id = auth.uid() and i.col = 'notes' and i.id = note_id));

drop policy if exists "nido compartir: marcar como vista" on public.nido_note_shares;
create policy "nido compartir: marcar como vista" on public.nido_note_shares
  for update using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

drop policy if exists "nido compartir: quitar" on public.nido_note_shares;
create policy "nido compartir: quitar" on public.nido_note_shares
  for delete using (owner_id = auth.uid() or recipient_id = auth.uid());

-- Buscar a una persona por su email exacto (para compartir), sin poder listar a todos
create or replace function public.nido_find_profile(p_email text)
returns table (id uuid, name text, email text)
language sql security definer set search_path = public stable as $$
  select p.id, p.name, p.email from public.nido_profiles p
  where p.email = lower(trim(p_email)) and p.id <> auth.uid()
  limit 1;
$$;
revoke all on function public.nido_find_profile(text) from public, anon;
grant execute on function public.nido_find_profile(text) to authenticated;

-- Nombres de las personas con las que comparto o que me comparten
create or replace function public.nido_share_people()
returns table (id uuid, name text, email text)
language sql security definer set search_path = public stable as $$
  select distinct p.id, p.name, p.email from public.nido_profiles p
  join public.nido_note_shares s on (s.recipient_id = p.id and s.owner_id = auth.uid())
                            or (s.owner_id = p.id and s.recipient_id = auth.uid());
$$;
revoke all on function public.nido_share_people() from public, anon;
grant execute on function public.nido_share_people() to authenticated;

-- ---------- 4. Tiempo real (sincronización entre dispositivos) ----------
do $$ begin
  begin alter publication supabase_realtime add table public.nido_items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.nido_note_shares; exception when duplicate_object then null; end;
end $$;

-- ---------- 5. Fotos (almacenamiento privado) ----------
insert into storage.buckets (id, name, public)
values ('nido-photos', 'nido-photos', false)
on conflict (id) do nothing;

-- Cada persona sube y borra solo en su carpeta (photos/<su id>/...)
drop policy if exists "nido fotos: subir las mías" on storage.objects;
create policy "nido fotos: subir las mías" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'nido-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "nido fotos: borrar las mías" on storage.objects;
create policy "nido fotos: borrar las mías" on storage.objects
  for delete to authenticated
  using (bucket_id = 'nido-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- Ver fotos: las mías, y las de quien me ha compartido alguna nota
drop policy if exists "nido fotos: ver" on storage.objects;
create policy "nido fotos: ver" on storage.objects
  for select to authenticated
  using (bucket_id = 'nido-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.nido_note_shares s
               where s.recipient_id = auth.uid() and s.owner_id::text = (storage.foldername(name))[1])));

-- =====================================================================
-- 6. NIDO compartido: varias cuentas usando el mismo NIDO
-- (Dani invita a Elena desde Ajustes y los dos ven y editan lo mismo)
-- =====================================================================
create table if not exists public.nido_members (
  owner_id   uuid not null references auth.users(id) on delete cascade default auth.uid(),
  member_id  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, member_id)
);
create unique index if not exists nido_members_one_space on public.nido_members (member_id);
alter table public.nido_members enable row level security;
drop policy if exists "nido miembros: ver" on public.nido_members;
create policy "nido miembros: ver" on public.nido_members for select using (owner_id = auth.uid() or member_id = auth.uid());
drop policy if exists "nido miembros: invitar" on public.nido_members;
create policy "nido miembros: invitar" on public.nido_members for insert with check (owner_id = auth.uid() and member_id <> auth.uid());
drop policy if exists "nido miembros: quitar" on public.nido_members;
create policy "nido miembros: quitar" on public.nido_members for delete using (owner_id = auth.uid() or member_id = auth.uid());

create or replace function public.nido_can(owner uuid) returns boolean language sql security definer set search_path = public stable as $$
  select owner = auth.uid() or exists (select 1 from public.nido_members m where m.owner_id = owner and m.member_id = auth.uid()); $$;
create or replace function public.nido_can_text(owner text) returns boolean language sql security definer set search_path = public stable as $$
  select owner = auth.uid()::text or exists (select 1 from public.nido_members m where m.owner_id::text = owner and m.member_id = auth.uid()); $$;
revoke all on function public.nido_can(uuid) from public, anon;  grant execute on function public.nido_can(uuid) to authenticated;
revoke all on function public.nido_can_text(text) from public, anon;  grant execute on function public.nido_can_text(text) to authenticated;

drop policy if exists "nido items: ver lo propio o compartido" on public.nido_items;
create policy "nido items: ver lo propio o compartido" on public.nido_items for select using (
  public.nido_can(user_id) or (col = 'notes' and exists (select 1 from public.nido_note_shares s
    where s.owner_id = nido_items.user_id and s.note_id = nido_items.id and s.recipient_id = auth.uid())));
drop policy if exists "nido items: crear lo propio" on public.nido_items;
create policy "nido items: crear lo propio" on public.nido_items for insert with check (public.nido_can(user_id));
drop policy if exists "nido items: editar lo propio" on public.nido_items;
create policy "nido items: editar lo propio" on public.nido_items for update using (public.nido_can(user_id)) with check (public.nido_can(user_id));
drop policy if exists "nido items: borrar lo propio" on public.nido_items;
create policy "nido items: borrar lo propio" on public.nido_items for delete using (public.nido_can(user_id));

drop policy if exists "nido compartir: crear mis notas" on public.nido_note_shares;
create policy "nido compartir: crear mis notas" on public.nido_note_shares for insert with check (
  public.nido_can(owner_id) and recipient_id <> auth.uid()
  and exists (select 1 from public.nido_items i where i.user_id = owner_id and i.col = 'notes' and i.id = note_id));
drop policy if exists "nido compartir: ver" on public.nido_note_shares;
create policy "nido compartir: ver" on public.nido_note_shares for select using (public.nido_can(owner_id) or recipient_id = auth.uid());
drop policy if exists "nido compartir: quitar" on public.nido_note_shares;
create policy "nido compartir: quitar" on public.nido_note_shares for delete using (public.nido_can(owner_id) or recipient_id = auth.uid());

drop policy if exists "nido fotos: subir las mías" on storage.objects;
create policy "nido fotos: subir las mías" on storage.objects for insert to authenticated
  with check (bucket_id = 'nido-photos' and public.nido_can_text((storage.foldername(name))[1]));
drop policy if exists "nido fotos: borrar las mías" on storage.objects;
create policy "nido fotos: borrar las mías" on storage.objects for delete to authenticated
  using (bucket_id = 'nido-photos' and public.nido_can_text((storage.foldername(name))[1]));
drop policy if exists "nido fotos: ver" on storage.objects;
create policy "nido fotos: ver" on storage.objects for select to authenticated
  using (bucket_id = 'nido-photos' and (public.nido_can_text((storage.foldername(name))[1])
    or exists (select 1 from public.nido_note_shares s where s.recipient_id = auth.uid() and s.owner_id::text = (storage.foldername(name))[1])));

create or replace function public.nido_space_people() returns table (id uuid, name text, email text, role text)
language sql security definer set search_path = public stable as $$
  select p.id, p.name, p.email, case when m.owner_id = p.id then 'owner' else 'member' end
  from public.nido_members m join public.nido_profiles p on p.id in (m.owner_id, m.member_id)
  where m.owner_id = auth.uid() or m.member_id = auth.uid(); $$;
revoke all on function public.nido_space_people() from public, anon;  grant execute on function public.nido_space_people() to authenticated;
do $$ begin begin alter publication supabase_realtime add table public.nido_members; exception when duplicate_object then null; end; end $$;

-- ---------- Freelance: espacio privado (solo lo ve quien lo crea, nunca el NIDO compartido) ----------
create table if not exists public.nido_private (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.nido_private enable row level security;
drop policy if exists "nido privado: solo yo" on public.nido_private;
create policy "nido privado: solo yo" on public.nido_private for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

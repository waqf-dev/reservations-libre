-- =====================================================================
-- Marque blanche : nom, couleur et options de la structure (une seule ligne).
-- Lisible par tous (nom et couleur affichés sur la page de pointage), modifiable par l'administrateur.
-- =====================================================================

create table if not exists structure (
  id int primary key default 1 check (id = 1),
  nom text not null default 'Mon association',
  ville text not null default '',
  contact text not null default '',
  couleur text not null default '#0f766e',
  mod_pointage boolean not null default true,   -- pointage des arrivées le jour J (bénévoles avec un code)
  mod_google boolean not null default false,    -- réservations reçues d'un formulaire Google
  mod_liaison boolean not null default false,   -- lecture du pointage par un autre outil (ex. Aïd)
  maj_le timestamptz not null default now()
);
insert into structure (id) values (1) on conflict do nothing;
alter table structure enable row level security;
drop policy if exists structure_lecture on structure;
create policy structure_lecture on structure for select to anon, authenticated using (true);
revoke insert, update, delete on structure from anon, authenticated;

create or replace function modifier_structure(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not est_admin() then raise exception 'Réservé à l''administrateur'; end if;
  if p ? 'couleur' and (p->>'couleur') !~ '^#[0-9a-fA-F]{6}$' then return 'Couleur invalide (format #RRGGBB).'; end if;
  if p ? 'nom' and length(trim(p->>'nom')) = 0 then return 'Le nom est obligatoire.'; end if;
  update structure set
    nom = coalesce(left(trim(p->>'nom'), 80), nom),
    ville = coalesce(left(trim(p->>'ville'), 80), ville),
    contact = coalesce(left(trim(p->>'contact'), 160), contact),
    couleur = coalesce(p->>'couleur', couleur),
    mod_pointage = coalesce((p->>'mod_pointage')::boolean, mod_pointage),
    mod_google = coalesce((p->>'mod_google')::boolean, mod_google),
    mod_liaison = coalesce((p->>'mod_liaison')::boolean, mod_liaison),
    maj_le = now()
  where id = 1;
  return 'ok';
end $$;
revoke all on function modifier_structure(jsonb) from public, anon;
grant execute on function modifier_structure(jsonb) to authenticated;

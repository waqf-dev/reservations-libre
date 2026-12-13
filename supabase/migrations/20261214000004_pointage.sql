-- =====================================================================
-- Pointage du jour J par des bénévoles, sans compte : un code à 8 chiffres par poste (entrée, accueil…).
-- Le bénévole ne voit que les champs choisis (« visible au pointage » : oui, ou masqué : 06 •• •• 34 56).
-- Plusieurs téléphones pointent en même temps : chacun relit l'état toutes les quelques secondes.
-- =====================================================================

create table if not exists codes_pointage (
  id uuid primary key default gen_random_uuid(),
  evenement_id uuid not null references evenements on delete cascade,
  nom text not null check (length(trim(nom)) between 1 and 60),
  code text not null unique check (code ~ '^\d{8}$'),
  actif boolean not null default true,
  cree_le timestamptz not null default now()
);
alter table codes_pointage enable row level security;
drop policy if exists codes_lecture on codes_pointage;
drop policy if exists codes_modif on codes_pointage;
drop policy if exists codes_suppr on codes_pointage;
create policy codes_lecture on codes_pointage for select to authenticated using (est_responsable());
create policy codes_modif on codes_pointage for update to authenticated using (est_responsable()) with check (est_responsable());
create policy codes_suppr on codes_pointage for delete to authenticated using (est_responsable());
revoke all on codes_pointage from anon;
revoke insert on codes_pointage from authenticated;   -- uniquement par creer_code_pointage() (code tiré au hasard)

-- Anti-devinette : 20 codes ou jetons faux en 10 min depuis la même adresse = blocage 10 min
create table if not exists acces_echecs (ip text not null, le timestamptz not null default now());
alter table acces_echecs enable row level security;   -- aucune règle : inaccessible depuis le navigateur

create or replace function _ip() returns text
language sql stable as $$
  select coalesce(nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''), 'inconnu');
$$;

create or replace function _verifier_blocage() returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from acces_echecs e where e.ip = _ip() and e.le > now() - interval '10 minutes') >= 20 then
    raise exception 'Trop d''essais erronés : réessayez dans 10 minutes.';
  end if;
end $$;

create or replace function _noter_echec() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into acces_echecs (ip) values (_ip());
  delete from acces_echecs where le < now() - interval '1 day';
end $$;

create or replace function _code_hasard() returns text
language sql volatile set search_path = public, extensions as $$
  select lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 100000000)::text, 8, '0');
$$;

create or replace function creer_code_pointage(p_evenement uuid, p_nom text) returns text
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if not est_responsable() then raise exception 'Connexion requise'; end if;
  if not exists (select 1 from evenements where id = p_evenement) then raise exception 'Événement introuvable'; end if;
  loop
    k := _code_hasard();
    exit when not exists (select 1 from codes_pointage where code = k);
  end loop;
  insert into codes_pointage (evenement_id, nom, code) values (p_evenement, coalesce(nullif(left(trim(p_nom), 60), ''), 'Pointage'), k);
  return k;
end $$;

-- Code → poste de pointage (actif, événement non archivé). Code faux : échec noté et ligne vide
-- (pas d'exception, sinon l'échec noté serait annulé avec elle).
create or replace function _pointage_poste(p_code text) returns codes_pointage
language plpgsql security definer set search_path = public as $$
declare k text := regexp_replace(coalesce(p_code, ''), '\D', '', 'g'); r codes_pointage;
begin
  perform _verifier_blocage();
  select c.* into r from codes_pointage c join evenements e on e.id = c.evenement_id
  where c.code = k and c.actif and not e.archive and (select mod_pointage from structure where id = 1);
  if r.id is null then perform _noter_echec(); end if;
  return r;
end $$;

create or replace function _masquer(p_type text, v jsonb) returns jsonb
language sql immutable as $$
  select case
    when v is null then null
    when p_type = 'telephone' then to_jsonb('•• •• •• ' || substr(right(regexp_replace(v #>> '{}', '\D', '', 'g'), 4), 1, 2) || ' ' || right(regexp_replace(v #>> '{}', '\D', '', 'g'), 2))
    when p_type = 'email' then to_jsonb(left(v #>> '{}', 1) || '•••@' || split_part(v #>> '{}', '@', 2))
    when jsonb_typeof(v) = 'string' then to_jsonb(left(v #>> '{}', 3) || '…')
    else v end;
$$;

-- Données visibles par le bénévole pour une réservation
create or replace function _pointage_donnees(p_evenement uuid, d jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(c.cle, case when c.visible_pointage = 'masque' then _masquer(c.type, d -> c.cle) else d -> c.cle end), '{}')
  from champs c where c.evenement_id = p_evenement and c.visible_pointage <> 'non' and d ? c.cle;
$$;

-- Ouverture : événement, champs visibles et liste complète
create or replace function pointage_ouvrir(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p codes_pointage := _pointage_poste(p_code);
begin
  if p.id is null then return jsonb_build_object('erreur', 'Code inconnu ou désactivé.'); end if;
  return jsonb_build_object(
    'poste', p.nom,
    'evenement', (select jsonb_build_object('nom', e.nom, 'date', e.date_evt, 'lieu', e.lieu) from evenements e where e.id = p.evenement_id),
    'champs', (select coalesce(jsonb_agg(jsonb_build_object('cle', c.cle, 'libelle', c.libelle, 'type', c.type, 'masque', c.visible_pointage = 'masque') order by c.ordre), '[]')
               from champs c where c.evenement_id = p.evenement_id and c.visible_pointage <> 'non'),
    'liste', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'numero', r.numero, 'arrive_le', r.arrive_le, 'arrive_par', r.arrive_par,
               'donnees', _pointage_donnees(p.evenement_id, r.donnees)) order by r.numero), '[]')
               from reservations r where r.evenement_id = p.evenement_id));
end $$;

-- Relecture légère (toutes les quelques secondes) : qui est arrivé
create or replace function pointage_etat(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p codes_pointage := _pointage_poste(p_code);
begin
  if p.id is null then return jsonb_build_object('erreur', 'Code inconnu ou désactivé.'); end if;
  return jsonb_build_object('etat', (select coalesce(jsonb_agg(jsonb_build_array(r.id, r.arrive_le, r.arrive_par)), '[]')
    from reservations r where r.evenement_id = p.evenement_id));
end $$;

create or replace function pointage_marquer(p_code text, p_id uuid, p_arrive boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p codes_pointage := _pointage_poste(p_code); r timestamptz;
begin
  if p.id is null then return jsonb_build_object('erreur', 'Code inconnu ou désactivé.'); end if;
  update reservations set
    arrive_le = case when p_arrive then coalesce(arrive_le, now()) end,
    arrive_par = case when p_arrive then coalesce(nullif(arrive_par, ''), p.nom) else '' end
  where id = p_id and evenement_id = p.evenement_id returning arrive_le into r;
  if not found then return jsonb_build_object('erreur', 'Réservation introuvable.'); end if;
  return jsonb_build_object('arrive_le', r);
end $$;

revoke all on function _ip() from public, anon, authenticated;
revoke all on function _verifier_blocage() from public, anon, authenticated;
revoke all on function _noter_echec() from public, anon, authenticated;
revoke all on function _code_hasard() from public, anon, authenticated;
revoke all on function _pointage_poste(text) from public, anon, authenticated;
revoke all on function _masquer(text, jsonb) from public, anon, authenticated;
revoke all on function _pointage_donnees(uuid, jsonb) from public, anon, authenticated;
revoke all on function creer_code_pointage(uuid, text) from public, anon;
grant execute on function creer_code_pointage(uuid, text) to authenticated;
grant execute on function pointage_ouvrir(text) to anon, authenticated;
grant execute on function pointage_etat(text) to anon, authenticated;
grant execute on function pointage_marquer(text, uuid, boolean) to anon, authenticated;

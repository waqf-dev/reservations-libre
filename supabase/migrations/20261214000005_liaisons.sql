-- =====================================================================
-- Liaisons (options de l'écran Structure), par jeton secret créé par l'administrateur :
--  · « google »  : un formulaire Google envoie chaque réponse comme nouvelle réservation ;
--  · « lecture » : un autre outil (ex. Aïd) lit le pointage d'un événement, EN LECTURE SEULE
--                  (n°, heure d'arrivée et seulement les champs cochés « transmis à l'outil relié »).
-- Le jeton n'est montré qu'une fois ; la base n'en garde que l'empreinte.
-- =====================================================================

create table if not exists jetons (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('google', 'lecture')),
  evenement_id uuid not null references evenements on delete cascade,
  nom text not null default '',
  empreinte text not null unique,
  cree_le timestamptz not null default now(),
  dernier_usage timestamptz,
  nb_usages int not null default 0
);
alter table jetons enable row level security;
drop policy if exists jetons_lecture on jetons;
drop policy if exists jetons_suppr on jetons;
create policy jetons_lecture on jetons for select to authenticated using (est_admin());
create policy jetons_suppr on jetons for delete to authenticated using (est_admin());
revoke all on jetons from anon;
revoke insert, update on jetons from authenticated;

create or replace function _empreinte(p text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex');
$$;

create or replace function creer_jeton(p_type text, p_evenement uuid, p_nom text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare j text;
begin
  if not est_admin() then raise exception 'Réservé à l''administrateur'; end if;
  if p_type not in ('google', 'lecture') then raise exception 'Type de liaison inconnu'; end if;
  if not exists (select 1 from evenements where id = p_evenement) then raise exception 'Événement introuvable'; end if;
  j := 'rsv_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into jetons (type, evenement_id, nom, empreinte) values (p_type, p_evenement, left(trim(coalesce(p_nom, '')), 60), _empreinte(j));
  return j;
end $$;

-- Jeton → ligne (option activée dans l'écran Structure). Jeton faux : échec noté, ligne vide.
create or replace function _jeton(p_jeton text, p_type text) returns jetons
language plpgsql security definer set search_path = public as $$
declare r jetons;
begin
  perform _verifier_blocage();
  select j.* into r from jetons j join evenements e on e.id = j.evenement_id
  where j.empreinte = _empreinte(p_jeton) and j.type = p_type and not e.archive
    and (select case when p_type = 'google' then mod_google else mod_liaison end from structure where id = 1);
  if r.id is null then perform _noter_echec();
  else update jetons set dernier_usage = now(), nb_usages = nb_usages + 1 where id = r.id; end if;
  return r;
end $$;

-- Formulaire Google : p_reponses = {"Titre de la question": "réponse", …}
-- Rangement par titre de question = nom du champ (sans tenir compte des accents ni des majuscules).
-- Une valeur refusée n'empêche pas l'enregistrement : la réservation est marquée « à vérifier ».
create or replace function recevoir_google_form(p_jeton text, p_reponses jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j jetons := _jeton(p_jeton, 'google'); k text; v jsonb; c text; d jsonb := '{}'; autres jsonb := '{}'; n int;
begin
  if j.id is null then return jsonb_build_object('erreur', 'Jeton invalide ou liaison désactivée.'); end if;
  if jsonb_typeof(p_reponses) <> 'object' then return jsonb_build_object('erreur', 'Réponses attendues sous forme d''objet.'); end if;
  if (select count(*) from reservations where evenement_id = j.evenement_id and source = 'google' and cree_le > now() - interval '1 hour') >= 500 then
    return jsonb_build_object('erreur', 'Trop de réponses en une heure.');
  end if;
  for k, v in select * from jsonb_each(p_reponses) loop
    select ch.cle into c from champs ch where ch.evenement_id = j.evenement_id and (_norm_txt(ch.libelle) = _norm_txt(k) or ch.cle = k)
    order by ch.ordre limit 1;
    if c is not null then d := d || jsonb_build_object(c, v);
    else autres := autres || jsonb_build_object(left(k, 120), left(v #>> '{}', 500)); end if;
  end loop;
  insert into reservations (evenement_id, donnees, source, brut)
  values (j.evenement_id, d, 'google', case when autres <> '{}' then jsonb_build_object('non_ranges', autres) end)
  returning numero into n;
  return jsonb_build_object('numero', n);
end $$;

-- Lecture par l'outil relié : n°, arrivée, et les seuls champs « transmis à l'outil relié »
create or replace function lecture_pointage(p_jeton text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j jetons := _jeton(p_jeton, 'lecture');
begin
  if j.id is null then return jsonb_build_object('erreur', 'Jeton invalide ou liaison désactivée.'); end if;
  return jsonb_build_object(
    'evenement', (select jsonb_build_object('nom', e.nom, 'date', e.date_evt, 'lieu', e.lieu) from evenements e where e.id = j.evenement_id),
    'champs', (select coalesce(jsonb_agg(jsonb_build_object('cle', c.cle, 'libelle', c.libelle, 'type', c.type) order by c.ordre), '[]')
               from champs c where c.evenement_id = j.evenement_id and c.liaison),
    'liste', (select coalesce(jsonb_agg(jsonb_build_object('numero', r.numero, 'arrive_le', r.arrive_le,
               'donnees', (select coalesce(jsonb_object_agg(c.cle, r.donnees -> c.cle), '{}') from champs c
                           where c.evenement_id = j.evenement_id and c.liaison and r.donnees ? c.cle)) order by r.numero), '[]')
              from reservations r where r.evenement_id = j.evenement_id),
    'lu_le', now());
end $$;

revoke all on function _empreinte(text) from public, anon, authenticated;
revoke all on function _jeton(text, text) from public, anon, authenticated;
revoke all on function creer_jeton(text, uuid, text) from public, anon;
grant execute on function creer_jeton(text, uuid, text) to authenticated;
grant execute on function recevoir_google_form(text, jsonb) to anon, authenticated;
grant execute on function lecture_pointage(text) to anon, authenticated;

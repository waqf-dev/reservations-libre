-- =====================================================================
-- Réservations libre : comptes des responsables
-- Connexion par numéro de téléphone + mot de passe. Le numéro devient l'identifiant interne
-- 06XXXXXXXX@reservations.invalid (aucun e-mail n'est envoyé).
-- Le premier compte est administrateur (réglages de la structure, comptes, liaisons) ;
-- les responsables gèrent les événements, les champs, les réservations et les codes de pointage.
-- =====================================================================

create or replace function _tel_norm(p_tel text) returns text
language sql immutable as $$
  select case when length(d) = 11 and d like '33%' then '0' || substr(d, 3) else d end
  from (select regexp_replace(coalesce(p_tel, ''), '\D', '', 'g') as d) x;
$$;

create or replace function est_responsable() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users where id = auth.uid() and email like '%@reservations.invalid');
$$;

create or replace function est_admin() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users where id = auth.uid() and email like '%@reservations.invalid'
    and raw_app_meta_data->>'role' = 'admin');
$$;

create or replace function _creer_compte(p_tel text, p_nom text, p_mdp text, p_admin boolean)
returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
declare t text := _tel_norm(p_tel); em text; uid uuid := gen_random_uuid();
begin
  if length(t) <> 10 then return 'Numéro de téléphone invalide (10 chiffres).'; end if;
  if length(coalesce(p_mdp, '')) < 8 then return 'Mot de passe trop court (8 caractères minimum).'; end if;
  em := t || '@reservations.invalid';
  if exists (select 1 from auth.users where email = em) then return 'Ce numéro a déjà un compte.'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    extensions.crypt(p_mdp, extensions.gen_salt('bf')), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'role', case when p_admin then 'admin' else 'responsable' end),
    jsonb_build_object('nom', left(trim(coalesce(p_nom, '')), 80)), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', uid::text, now(), now(), now());
  return 'ok';
end $$;

-- Premier compte (administrateur) : possible seulement tant qu'aucun compte n'existe
create or replace function besoin_premier_compte() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select not exists (select 1 from auth.users where email like '%@reservations.invalid');
$$;

create or replace function premier_compte(p_tel text, p_nom text, p_mdp text)
returns text
language plpgsql security definer set search_path = public, auth as $$
begin
  perform pg_advisory_xact_lock(4149);
  if not besoin_premier_compte() then return 'Un compte existe déjà : connectez-vous.'; end if;
  return _creer_compte(p_tel, p_nom, p_mdp, true);
end $$;

create or replace function liste_responsables()
returns table (id uuid, tel text, nom text, admin boolean, derniere_connexion timestamptz)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not est_responsable() then raise exception 'Connexion requise'; end if;
  return query
    select u.id, split_part(u.email, '@', 1)::text, coalesce(u.raw_user_meta_data->>'nom', '')::text,
      coalesce(u.raw_app_meta_data->>'role', '') = 'admin', u.last_sign_in_at
    from auth.users u where u.email like '%@reservations.invalid' order by 4 desc, 3, 2;
end $$;

create or replace function creer_responsable(p_tel text, p_nom text, p_mdp text, p_admin boolean default false)
returns text
language plpgsql security definer set search_path = public, auth as $$
begin
  if not est_admin() then raise exception 'Réservé à l''administrateur'; end if;
  return _creer_compte(p_tel, p_nom, p_mdp, coalesce(p_admin, false));
end $$;

-- Mot de passe : l'administrateur pour tout le monde, chacun pour lui-même
create or replace function changer_mdp_responsable(p_id uuid, p_mdp text)
returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not (est_admin() or (est_responsable() and p_id = auth.uid())) then raise exception 'Non autorisé'; end if;
  if length(coalesce(p_mdp, '')) < 8 then return 'Mot de passe trop court (8 caractères minimum).'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_mdp, extensions.gen_salt('bf')), updated_at = now()
  where id = p_id and email like '%@reservations.invalid';
  return 'ok';
end $$;

create or replace function supprimer_responsable(p_id uuid)
returns text
language plpgsql security definer set search_path = public, auth as $$
begin
  if not est_admin() then raise exception 'Réservé à l''administrateur'; end if;
  if p_id = auth.uid() then return 'Vous ne pouvez pas supprimer votre propre compte.'; end if;
  delete from auth.users where id = p_id and email like '%@reservations.invalid';
  return 'ok';
end $$;

revoke all on function _tel_norm(text) from public;
revoke all on function _creer_compte(text, text, text, boolean) from public, anon, authenticated;
revoke all on function liste_responsables() from public, anon;
revoke all on function creer_responsable(text, text, text, boolean) from public, anon;
revoke all on function changer_mdp_responsable(uuid, text) from public, anon;
revoke all on function supprimer_responsable(uuid) from public, anon;
grant execute on function _tel_norm(text) to anon, authenticated;
grant execute on function est_responsable() to anon, authenticated;
grant execute on function est_admin() to anon, authenticated;
grant execute on function besoin_premier_compte() to anon, authenticated;
grant execute on function premier_compte(text, text, text) to anon, authenticated;
grant execute on function liste_responsables() to authenticated;
grant execute on function creer_responsable(text, text, text, boolean) to authenticated;
grant execute on function changer_mdp_responsable(uuid, text) to authenticated;
grant execute on function supprimer_responsable(uuid) to authenticated;

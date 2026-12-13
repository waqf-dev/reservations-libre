-- =====================================================================
-- Événements, champs personnalisables et réservations.
-- Chaque événement a sa liste de champs (texte court, texte long, nombre, montant en €, date, heure,
-- téléphone, e-mail, adresse, liste de choix, case à cocher). Les valeurs sont contrôlées et
-- normalisées par la base elle-même, quelle que soit leur origine (saisie, import Excel, formulaire Google).
-- =====================================================================

create table if not exists evenements (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(trim(nom)) between 1 and 120),
  date_evt date,
  lieu text not null default '',
  note text not null default '',
  archive boolean not null default false,
  cree_le timestamptz not null default now()
);

create table if not exists champs (
  id uuid primary key default gen_random_uuid(),
  evenement_id uuid not null references evenements on delete cascade,
  cle text not null,
  libelle text not null,
  type text not null check (type in ('texte', 'texte_long', 'nombre', 'montant', 'date', 'heure', 'telephone', 'email', 'adresse', 'choix', 'case')),
  obligatoire boolean not null default false,
  options text[] not null default '{}',
  visible_pointage text not null default 'non' check (visible_pointage in ('non', 'oui', 'masque')),
  liaison boolean not null default false,       -- transmis à l'outil relié (ex. Aïd), en lecture seule
  ordre int not null default 0,
  unique (evenement_id, cle)
);

create table if not exists reservations (
  id uuid primary key default gen_random_uuid(),
  evenement_id uuid not null references evenements on delete cascade,
  numero int not null,
  donnees jsonb not null default '{}',
  arrive_le timestamptz,
  arrive_par text not null default '',
  source text not null default 'saisie' check (source in ('saisie', 'import', 'google')),
  a_verifier boolean not null default false,
  brut jsonb,                                    -- réponses du formulaire non rangées ou refusées
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (evenement_id, numero)
);
create index if not exists reservations_evt on reservations (evenement_id);

-- ---------------------------------------------------------------- Contrôle des valeurs
create or replace function _norm_txt(t text) returns text
language sql immutable as $$
  select trim(regexp_replace(translate(lower(coalesce(t, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '[^a-z0-9]+', ' ', 'g'));
$$;

create or replace function _champ_valeur(p_type text, p_options text[], v jsonb) returns jsonb
language plpgsql immutable as $$
declare s text; n numeric; d text;
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) = 'boolean' and p_type = 'case' then return v; end if;
  if jsonb_typeof(v) = 'array' then
    s := (select string_agg(x, ', ') from jsonb_array_elements_text(v) x);
  else
    s := trim(v #>> '{}');
  end if;
  s := coalesce(s, '');
  if s = '' then return case when p_type = 'case' then 'false'::jsonb else null end; end if;
  if p_type = 'texte' then
    if length(s) > 200 then raise exception 'trop long (200 caractères au plus)'; end if;
    return to_jsonb(s);
  elsif p_type = 'texte_long' then
    if length(s) > 4000 then raise exception 'trop long (4000 caractères au plus)'; end if;
    return to_jsonb(s);
  elsif p_type = 'adresse' then
    if length(s) > 300 then raise exception 'trop longue (300 caractères au plus)'; end if;
    return to_jsonb(s);
  elsif p_type in ('nombre', 'montant') then
    d := replace(regexp_replace(s, '[\s€ ]', '', 'g'), ',', '.');
    if d !~ '^-?\d+(\.\d+)?$' then raise exception 'nombre attendu'; end if;
    n := d::numeric;
    if p_type = 'montant' then
      if n < 0 then raise exception 'montant négatif'; end if;
      n := round(n, 2);
    end if;
    if abs(n) > 1e9 then raise exception 'nombre trop grand'; end if;
    return to_jsonb(n);
  elsif p_type = 'date' then
    if s ~ '^\d{1,2}/\d{1,2}/\d{4}$' then
      d := to_char(make_date(split_part(s, '/', 3)::int, split_part(s, '/', 2)::int, split_part(s, '/', 1)::int), 'YYYY-MM-DD');
    elsif s ~ '^\d{4}-\d{2}-\d{2}' then
      d := to_char(make_date(substr(s, 1, 4)::int, substr(s, 6, 2)::int, substr(s, 9, 2)::int), 'YYYY-MM-DD');
    else raise exception 'date attendue (JJ/MM/AAAA)'; end if;
    return to_jsonb(d);
  elsif p_type = 'heure' then
    if s !~ '^\d{1,2}[:hH]\d{2}' then raise exception 'heure attendue (ex. 18:30)'; end if;
    d := lpad(split_part(regexp_replace(s, '[hH]', ':'), ':', 1), 2, '0') || ':' || substr(split_part(regexp_replace(s, '[hH]', ':'), ':', 2), 1, 2);
    if substr(d, 1, 2)::int > 23 or substr(d, 4, 2)::int > 59 then raise exception 'heure invalide'; end if;
    return to_jsonb(d);
  elsif p_type = 'telephone' then
    d := regexp_replace(s, '[^\d+]', '', 'g');
    if d ~ '^\+33\d{9}$' then d := '0' || substr(d, 4);
    elsif d ~ '^0033\d{9}$' then d := '0' || substr(d, 5);
    elsif d ~ '^\d{9}$' and d !~ '^0' then d := '0' || d; end if;
    if d !~ '^(0\d{9}|\+\d{8,15})$' then raise exception 'numéro de téléphone invalide'; end if;
    return to_jsonb(d);
  elsif p_type = 'email' then
    s := lower(s);
    if length(s) > 200 or s !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'adresse e-mail invalide'; end if;
    return to_jsonb(s);
  elsif p_type = 'choix' then
    select o into d from unnest(p_options) o where _norm_txt(o) = _norm_txt(s) limit 1;
    if d is null then raise exception 'valeur non prévue dans la liste'; end if;
    return to_jsonb(d);
  elsif p_type = 'case' then
    return to_jsonb(_norm_txt(s) in ('oui', 'o', 'x', '1', 'vrai', 'true', 'yes', 'ok'));
  end if;
  raise exception 'type de champ inconnu';
exception
  when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then
    raise exception 'valeur invalide';
end $$;

-- Ne garde que les champs de l'événement, valeurs normalisées.
-- Strict : la première erreur bloque l'enregistrement. Sinon (formulaire Google) : erreurs listées, valeur écartée.
create or replace function _nettoyer(p_evenement uuid, p_donnees jsonb, p_strict boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c record; res jsonb := '{}'; err text[] := '{}'; v jsonb; src jsonb; invalide boolean;
begin
  for c in select * from champs where evenement_id = p_evenement order by ordre loop
    src := coalesce(p_donnees, '{}') -> c.cle; invalide := false;
    begin
      v := _champ_valeur(c.type, c.options, src);
    exception when others then
      if p_strict then raise exception '« % » : %', c.libelle, sqlerrm; end if;
      err := err || (c.libelle || ' : ' || sqlerrm || ' (' || left(coalesce(src #>> '{}', ''), 80) || ')');
      v := null; invalide := true;
    end;
    if v is null and c.obligatoire and not invalide then
      if p_strict then raise exception '« % » est obligatoire', c.libelle; end if;
      err := err || (c.libelle || ' : manquant');
    end if;
    if v is not null then res := res || jsonb_build_object(c.cle, v); end if;
  end loop;
  return jsonb_build_object('donnees', res, 'erreurs', to_jsonb(err));
end $$;

create or replace function _resa_avant() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb; souple boolean;
begin
  if tg_op = 'UPDATE' then
    new.evenement_id := old.evenement_id; new.numero := old.numero; new.cree_le := old.cree_le; new.source := old.source;
  end if;
  if tg_op = 'INSERT' or new.donnees is distinct from old.donnees then
    souple := tg_op = 'INSERT' and new.source = 'google';
    r := _nettoyer(new.evenement_id, new.donnees, not souple);
    new.donnees := r->'donnees';
    if souple and jsonb_array_length(r->'erreurs') > 0 then
      new.a_verifier := true;
      new.brut := coalesce(new.brut, '{}') || jsonb_build_object('erreurs', r->'erreurs');
    end if;
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('resa:' || new.evenement_id::text));
    if new.numero is null then
      select coalesce(max(numero), 0) + 1 into new.numero from reservations where evenement_id = new.evenement_id;
    end if;
    new.cree_le := now();
  end if;
  new.arrive_par := left(coalesce(new.arrive_par, ''), 80);
  new.modifie_le := now();
  return new;
end $$;
drop trigger if exists resa_avant on reservations;
create trigger resa_avant before insert or update on reservations for each row execute function _resa_avant();

-- ---------------------------------------------------------------- Droits
alter table evenements enable row level security;
alter table champs enable row level security;
alter table reservations enable row level security;

drop policy if exists evt_lecture on evenements;
drop policy if exists evt_ajout on evenements;
drop policy if exists evt_modif on evenements;
drop policy if exists evt_suppr on evenements;
create policy evt_lecture on evenements for select to authenticated using (est_responsable());
create policy evt_ajout on evenements for insert to authenticated with check (est_responsable());
create policy evt_modif on evenements for update to authenticated using (est_responsable()) with check (est_responsable());
create policy evt_suppr on evenements for delete to authenticated using (est_admin());

drop policy if exists champs_lecture on champs;
create policy champs_lecture on champs for select to authenticated using (est_responsable());
revoke insert, update, delete on champs from anon, authenticated;   -- uniquement par definir_champs()

drop policy if exists resa_tout on reservations;
create policy resa_tout on reservations for all to authenticated using (est_responsable()) with check (est_responsable());
revoke all on evenements, reservations from anon;

-- ---------------------------------------------------------------- Définir les champs d'un événement
-- p_champs : [{cle?, libelle, type, obligatoire, options[], visible_pointage, liaison}] dans l'ordre voulu.
-- Une clé existante est conservée (les valeurs déjà saisies restent liées au champ, même renommé).
create or replace function definir_champs(p_evenement uuid, p_champs jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare c jsonb; i int := 0; k text; base text; n int; gardees text[] := '{}'; lib text; typ text; opts text[];
begin
  if not est_responsable() then raise exception 'Connexion requise'; end if;
  if not exists (select 1 from evenements where id = p_evenement) then return 'Événement introuvable.'; end if;
  if jsonb_typeof(p_champs) <> 'array' or jsonb_array_length(p_champs) = 0 then return 'Il faut au moins un champ.'; end if;
  if jsonb_array_length(p_champs) > 40 then return '40 champs au plus.'; end if;
  for c in select * from jsonb_array_elements(p_champs) loop
    i := i + 1;
    lib := left(trim(coalesce(c->>'libelle', '')), 80);
    typ := coalesce(c->>'type', 'texte');
    if lib = '' then return 'Champ n° ' || i || ' : nom manquant.'; end if;
    if typ not in ('texte', 'texte_long', 'nombre', 'montant', 'date', 'heure', 'telephone', 'email', 'adresse', 'choix', 'case') then
      return 'Champ « ' || lib || ' » : type inconnu.';
    end if;
    opts := coalesce((select array_agg(left(trim(x), 80)) from jsonb_array_elements_text(coalesce(c->'options', '[]')) x where trim(x) <> ''), '{}');
    if typ = 'choix' and cardinality(opts) = 0 then return 'Champ « ' || lib || ' » : indiquez les choix possibles.'; end if;
    k := nullif(c->>'cle', '');
    if k is null or not exists (select 1 from champs where evenement_id = p_evenement and cle = k) then
      base := left(replace(coalesce(nullif(_norm_txt(lib), ''), 'champ'), ' ', '_'), 40); k := base; n := 1;
      while exists (select 1 from champs where evenement_id = p_evenement and cle = k) or k = any(gardees) loop
        n := n + 1; k := base || '_' || n;
      end loop;
    end if;
    if k = any(gardees) then return 'Champ « ' || lib || ' » en double.'; end if;
    gardees := gardees || k;
    insert into champs (evenement_id, cle, libelle, type, obligatoire, options, visible_pointage, liaison, ordre)
    values (p_evenement, k, lib, typ, coalesce((c->>'obligatoire')::boolean, false), opts,
      case when c->>'visible_pointage' in ('oui', 'masque') then c->>'visible_pointage' else 'non' end,
      coalesce((c->>'liaison')::boolean, false), i)
    on conflict (evenement_id, cle) do update set libelle = excluded.libelle, type = excluded.type, obligatoire = excluded.obligatoire,
      options = excluded.options, visible_pointage = excluded.visible_pointage, liaison = excluded.liaison, ordre = excluded.ordre;
  end loop;
  delete from champs where evenement_id = p_evenement and not (cle = any(gardees));
  return 'ok';
end $$;

-- Arrivée cochée / décochée par un responsable (heure du serveur)
create or replace function marquer_arrivee(p_id uuid, p_arrive boolean) returns timestamptz
language plpgsql security definer set search_path = public, auth as $$
declare r timestamptz;
begin
  if not est_responsable() then raise exception 'Connexion requise'; end if;
  update reservations set
    arrive_le = case when p_arrive then coalesce(arrive_le, now()) end,
    arrive_par = case when p_arrive then coalesce(nullif(arrive_par, ''),
      (select coalesce(nullif(raw_user_meta_data->>'nom', ''), 'Responsable') from auth.users where id = auth.uid())) else '' end
  where id = p_id returning arrive_le into r;
  if not found then raise exception 'Réservation introuvable'; end if;
  return r;
end $$;

-- Import Excel : une ligne = {numero?, donnees}. N° existant = mise à jour, sinon ajout.
-- Les lignes refusées sont listées (n° de ligne + raison), les autres sont enregistrées.
create or replace function importer_reservations(p_evenement uuid, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l jsonb; i int := 0; ajout int := 0; maj int := 0; erreurs jsonb := '[]'; num int;
begin
  if not est_responsable() then raise exception 'Connexion requise'; end if;
  if not exists (select 1 from evenements where id = p_evenement) then raise exception 'Événement introuvable'; end if;
  if jsonb_array_length(p_lignes) > 5000 then raise exception '5000 lignes au plus par import'; end if;
  for l in select * from jsonb_array_elements(p_lignes) loop
    i := i + 1;
    begin
      num := nullif(regexp_replace(coalesce(l->>'numero', ''), '\D', '', 'g'), '')::int;
      if num is not null and exists (select 1 from reservations where evenement_id = p_evenement and numero = num) then
        update reservations set donnees = donnees || coalesce(l->'donnees', '{}') where evenement_id = p_evenement and numero = num;
        maj := maj + 1;
      else
        insert into reservations (evenement_id, numero, donnees, source) values (p_evenement, num, coalesce(l->'donnees', '{}'), 'import');
        ajout := ajout + 1;
      end if;
    exception when others then
      erreurs := erreurs || jsonb_build_object('ligne', coalesce((l->>'ligne')::int, i), 'raison', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('ajoutees', ajout, 'modifiees', maj, 'erreurs', erreurs);
end $$;

revoke all on function _champ_valeur(text, text[], jsonb) from public, anon, authenticated;
revoke all on function _nettoyer(uuid, jsonb, boolean) from public, anon, authenticated;
revoke all on function _resa_avant() from public, anon, authenticated;
revoke all on function definir_champs(uuid, jsonb) from public, anon;
revoke all on function marquer_arrivee(uuid, boolean) from public, anon;
revoke all on function importer_reservations(uuid, jsonb) from public, anon;
grant execute on function definir_champs(uuid, jsonb) to authenticated;
grant execute on function marquer_arrivee(uuid, boolean) to authenticated;
grant execute on function importer_reservations(uuid, jsonb) to authenticated;

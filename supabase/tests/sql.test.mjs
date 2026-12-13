// Tests de la base (PGlite, sans Supabase) : toutes les migrations s'appliquent dans l'ordre, puis contrôles d'accès.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync, readdirSync } from 'node:fs'

const MIG = new URL('../migrations', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const db = new PGlite({ extensions: { pgcrypto } })
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema extensions; create extension pgcrypto schema extensions;
  create schema auth;
  create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}',
    created_at timestamptz, updated_at timestamptz, last_sign_in_at timestamptz, confirmation_token text, email_change text,
    email_change_token_new text, recovery_token text);
  create table auth.identities (id uuid, user_id uuid, identity_data jsonb, provider text, provider_id text,
    last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, extensions, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`)
for (const f of readdirSync(MIG).sort()) {
  try { await db.exec(readFileSync(`${MIG}/${f}`, 'utf8')); console.log('OK migration', f) }
  catch (e) { console.error('ÉCHEC migration', f, e.message); process.exit(1) }
}
await db.exec(`grant execute on function auth.uid() to anon, authenticated;`)

let echecs = 0
async function as(uid, sql, params) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.sub', '${uid ?? ''}', false);`)
  try { return await db.query(sql, params) } finally { await db.exec(`reset role; select set_config('request.jwt.sub', '', false)`) }
}
async function ok(nom, fn) {
  try { const r = await fn(); if (r === false) throw new Error('assertion fausse'); console.log('  ✓', nom) }
  catch (e) { echecs++; console.log('  ✗', nom, '→', e.message) }
}
async function refuse(nom, fn) {
  try { await fn(); echecs++; console.log('  ✗', nom, '→ aurait dû être refusé') }
  catch (e) { console.log('  ✓', nom, `(refusé : ${e.message.slice(0, 70)})`) }
}
const un = async (r) => (await r).rows[0]
const q1 = async (uid, sql, params) => (await as(uid, sql, params)).rows[0]

console.log('\nComptes')
let admin, resp
await ok('premier compte = administrateur', async () => {
  const r = await q1(null, `select premier_compte('06 11 22 33 44', 'Admin', 'motdepasse1') as m`)
  admin = await un(db.query(`select id, email from auth.users`))
  return r.m === 'ok' && admin.email === '0611223344@reservations.invalid' && (await q1(admin.id, `select est_admin() a`)).a === true
})
await ok('second premier compte refusé', async () => (await q1(null, `select premier_compte('0699999999', 'X', 'motdepasse1') m`)).m.includes('existe déjà'))
await ok("l'admin crée un responsable (non admin)", async () => {
  const r = await q1(admin.id, `select creer_responsable('0622334455', 'Resp', 'motdepasse2') m`)
  resp = await un(db.query(`select id from auth.users where email = '0622334455@reservations.invalid'`))
  return r.m === 'ok' && (await q1(resp.id, `select est_admin() a`)).a === false && (await q1(resp.id, `select est_responsable() a`)).a === true
})
await refuse('un responsable ne crée pas de compte', () => as(resp.id, `select creer_responsable('0633445566', 'Y', 'motdepasse3')`))
await refuse('un responsable ne modifie pas la structure', () => as(resp.id, `select modifier_structure('{"nom":"Pirate"}')`))
await refuse('le public ne liste pas les responsables', () => as(null, `select * from liste_responsables()`))
await ok("l'admin modifie la structure", async () =>
  (await q1(admin.id, `select modifier_structure('{"nom":"Asso test","couleur":"#123456","mod_google":true,"mod_liaison":true}') m`)).m === 'ok'
  && (await q1(null, `select nom from structure`)).nom === 'Asso test')

console.log('\nÉvénement, champs et contrôle des valeurs')
let evt
await ok('un responsable crée un événement', async () => {
  evt = (await q1(resp.id, `insert into evenements (nom, date_evt) values ('Soirée test', '2027-01-10') returning id`)).id; return !!evt
})
const CHAMPS = JSON.stringify([
  { libelle: 'Nom', type: 'texte', obligatoire: true, visible_pointage: 'oui', liaison: true },
  { libelle: 'Prénom', type: 'texte', visible_pointage: 'oui', liaison: true },
  { libelle: 'Téléphone', type: 'telephone', visible_pointage: 'masque', liaison: true },
  { libelle: 'Acompte versé', type: 'montant' },
  { libelle: 'Date du versement', type: 'date' },
  { libelle: 'Mode', type: 'choix', options: ['Espèces', 'Chèque', 'Virement'] },
  { libelle: 'E-mail', type: 'email' },
  { libelle: 'Payé', type: 'case' },
])
await ok('définir les champs', async () => (await q1(resp.id, `select definir_champs($1, $2::jsonb) m`, [evt, CHAMPS])).m === 'ok')
await ok('clés générées sans accents', async () =>
  (await as(resp.id, `select string_agg(cle, ',' order by ordre) k from champs where evenement_id = $1`, [evt])).rows[0].k === 'nom,prenom,telephone,acompte_verse,date_du_versement,mode,e_mail,paye')
await ok('choix sans options refusé', async () =>
  (await q1(resp.id, `select definir_champs($1, '[{"libelle":"X","type":"choix"}]') m`, [evt])).m.includes('choix'))
await refuse('le public ne lit pas les champs', async () => { if ((await as(null, `select * from champs`)).rows.length === 0) throw new Error('vide'); })
let r1
await ok('réservation valide normalisée', async () => {
  const r = await q1(resp.id, `insert into reservations (evenement_id, donnees) values ($1, $2::jsonb) returning numero, donnees`,
    [evt, JSON.stringify({ nom: ' Diallo ', prenom: 'Awa', telephone: '+33 6 12 34 56 78', acompte_verse: '25,5 €', date_du_versement: '3/1/2027', mode: 'especes', e_mail: 'AWA@Exemple.fr', paye: 'oui', intrus: 'x' })])
  r1 = r; const d = r.donnees
  return r.numero === 1 && d.nom === 'Diallo' && d.telephone === '0612345678' && d.acompte_verse === 25.5 && d.date_du_versement === '2027-01-03'
    && d.mode === 'Espèces' && d.e_mail === 'awa@exemple.fr' && d.paye === true && !('intrus' in d)
})
await refuse('nom obligatoire manquant', () => as(resp.id, `insert into reservations (evenement_id, donnees) values ($1, '{"prenom":"A"}')`, [evt]))
await refuse('montant invalide', () => as(resp.id, `insert into reservations (evenement_id, donnees) values ($1, '{"nom":"A","acompte_verse":"abc"}')`, [evt]))
await refuse('date impossible', () => as(resp.id, `insert into reservations (evenement_id, donnees) values ($1, '{"nom":"A","date_du_versement":"31/02/2027"}')`, [evt]))
await refuse('téléphone invalide', () => as(resp.id, `insert into reservations (evenement_id, donnees) values ($1, '{"nom":"A","telephone":"12"}')`, [evt]))
await refuse('choix hors liste', () => as(resp.id, `insert into reservations (evenement_id, donnees) values ($1, '{"nom":"A","mode":"Bitcoin"}')`, [evt]))
await ok('import Excel : ajout, mise à jour par n°, ligne refusée', async () => {
  const r = (await q1(resp.id, `select importer_reservations($1, $2::jsonb) r`, [evt, JSON.stringify([
    { ligne: 2, donnees: { nom: 'Martin', telephone: '0698765432' } },
    { ligne: 3, numero: 1, donnees: { acompte_verse: 30 } },
    { ligne: 4, donnees: { nom: '', prenom: 'Sans nom' } }])])).r
  const d = (await q1(resp.id, `select donnees from reservations where evenement_id = $1 and numero = 1`, [evt])).donnees
  return r.ajoutees === 1 && r.modifiees === 1 && r.erreurs.length === 1 && r.erreurs[0].ligne === 4 && d.acompte_verse === 30 && d.prenom === 'Awa' && d.telephone === '0612345678'
})
await refuse("le public ne lit pas les réservations", async () => { if ((await as(null, `select * from reservations`)).rows.length === 0) throw new Error('vide'); })
await refuse("un responsable ne supprime pas un événement", async () => {
  await as(resp.id, `delete from evenements where id = $1`, [evt]); if ((await un(db.query(`select count(*)::int n from evenements`))).n === 1) throw new Error('non supprimé')
})

console.log('\nPointage par code (bénévoles)')
let code
await ok('créer un code de pointage (8 chiffres)', async () => { code = (await q1(resp.id, `select creer_code_pointage($1, 'Entrée') c`, [evt])).c; return /^\d{8}$/.test(code) })
await refuse('le public ne lit pas les codes', async () => { if ((await as(null, `select * from codes_pointage`)).rows.length === 0) throw new Error('vide'); })
let liste
await ok('ouvrir : champs visibles seulement, téléphone masqué', async () => {
  const r = (await q1(null, `select pointage_ouvrir($1) r`, [code])).r; liste = r.liste
  const d = liste[0].donnees
  return r.poste === 'Entrée' && r.champs.length === 3 && d.nom === 'Diallo' && d.telephone === '•• •• •• 56 78' && !('acompte_verse' in d) && !('e_mail' in d)
})
await ok('marquer arrivé puis relire', async () => {
  const m = (await q1(null, `select pointage_marquer($1, $2, true) r`, [code, liste[0].id])).r
  const e = (await q1(null, `select pointage_etat($1) r`, [code])).r.etat
  return !!m.arrive_le && e.some(([id, le, par]) => id === liste[0].id && le && par === 'Entrée')
})
await ok('décocher', async () => (await q1(null, `select pointage_marquer($1, $2, false) r`, [code, liste[0].id])).r.arrive_le === null)
await ok('code faux : refusé et noté', async () =>
  (await q1(null, `select pointage_ouvrir('00000000') r`)).r.erreur && (await un(db.query(`select count(*)::int n from acces_echecs`))).n === 1)
await ok('blocage après 20 codes faux', async () => {
  for (let i = 0; i < 19; i++) await as(null, `select pointage_ouvrir('12345678')`)
  try { await as(null, `select pointage_ouvrir($1)`, [code]); return false } catch (e) { return e.message.includes('Trop') }
})
await db.exec(`delete from acces_echecs`)
await ok('code désactivé refusé', async () => {
  await as(resp.id, `update codes_pointage set actif = false`)
  const r = (await q1(null, `select pointage_ouvrir($1) r`, [code])).r; await as(resp.id, `update codes_pointage set actif = true`); return !!r.erreur
})
await ok("arrivée par un responsable", async () => !!(await q1(resp.id, `select marquer_arrivee($1, true) t`, [liste[0].id])).t)

console.log('\nLiaisons : formulaire Google et lecture par un autre outil')
let jg, jl
await refuse('un responsable ne crée pas de jeton', () => as(resp.id, `select creer_jeton('google', $1, 'x')`, [evt]))
await ok("l'admin crée les jetons", async () => {
  jg = (await q1(admin.id, `select creer_jeton('google', $1, 'Form') j`, [evt])).j; jl = (await q1(admin.id, `select creer_jeton('lecture', $1, 'Aïd') j`, [evt])).j
  return jg.startsWith('rsv_') && jl.startsWith('rsv_') && (await un(db.query(`select count(*)::int n from jetons where empreinte like 'rsv_%'`))).n === 0
})
await ok('réponse Google rangée par titre de question', async () => {
  const r = (await q1(null, `select recevoir_google_form($1, $2::jsonb) r`, [jg, JSON.stringify({ 'NOM': 'Benali', 'prenom': 'Sami', 'Téléphone ': '06 11 11 11 11', 'Question libre': 'bonjour' })])).r
  const x = await un(db.query(`select donnees, source, a_verifier, brut from reservations where numero = $1 and evenement_id = $2`, [r.numero, evt]))
  return x.source === 'google' && x.donnees.nom === 'Benali' && x.donnees.telephone === '0611111111' && !x.a_verifier && x.brut.non_ranges['Question libre'] === 'bonjour'
})
await ok('réponse Google invalide gardée et marquée à vérifier', async () => {
  const r = (await q1(null, `select recevoir_google_form($1, '{"Prénom":"Sans nom","Acompte versé":"beaucoup"}') r`, [jg])).r
  const x = await un(db.query(`select a_verifier, brut from reservations where numero = $1 and evenement_id = $2`, [r.numero, evt]))
  return x.a_verifier && x.brut.erreurs.length === 2
})
await ok('jeton Google faux refusé', async () => !!(await q1(null, `select recevoir_google_form('rsv_faux', '{}') r`)).r.erreur)
await ok('jeton Google ne sert pas à lire', async () => !!(await q1(null, `select lecture_pointage($1) r`, [jg])).r.erreur)
await ok('lecture : n°, arrivée et champs transmis seulement', async () => {
  const r = (await q1(null, `select lecture_pointage($1) r`, [jl])).r; const a = r.liste.find((x) => x.numero === 1)
  return r.champs.length === 3 && !!a.arrive_le && a.donnees.telephone === '0612345678' && !('acompte_verse' in a.donnees)
})
await ok('liaison désactivée = lecture refusée', async () => {
  await as(admin.id, `select modifier_structure('{"mod_liaison":false}')`)
  return !!(await q1(null, `select lecture_pointage($1) r`, [jl])).r.erreur
})
await refuse('le public ne lit pas les jetons', async () => { if ((await as(null, `select * from jetons`)).rows.length === 0) throw new Error('vide'); })
await ok("l'admin supprime un événement (tout part avec)", async () => {
  await as(admin.id, `delete from evenements where id = $1`, [evt])
  return (await un(db.query(`select (select count(*) from reservations) + (select count(*) from champs) + (select count(*) from jetons) + (select count(*) from codes_pointage) n`))).n == 0
})

console.log(echecs ? `\n${echecs} ÉCHEC(S)` : '\nTous les tests passent.')
process.exit(echecs ? 1 : 0)

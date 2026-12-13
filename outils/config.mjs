// Commande de construction Cloudflare Pages : « node outils/config.mjs » (dossier de sortie : « / »).
// Écrit config.js à partir des variables d'environnement du projet Cloudflare (Settings → Variables) :
//   SUPABASE_URL = https://xxxx.supabase.co    SUPABASE_KEY = clé publiable (sb_publishable_…)
// Sans elles, config.js reste vide = mode démonstration.
import { writeFileSync } from 'node:fs'
const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '')
const key = (process.env.SUPABASE_KEY || '').trim()
if (url && !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) { console.error('SUPABASE_URL invalide :', url); process.exit(1) }
if (key && /secret|service_role/i.test(key)) { console.error('SUPABASE_KEY doit être la clé PUBLIABLE, jamais la clé secrète.'); process.exit(1) }
writeFileSync('config.js', `// Généré à la publication (outils/config.mjs) à partir des variables Cloudflare.
window.RESERVATIONS_CONFIG = ${JSON.stringify({ supabaseUrl: url, supabaseAnonKey: key }, null, 2)};
`)
console.log(url ? 'config.js : projet ' + url : 'config.js : mode démonstration (variables absentes)')

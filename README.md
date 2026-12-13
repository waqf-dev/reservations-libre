# Réservations libre

Outil web libre et gratuit pour les associations, mosquées et structures : **liste des personnes ayant réservé** (repas, sortie,
Aïd, conférence…) avec **des champs personnalisables**, et **pointage des arrivées le jour J** sur plusieurs téléphones synchronisés.

- **Événements** et **champs au choix** : texte court ou long, nombre, montant en €, date, heure, téléphone, e-mail, adresse,
  liste de choix, case à cocher. Valeurs contrôlées par la base (téléphone, montant, date…).
- **Réservations** : saisie, **import / export Excel**, liste papier, tableau de bord (arrivés, totaux, répartitions).
- **Pointage** par des bénévoles **sans compte** (code à 8 chiffres + QR code) ; ils ne voient que les champs choisis, téléphone masqué possible ;
  fonctionne même avec un réseau instable (envoi différé).
- **Options** : réservations reçues d'un **formulaire Google** ; **lecture du pointage par un autre outil** (ex. Aïd), en lecture seule.
- **Marque blanche** : nom, couleur et options de votre structure (écran *Structure*) ; bouton **💡 Idée / bug** vers les auteurs.
- **Vos données restent chez vous** : votre propre base Supabase (région Europe), votre propre site Cloudflare Pages.

## Installer

Suivez **[docs/INSTALLER.md](docs/INSTALLER.md)** (PDF : `Guide_installation_Reservations.pdf`) : environ 1 heure, sans connaissances techniques,
avec les offres gratuites de GitHub, Supabase et Cloudflare. Mises à jour automatiques chaque nuit.

Fiches par utilisateur : `docs/VADEMECUM_RESPONSABLES.md`, `docs/VADEMECUM_BENEVOLES_POINTAGE.md` (PDF dans `docs/pdf/`).

## Essayer sans rien installer

Ouvrez `index.html` dans un navigateur : sans configuration, l'outil démarre en **mode démonstration** (données fictives gardées
dans ce navigateur, connexion libre). Page de pointage : `pointage.html`, code `12345678`.

## Développement

- `supabase/migrations/` : la base (tables, règles d'accès, contrôles), appliquée dans l'ordre ;
- `npm install && npm run test:sql` : tests de la base et des droits (PGlite, sans Supabase) ;
- `outils/config.mjs` : commande de construction Cloudflare (écrit `config.js` à partir des variables).

## Mis à disposition gratuitement

Si l'outil vous rend service, vous pouvez, si vous le souhaitez, faire un don : il est versé directement à une mosquée, sans intermédiaire :
https://www.helloasso.com/associations/association-cultuelle-musulmane-vendomoise/formulaires/8

Licence **GNU AGPL v3**.

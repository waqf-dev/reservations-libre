# Installer l'outil Réservations pour votre structure

> **Mis à disposition gratuitement et sans contrepartie.** Si l'outil vous rend service, vous pouvez, si vous le souhaitez,
> faire un don : il est versé directement à une mosquée, sans intermédiaire : https://www.helloasso.com/associations/association-cultuelle-musulmane-vendomoise/formulaires/8

> **Ce qui est mis à disposition, c'est l'outil (l'interface), vide.** Vos données (personnes ayant réservé, téléphones, acomptes)
> restent **chez vous**, dans **votre propre** base Supabase, que vous créez à l'étape 2. Seuls **vos responsables** y ont accès ;
> les bénévoles du jour J ne voient que ce que vous choisissez. Ni les auteurs de l'outil, ni les autres structures ne peuvent les voir.

L'outil sert à tenir la **liste des personnes qui ont réservé** (repas, sortie, Aïd, conférence…), avec **les champs que vous choisissez**,
puis à **pointer les arrivées le jour J** sur plusieurs téléphones à la fois, synchronisés entre eux.

Durée : **environ 1 heure**, sans connaissances techniques. Tout est gratuit (offres gratuites de GitHub, Supabase et Cloudflare).
Vous pouvez aussi confier l'installation à Claude : voir l'[annexe](#13-annexe--faire-toute-linstallation-avec-claude).

## En bref : ce que vous allez faire

1. **Créer un compte GitHub** et copier le dépôt : GitHub garde **votre copie du programme** et la met à jour chaque nuit.
2. **Créer un compte Supabase** : c'est **votre base de données** (réservations, arrivées) et la gestion des connexions.
3. **Relier GitHub à Supabase** (quelques codes à copier-coller) pour que les mises à jour arrivent toutes seules.
4. **Créer un compte Cloudflare** : il **met votre site en ligne** à une adresse propre à votre structure.
5. **Créer le compte administrateur** puis, dans l'écran **Structure** : nom, couleur et **options** (pointage, formulaire Google, liaison avec un autre outil).
6. **Créer les comptes** des autres responsables.
7. **Créer un événement** et **choisir ses champs** : date, montant en €, téléphone, texte court ou long, adresse, liste de choix…
8. **Le jour J** : créer un **code de pointage** par poste et le donner aux bénévoles.
9. **Options** : recevoir les réservations d'un **formulaire Google**, ou laisser un **autre outil** (ex. Aïd) lire le pointage.

## Sommaire

0. [Ce qu'il vous faut](#0-ce-quil-vous-faut)
1. [Copier le dépôt sur GitHub](#1-copier-le-dépôt-sur-github)
2. [Créer la base de données (Supabase)](#2-créer-la-base-de-données-supabase)
3. [Régler GitHub (mise à jour automatique)](#3-régler-github-mise-à-jour-automatique)
4. [Créer le site (Cloudflare Pages)](#4-créer-le-site-cloudflare-pages)
5. [Compte administrateur et réglages de la structure](#5-compte-administrateur-et-réglages-de-la-structure)
6. [Les comptes et leurs droits](#6-les-comptes-et-leurs-droits)
7. [Créer un événement et ses champs](#7-créer-un-événement-et-ses-champs)
8. [Le jour J : pointage des arrivées](#8-le-jour-j--pointage-des-arrivées)
9. [Options : formulaire Google et liaison avec un autre outil](#9-options--formulaire-google-et-liaison-avec-un-autre-outil)
10. [Protection des données](#10-protection-des-données)
11. [Mises à jour, suggestions et dépannage](#11-mises-à-jour-suggestions-et-dépannage)
12. [Licence](#12-licence)
13. [Annexe : faire toute l'installation avec Claude](#13-annexe--faire-toute-linstallation-avec-claude)

## 0. Ce qu'il vous faut

- Une **adresse e-mail de la structure** (pas une adresse personnelle), qui servira pour les trois comptes ci-dessous.
- Un ordinateur avec Chrome, Edge ou Firefox.
- Pour l'administrateur : un **téléphone portable** (son numéro sert d'identifiant de connexion).

## 1. Copier le dépôt sur GitHub

1. Créez un compte sur [github.com](https://github.com) avec l'e-mail de la structure, et activez la double authentification.
2. Connecté, ouvrez **https://github.com/waqf-dev/reservations-libre**.
3. Cliquez **Fork** → gardez le nom `reservations-libre` → **Create fork**. Vous avez maintenant votre copie.

Ne modifiez **aucun fichier** de votre copie : tous vos réglages se font dans l'outil, Supabase et Cloudflare.
C'est ce qui permet les mises à jour automatiques.

## 2. Créer la base de données (Supabase)

1. Créez un compte sur [supabase.com](https://supabase.com) (bouton *Start your project*, « Continue with GitHub » est le plus simple).
2. **New project** :
   - Name : `reservations` ; **Database Password** : cliquez *Generate a password* et **copiez-le** dans un endroit sûr ;
   - Region : **Europe (Paris ou Frankfurt)** — obligatoire pour des données personnelles ;
   - *Create new project*, puis patientez 2 minutes.
3. Notez trois informations (**Project Settings**) :
   - **General → Project ID** : une suite de lettres, par ex. `abcdefghijklmnop` ;
   - **API Keys → Publishable key** : commence par `sb_publishable_` (c'est la clé faite pour le navigateur ; **jamais** la clé *secret*) ;
   - l'adresse du projet : `https://<Project ID>.supabase.co`.
4. **Authentication → Sign In / Providers → Email** : décochez **Allow new users to sign up** → *Save*.
   (Les comptes sont créés depuis l'outil ; personne ne peut s'inscrire seul.)
5. Créez un **jeton d'accès** : en haut à droite, votre avatar → **Account preferences → Access Tokens → Generate new token**,
   nom `mise-a-jour`, puis **copiez-le** (il ne s'affiche qu'une fois).

> Vous utilisez déjà un autre outil libre (Ramadhan, Madrassa…) ? Créez quand même un **projet Supabase séparé** pour Réservations :
> chaque outil garde ainsi ses données et ses comptes à part. L'offre gratuite permet deux projets actifs par compte ; au-delà,
> créez un second compte Supabase avec une autre adresse de la structure.

## 3. Régler GitHub (mise à jour automatique)

Dans **votre copie** du dépôt sur GitHub :

1. Onglet **Actions** → cliquez **I understand my workflows, go ahead and enable them**.
2. **Settings → Secrets and variables → Actions** :
   - onglet **Secrets** → *New repository secret*, deux fois :
     - `SUPABASE_ACCESS_TOKEN` = le jeton d'accès (étape 2.5) ;
     - `SUPABASE_DB_PASSWORD` = le mot de passe de la base (étape 2.2) ;
   - onglet **Variables** → *New repository variable* :
     - `SUPABASE_PROJECT_REF` = le Project ID (étape 2.3).
3. Onglet **Actions** → **Mise à jour automatique** → **Run workflow** → cochez **Tout redéployer** → *Run workflow*.
   Après 2 à 3 minutes, une coche verte ✓ : votre base est créée.
4. *Recommandé* : un **jeton GitHub** pour que les mises à jour qui touchent au fichier de mise à jour lui-même passent aussi.
   Avatar → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** :
   nom `mise-a-jour`, expiration la plus longue, *Only select repositories* → votre `reservations-libre`,
   permissions **Contents : Read and write** et **Workflows : Read and write** → *Generate*.
   Enregistrez-le comme secret `JETON_GITHUB` (même écran qu'au point 2).

## 4. Créer le site (Cloudflare Pages)

1. Créez un compte sur [dash.cloudflare.com](https://dash.cloudflare.com) avec l'e-mail de la structure.
2. **Workers & Pages → Create → Pages → Connect to Git** → autorisez GitHub → choisissez votre `reservations-libre` → *Begin setup*.
3. Réglages de construction :
   - Project name : le nom de votre site, par ex. `reservations-masstructure` (adresse : `reservations-masstructure.pages.dev`) ;
   - Production branch : `main` ; Framework preset : **None** ;
   - **Build command** : `node outils/config.mjs` ; **Build output directory** : `/` ;
   - **Environment variables** (*Add variable*) :
     - `SUPABASE_URL` = `https://<Project ID>.supabase.co` ;
     - `SUPABASE_KEY` = la clé publiable `sb_publishable_…`.
4. **Save and Deploy**. Après une minute, votre site est en ligne.

À chaque mise à jour automatique, Cloudflare republie le site tout seul.

## 5. Compte administrateur et réglages de la structure

1. Ouvrez **`https://<votre-site>.pages.dev`**. Tant qu'aucun compte n'existe, l'écran propose
   **Créer le compte administrateur** : nom, numéro de portable, mot de passe (8 caractères minimum). Cet écran disparaît ensuite.
2. Onglet **Structure** (visible seulement par l'administrateur) : **nom affiché**, ville, contact (affiché sur la page de pointage)
   et **couleur** de votre structure, puis les **options** :

| Option | À quoi elle sert |
|---|---|
| Pointage des arrivées le jour J | page des bénévoles avec un code à 8 chiffres, synchronisée entre téléphones (§ 8) |
| Réservations depuis un formulaire Google | chaque réponse à votre formulaire devient une réservation (§ 9) |
| Liaison avec un autre outil | un autre outil (ex. Aïd) **lit** le pointage, sans rien pouvoir modifier (§ 9) |

Une option décochée disparaît des menus et coupe l'accès correspondant. Rien n'est supprimé : vous pouvez la réactiver à tout moment.

## 6. Les comptes et leurs droits

| Compte | Ce qu'il fait | Créé par |
|---|---|---|
| **Administrateur** | tout, plus les onglets **Structure** et **Liaisons**, la création des comptes et la suppression d'un événement | lui-même, à l'installation (ou un autre administrateur) |
| **Responsable** | événements, champs, réservations (saisie, import et export Excel), pointage, codes des bénévoles ; change son propre mot de passe | l'administrateur, onglet **Responsables** |
| **Bénévole du jour J** | `pointage.html` : la liste de l'événement, **seulement les champs « visibles au pointage »**, et le bouton **Pointer** | code à 8 chiffres créé dans l'onglet **Pointage** |
| **Formulaire Google / outil relié** | ajouter des réservations (formulaire) ou lire le pointage (outil relié) d'**un** événement | clé secrète créée dans l'onglet **Liaisons** |

Une fiche par utilisateur (vademecum) est dans le dossier `docs/` et en PDF dans `docs/pdf/`.

## 7. Créer un événement et ses champs

1. En haut, **＋ Événement** : nom, date, lieu, et les **champs de départ** : un modèle (*Réservation simple*, *Repas / soirée*, *Aïd*)
   ou les champs d'un événement précédent.
2. Onglet **Événement & champs** : ajoutez, renommez, réordonnez ou retirez les champs, puis **Enregistrer les champs**.

| Type de champ | Exemple | Contrôle automatique |
|---|---|---|
| Texte court | Nom, Prénom, Ville | 200 caractères au plus |
| Texte long | Commentaire | 4000 caractères au plus |
| Nombre | Nombre de personnes | chiffres seulement (virgule acceptée) |
| Montant (€) | Acompte versé | positif, arrondi au centime ; total affiché à l'accueil |
| Date | Date du versement | date réelle (JJ/MM/AAAA) |
| Heure | Heure d'arrivée prévue | 00:00 à 23:59 |
| Téléphone | Téléphone | 10 chiffres (ou format international) ; +33 converti en 0 |
| E-mail | E-mail | adresse valide |
| Adresse | Adresse postale | 300 caractères au plus |
| Liste de choix | Mode de règlement | une des valeurs que vous indiquez |
| Case à cocher | Payé | oui / non |

Pour chaque champ : **Obligatoire** (la réservation est refusée s'il manque), **Visible au pointage** (*Non*, *Oui*, ou *Masqué* :
seulement les derniers chiffres, ex. `•• •• •• 34 56`), et, si l'option est active, **Transmis à l'outil relié**.

3. Onglet **Réservations** : **＋ Ajouter**, ou **Importer Excel** (bouton *Télécharger le modèle* : les colonnes portent les noms des champs ;
   une colonne **N°** existante met à jour la réservation au lieu d'en créer une). **Exporter Excel** à tout moment, **Liste papier** pour imprimer.
4. L'onglet **Accueil** résume l'événement : réservations, arrivés, pas encore arrivés, totaux des montants et des nombres,
   répartition des listes de choix. Il se met à jour tout seul toutes les 5 secondes.

## 8. Le jour J : pointage des arrivées

1. Onglet **Pointage** : tapez le nom du poste (ex. *Entrée*, *Accueil 2*) → **Créer un code**. Un code à 8 chiffres et un **QR code** s'affichent.
2. Chaque bénévole scanne le QR code (ou ouvre `https://<votre-site>.pages.dev/pointage.html` et tape le code).
   Il cherche la personne (nom, n° ou 4 derniers chiffres du téléphone) et touche **Pointer**.
3. Tous les téléphones se synchronisent en quelques secondes. Sans réseau, les pointages sont gardés sur le téléphone
   et envoyés dès que la connexion revient (« envoi en cours » en haut de l'écran).
4. Après l'événement : **Désactiver** les codes, puis **Exporter Excel** (colonnes *Arrivé*, *Heure d'arrivée*, *Pointé par*).
   Cochez **Archivé** dans *Modifier l'événement* : le pointage et les liaisons de cet événement sont coupés.

## 9. Options : formulaire Google et liaison avec un autre outil

Ces deux options s'activent dans **Structure**, puis se règlent dans l'onglet **Liaisons** (administrateur), **événement par événement**.

### Réservations depuis un formulaire Google

1. Dans votre formulaire Google, **nommez les questions comme les champs** de l'événement (accents et majuscules sans importance).
   Une question sans champ correspondant est gardée à part, visible dans la fiche de la réservation.
2. Onglet **Liaisons** → **Créer la liaison pour cet événement** : un script s'affiche, déjà rempli (adresse, clé publiable, clé secrète).
3. Dans le formulaire : **⋮ → Éditeur de scripts**, collez le script, **Enregistrer** ; puis **Déclencheurs → Ajouter un déclencheur** :
   fonction `envoyer`, *Depuis le formulaire*, *Lors de l'envoi du formulaire*. Autorisez avec le compte Google de la structure.
4. Faites une réponse de test : elle apparaît dans **Réservations**. Une valeur refusée (ex. montant illisible) ne bloque pas
   l'enregistrement : la réservation est marquée **à vérifier** (filtre *À vérifier* et tuile sur l'accueil).

### Liaison avec un autre outil (ex. Aïd)

L'outil relié **lit** le pointage d'un événement : n°, heure d'arrivée et les seuls champs cochés **Transmis à l'outil relié**.
Il ne peut **rien modifier** ; Réservations, de son côté, ne voit rien de l'autre outil.

1. Onglet **Événement & champs** : cochez **Transmis à l'outil relié** sur les champs utiles (ex. Nom, Prénom, Téléphone).
2. Onglet **Liaisons** → **Créer une clé de lecture pour cet événement** : copiez l'adresse, la clé publiable et la clé de lecture.
3. Collez-les dans les réglages de l'outil relié.

Les clés secrètes ne s'affichent **qu'une fois**. Perdue ? Supprimez la liaison et créez-en une nouvelle. Supprimer une liaison coupe l'accès aussitôt.

## 10. Protection des données

- Les listes contiennent des noms et des téléphones : un compte et un mot de passe **personnels** par responsable,
  et retirez les comptes des personnes qui ne participent plus (onglet Responsables).
- Ne rendez **visibles au pointage** que les champs nécessaires, et masquez le téléphone.
- Désactivez les codes de pointage après l'événement ; archivez puis supprimez les événements dont vous n'avez plus besoin.
- Inscrivez ce traitement à votre registre (finalité : gestion des réservations et de l'accueil ; durée : l'événement + 1 an).
- Après 20 codes ou clés faux en 10 minutes depuis la même connexion, l'accès est bloqué 10 minutes.

## 11. Mises à jour, suggestions et dépannage

- **Mises à jour automatiques** : chaque nuit, votre copie récupère la dernière version, vérifie la base (tests), la met à jour,
  et Cloudflare republie le site. Vous n'avez rien à faire. Suivi : onglet **Actions** de votre dépôt.
- **Une idée, un bug ?** Bouton **💡 Idée / bug** en haut de l'appli des responsables : le message part aux auteurs de l'outil,
  avec le nom de votre structure mais **sans le nom de la personne**.
- **Dépannage**
  - *La mise à jour échoue avec « modifications qui ne viennent pas du dépôt d'origine »* : un fichier de votre copie a été modifié.
    Sur GitHub, page de votre copie → **Sync fork → Discard commits**, puis relancez la mise à jour.
  - *Le site reste en mode démonstration* : vérifiez les variables `SUPABASE_URL` et `SUPABASE_KEY` dans Cloudflare
    (Settings → Variables and Secrets), puis **Deployments → Retry deployment**.
  - *« Code inconnu ou désactivé »* sur la page de pointage : code faux, code désactivé, événement archivé, ou option *Pointage* décochée.
  - *Le formulaire Google n'envoie rien* : vérifiez le déclencheur, l'option *formulaire Google* dans Structure, et que l'événement n'est pas archivé ;
    dans l'éditeur de scripts, **Exécutions** affiche le message d'erreur.
  - *Mot de passe oublié* : l'administrateur le change dans l'onglet **Responsables**.

## 12. Licence

GNU **AGPL v3** : vous pouvez utiliser, copier et modifier l'outil librement. Si vous le modifiez et le mettez en ligne,
vous devez publier vos modifications sous la même licence.

## 13. Annexe : faire toute l'installation avec Claude

Plutôt que de suivre ce guide à la main, vous pouvez le confier à **Claude**, l'assistant d'Anthropic. Avec **Claude Code** sur l'ordinateur
et l'extension **Claude in Chrome**, il ouvre lui-même les sites (GitHub, Supabase, Cloudflare), fait les réglages,
et **prépare le fichier Excel des réservations à partir de vos fichiers existants**. Vous restez à côté pour les mots de passe,
les codes et les validations.

### Ce que ça coûte

- **Abonnement Claude Pro :** 20 $ par mois en paiement mensuel (17 $ par mois en paiement annuel), prix affiché en euros, taxes comprises, au moment de payer. Claude Code est inclus.
- **Résiliable à tout moment :** sur claude.ai, **Paramètres → Facturation → Annuler**. L'abonnement reste actif jusqu'à la fin du mois payé, puis s'arrête. Annulez au moins 24 h avant la date de renouvellement.
- **Un mois suffit** : vous pouvez souscrire, installer, puis résilier aussitôt.

### Préparer l'ordinateur (une seule fois, 15 minutes)

1. **Créez le compte Claude** sur [claude.ai](https://claude.ai) avec l'adresse e-mail de la structure, puis souscrivez **Pro**.
2. **Installez Claude Code.**
   - **Windows :** ouvrez **PowerShell** et collez : `irm https://claude.ai/install.ps1 | iex`
   - **Mac :** ouvrez le **Terminal** et collez : `curl -fsSL https://claude.ai/install.sh | bash`
   - *Plus simple :* l'application **Claude pour ordinateur** ([claude.com/download](https://claude.com/download)) contient Claude Code (onglet **Code**).
3. **Installez l'extension Claude in Chrome** (Chrome Web Store, cherchez « Claude ») et connectez-la avec **le même compte**.
4. **Préparez un dossier** `Installation_Reservations` sur le bureau avec vos fichiers actuels (listes de réservations en Excel, Word, PDF
   ou photos) et un fichier texte : nom de la structure, ville, contact, champs souhaités, options.
5. **Dans Chrome, connectez-vous** à la boîte e-mail de la structure (Claude ne saisit jamais de mot de passe).
6. **Lancez Claude dans ce dossier :** `cd "$HOME\Desktop\Installation_Reservations"` (Mac : `cd ~/Desktop/Installation_Reservations`),
   puis `claude --chrome`. La première fois, tapez `/login`.

### Le prompt à coller

```text
Tu vas installer pour notre structure l'outil libre Réservations, en suivant le guide officiel :
https://github.com/waqf-dev/reservations-libre/blob/main/docs/INSTALLER.md
Lis-le en entier avant de commencer, et suis-le étape par étape, dans l'ordre.

Notre structure : [nom], à [ville]. E-mail de la structure (déjà ouvert dans Chrome) : [adresse e-mail].
Nom court du site souhaité : [reservations-mastructure]. Options : [pointage, formulaire Google, liaison avec un autre outil].
Administrateur : [prénom, nom, numéro de portable]. Premier événement : [nom, date, lieu, champs souhaités].

Ce que j'attends :
1. Dans Chrome, crée et règle GitHub (copie du dépôt), Supabase (base, région Europe), la mise à jour automatique,
   puis Cloudflare Pages (site).
2. À chaque fois qu'il faut un mot de passe, un code reçu par e-mail ou SMS, une double authentification,
   l'acceptation de conditions ou un paiement, arrête-toi et demande-moi de le faire moi-même.
   Range chaque clé et chaque secret directement dans le service concerné (Supabase, GitHub, Cloudflare) ;
   ne les écris jamais dans un fichier ni dans la conversation.
3. Quand le site est en ligne, laisse-moi créer le compte administrateur, puis règle l'onglet Structure et crée le premier événement avec ses champs.
4. Lis les fichiers du dossier courant et reporte les réservations dans le modèle Excel téléchargé depuis l'onglet Réservations
   (respecte exactement ses colonnes). Signale-moi doublons et informations manquantes, et attends mon accord avant d'importer.
5. Vérifie que tout fonctionne (réservation de test, code de pointage de test), puis supprime les données de test.
6. Termine par un récapitulatif : adresses des pages, comptes créés, et ce que je dois encore faire moi-même.
Réponds-moi en français, avec des phrases simples.
```

### Ce que vous faites vous-même

- créer les **mots de passe** et saisir les **codes** (e-mail, SMS, double authentification) ;
- **accepter les conditions** des services ;
- **vérifier le fichier Excel** avant l'import : Claude peut se tromper sur une écriture manuscrite ou une photo floue.

### Protection des données

- Pendant l'installation, Claude lit vos listes : ces données passent par les serveurs d'Anthropic, le temps du traitement.
  Dans **claude.ai → Paramètres → Confidentialité**, désactivez l'utilisation de vos conversations pour améliorer les modèles.
- Une fois l'import fait, supprimez la conversation et le dossier `Installation_Reservations`.

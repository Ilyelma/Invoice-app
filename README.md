# Facturation multi-entreprises

Application web de facturation pour plusieurs entreprises, en français. Elle gère **uniquement les factures** : pas de devis, de bons de livraison ni d'avoirs.

- **Multi-entreprises** : une seule installation et un sélecteur d'entreprise active, toujours visible. Les factures, la numérotation, la déclaration et le pointage sont séparés par entreprise. Les clients et les produits sont communs à toutes les entreprises.
- **Factures** : saisie au clavier, totaux calculés en direct en centimes entiers, un seul taux de TVA par facture, PDF au modèle de l'entreprise, statut payée / non payée.
- **Prix figés** : chaque facture garde une copie du produit, du client et de l'entreprise au moment de l'enregistrement. Modifier ou supprimer un produit ne change jamais une facture.
- **Modifications tracées** : qui, quand, et la valeur avant → après, consultables depuis la facture.
- **Numérotation** : `{préfixe}{année}{séparateur}{compteur}` (ZK MAROC : `2026_00001`), compteur remis à 1 chaque année. L'application liste les numéros libres et propose le plus petit. Un numéro saisi à la main est vérifié en direct, et la base de données elle-même interdit les doublons.
- **Archive** en lecture seule, avec export CSV et ZIP des PDF par période.
- **Déclaration** pour le comptable : totaux et TVA par taux, pointage bancaire avec date et note, alerte « modifiée après pointage », export Excel et PDF.
- **Comptes** : identifiant et mot de passe haché (bcrypt), trois rôles (administrateur, écriture & lecture, lecture seule), sauvegarde et restauration complètes en JSON.

## Stack

Next.js 15 (React 19, TypeScript), PostgreSQL et Prisma (migrations versionnées), `@react-pdf/renderer` pour les PDF, `exceljs` pour Excel, Vitest pour les tests.

L'ancienne application (React + Firebase) est conservée dans `legacy/` pour référence. Elle n'est plus utilisée.

## Installation locale

Prérequis : Node.js 20 ou plus, et PostgreSQL 14 ou plus.

1. Démarrer PostgreSQL, par exemple avec Docker :

   ```bash
   docker run -d --name facturation-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
   ```

2. Créer les deux bases (l'application et les tests) :

   ```bash
   docker exec facturation-db psql -U postgres -c "create database facturation" -c "create database facturation_test"
   ```

3. Installer les dépendances et créer le fichier de configuration :

   ```bash
   npm install
   ```

   ```bash
   cp .env.example .env
   ```

4. Appliquer les migrations, puis charger les données de départ : l'entreprise ZK MAROC, la TVA 20 % et 10 %, des clients et produits de démonstration, et le compte `admin`.

   ```bash
   npm run db:deploy
   ```

   ```bash
   npm run db:seed
   ```

5. Lancer l'application :

   ```bash
   npm run dev
   ```

   Ouvrir http://localhost:3000 et se connecter avec `admin` et le mot de passe `SEED_ADMIN_PASSWORD` (par défaut `admin1234`). **Changez ce mot de passe** dans Paramètres → Mon mot de passe.

## Tests

```bash
npm test
```

Les tests utilisent la base `facturation_test`, ou celle donnée par `TEST_DATABASE_URL`. Ils la vident à chaque test et couvrent :
- les calculs : arrondis, quantités décimales, absence d'erreur de virgule flottante, gros montants ;
- le montant en lettres ;
- les prix figés : produit, client ou entreprise modifiés ou supprimés ;
- la modification tracée ;
- l'unicité des numéros, y compris avec des créations simultanées, et la réutilisation des numéros supprimés ;
- le compteur annuel et sa valeur de départ ;
- les totaux de la déclaration et le pointage ;
- les exports : PDF identique octet pour octet, CSV, ZIP, Excel ;
- la sauvegarde et la restauration.

## Mise en ligne gratuite (Netlify + Neon)

Tout se fait depuis le navigateur, sans rien installer. Le fichier `netlify.toml` applique les migrations et, au tout premier déploiement seulement, crée les données de départ et le compte `admin`.

1. **Base de données** : créer un compte et un projet gratuit sur [Neon](https://neon.tech) (0,5 Go, région Europe). Dans « Connect », copier deux URL :
   - l'URL **avec** `-pooler` dans le nom d'hôte, pour `DATABASE_URL` ;
   - l'URL **sans** `-pooler` (décocher « Connection pooling »), pour `DATABASE_URL_UNPOOLED`.

   Avec le CLI Neon, `neon deploy` (ou `neon env pull`) écrit directement ces deux variables dans `.env`. Le projet est déjà lié (`neon.ts`, dossier `.neon`).
2. **Site** : sur [Netlify](https://app.netlify.com), « Add new site » → « Import an existing project » → GitHub → ce dépôt, en choisissant la branche à publier.
3. **Variables** : dans « Site configuration » → « Environment variables », ajouter :
   - `DATABASE_URL` et `DATABASE_URL_UNPOOLED` (les deux URL Neon) ;
   - `SEED_ADMIN_PASSWORD` : le mot de passe du compte `admin` créé au premier déploiement (8 caractères minimum).
4. **Déployer** (« Deploys » → « Trigger deploy »), puis se connecter avec `admin` et ce mot de passe.

Chaque nouveau commit sur la branche publiée redéploie le site et applique les nouvelles migrations. Les données existantes ne sont jamais réinitialisées : le seed ne fait rien dès qu'un utilisateur existe.

> L'offre gratuite de Netlify accepte l'usage commercial (celle de Vercel, non). Les fonctions gratuites sont limitées à une dizaine de secondes : c'est pourquoi un ZIP de PDF est limité à 150 factures.
>
> Les migrations passent par l'URL directe (`DATABASE_URL_UNPOOLED`) : sur l'URL mutualisée, Prisma Migrate échoue avec « prepared statement already exists ». L'application, elle, utilise l'URL mutualisée.

### Hors Netlify (installation sur un ordinateur)

Avec les URL de la base dans `.env` :

```bash
npm run db:deploy
```

```bash
npm run db:seed
```

## Sauvegarde

- **Base complète** : Paramètres → Sauvegarde de la base. Le fichier JSON contient tout : entreprises, utilisateurs, clients, produits, factures, historique, pointage et journal d'audit. La restauration remplace toutes les données. Elle n'accepte qu'une sauvegarde de la même version de base.
- **Factures** : Archive → choisir la période → « ZIP des PDF » (150 factures maximum par export, environ 7 s ; un export hebdomadaire reste largement en dessous) et « Export CSV ». Les PDF ne sont pas stockés : ils sont régénérés à la demande à partir des données figées de chaque facture, et sont identiques à chaque téléchargement.

## Raccourcis clavier (saisie de facture)

| Touches | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Rechercher un produit (↑ ↓ puis Entrée pour l'ajouter) |
| <kbd>Alt</kbd>+<kbd>N</kbd> | Ajouter une ligne libre |
| <kbd>Ctrl</kbd>+<kbd>Entrée</kbd> | Enregistrer la facture |
| <kbd>/</kbd> | Recherche globale (factures et clients), depuis n'importe quelle page |

Le bouton « Saisie par catégorie… » de la facture affiche tous les produits d'une catégorie avec une case quantité, pour remplir des dizaines de lignes d'un coup.

## Import de produits (Excel)

Produits → « Importer depuis Excel ». Fichier `.xlsx` ou `.csv` (un ancien `.xls` doit être réenregistré en `.xlsx`). La première ligne porte les intitulés, reconnus automatiquement : Référence, Désignation, Unité, Prix TTC **ou** Prix HT (converti en TTC), TVA (20, 20 % ou 0,2), Catégorie. Un aperçu indique les créations, les mises à jour (même référence) et les lignes refusées avant d'importer. Les catégories inconnues sont créées. Les factures déjà émises ne changent pas.

## Règles métier retenues

| Sujet | Règle |
|---|---|
| Montants | Centimes entiers en base (`BigInt` pour les totaux), quantités en millièmes, TVA en points de base (2000 = 20 %). |
| Prix de référence | Le **TTC** : il se saisit (produits, lignes de facture) et s'enregistre. Total TTC = somme des lignes (quantité × PU TTC, arrondi au centime) ; total HT = TTC ÷ (1 + taux), arrondi au centime ; TVA = TTC − HT. Le PDF reste présenté en HT : la colonne « Montant HT » est répartie pour que sa somme égale le total HT, donc PU HT × quantité peut différer d'un centime de « Montant HT » sur une ligne. |
| TVA | Un seul taux par facture. Arrondi au centime, le demi va au centime supérieur. Les taux se règlent dans les paramètres. La valeur d'un taux déjà créé ne change pas : on en crée un nouveau et on désactive l'ancien. |
| Devise | Code et libellé par entreprise (MAD / DH par défaut). |
| Numéros libres | Recherchés entre le « premier numéro » de l'année (réglable) et le plus grand attribué. Une suppression libère le numéro et laisse une trace dans le journal d'audit. |
| Pointage | Une modification du contenu d'une facture pointée déclenche l'alerte. Changer seulement le statut payée / non payée ne la déclenche pas. Re-pointer efface l'alerte. |
| Modèles PDF | Un modèle par entreprise, versionné (`zkmaroc-v1`, `classique-v1`). Ne jamais modifier une version déjà utilisée : en créer une nouvelle (`-v2`). |

## Structure

```
prisma/            schéma, migrations versionnées, seed
src/lib/           calculs purs (montants, montant en lettres, numérotation), partagés client / serveur
src/server/        règles métier, validation (zod), authentification, exports, sauvegarde
src/app/api/       routes API (fines enveloppes autour de src/server)
src/app/(app)/     pages de l'interface
src/client/        composants et utilitaires de l'interface
src/pdf/           modèles PDF, polices (Liberation Sans, licence OFL) et images des modèles
tests/             tests Vitest
docs/PLAN.md       audit initial, décisions et réponses métier
legacy/            ancienne application Firebase (référence)
```

# Étape 0 : audit du dépôt et plan

## 1. Ce qui existe

| Élément | État actuel |
|---|---|
| Front | React 18 (Create React App), presque tout dans `src/App.js` (~4 500 lignes, logos en base64 inclus) |
| Hébergement | Vercel (`vercel.json`, application monopage) |
| Base | Firestore : **un seul document** `zkm_data/main` qui contient tout (profils, factures, clients, produits, tags) |
| Auth | Firebase Auth (e-mail et mot de passe, hachage géré par Firebase), rôles `admin` / `ecriture_lecture` / `lecture` dans `zkm_users` |
| Serveur | Aucun. Des Cloud Functions existent (`functions/`) mais le front ne les appelle pas (runtime `nodejs18`, bientôt obsolète) |
| Tests, migrations, seed | Aucun |
| PDF | html2canvas + jsPDF (capture d'écran du HTML), 4 modèles codés en dur (ZK MAROC, GO PIECES, TOUTWAY, ATEBIX) |
| Excel | `xlsx` : import clients et produits avec mapping des colonnes, export de la déclaration TVA |

### Fonctionnalités déjà présentes
Multi-profils (4 sociétés), factures (numéro auto, client, règlement, lignes), clients et produits **partagés** entre sociétés, déclaration TVA par période avec tags, page « Calcul » (montant TTC cible → lignes), sauvegarde et restauration en JSON, gestion des utilisateurs.

### Problèmes bloquants face au nouveau cahier des charges
1. **Pas d'unicité ni de transaction côté base** : les doublons sont vérifiés uniquement dans le navigateur, sur un tableau JSON.
2. **Limite de 1 Mo par document Firestore** : l'application finira par casser quand les factures s'accumulent.
3. **Écrasements concurrents** : chaque écriture remplace une clé entière, donc deux utilisateurs simultanés s'écrasent.
4. **Aucune validation serveur** : les règles Firestore laissent tout utilisateur connecté écrire n'importe quoi, même en lecture seule.
5. **Montants en float** (`prixHT: 13437.5`, calculs en `number`).
6. **Snapshot partiel** : les lignes copient la description et le prix, mais le client (`clientId`) et la société ne sont pas figés.
7. **Gestion des utilisateurs incohérente** : les règles interdisent d'écrire dans `zkm_users`, alors que le front y écrit directement.

## 2. Recommandation de stack

**Next.js (App Router, TypeScript) + PostgreSQL + Prisma, hébergé sur Vercel avec une base Postgres Neon (offre gratuite).**

- On reste sur React et Vercel, donc l'hébergement actuel et une partie du code UI sont réutilisables.
- PostgreSQL apporte nativement la contrainte `UNIQUE(entreprise, numéro)`, les transactions, les montants en entiers et les migrations versionnées (Prisma Migrate).
- Une seule base de code (UI + API) et des tests Vitest contre une vraie base Postgres.

Auth : identifiant et mot de passe haché (bcrypt), session par cookie signé (`httpOnly`).

**Alternative possible :** garder Firebase en restructurant en collections (`companies/{id}/invoices/{companyId_numero}`), avec la logique dans des Cloud Functions. Cela impose le **forfait payant Blaze**, et les migrations et tests sont plus lourds (émulateur). Je ne la recommande que si tu tiens à rester chez Firebase.

> SQLite n'est pas adapté à Vercel : le disque n'y est pas persistant. Ce serait possible seulement sur un petit VPS.

## 3. Réutilisé et refait

| Réutilisé (adapté) | Refait |
|---|---|
| Mise en page des 4 modèles de facture → modèle PDF paramétrable par société | Stockage (Firestore → Postgres) |
| `numberToWords` (montant en lettres) | Auth (Firebase → login maison haché) |
| Import Excel avec mapping automatique des colonnes | Calculs (float → centimes entiers) |
| Logique de périodes de la déclaration (mois, trimestre…) | Numérotation (transaction + contrainte BDD) |
| Infos des 4 sociétés → données de seed | PDF (capture d'écran → PDF vectoriel généré côté serveur, par ex. `@react-pdf/renderer`) |
| Format de sauvegarde JSON v2.0 → **script d'import** vers la nouvelle base | Découpage de `App.js` en pages et composants |

Hors périmètre, donc supprimé sauf avis contraire : la page « Calcul » (montant TTC cible). Elle n'est pas dans le cahier des charges.

## 4. Modèle de données prévu (étape 2)

- `User` (login, hash du mot de passe, rôle)
- `Company` (raison sociale, adresse, identifiants fiscaux en JSON libre, logo, RIB, mentions légales, devise, format de numérotation, compteur)
- `Client`, `Product` (par société ; `archived` pour les produits ; prix en centimes ; TVA en points de base, par ex. 2000 = 20 %)
- `TaxRate` (taux configurables par société)
- `Invoice` (société, numéro, date, statut, mode de paiement, notes, **snapshot société + client** en JSON, totaux en centimes, `UNIQUE(companyId, number)`)
- `InvoiceLine` (**snapshot** : désignation, unité, prix HT, TVA, remise, quantité ; `productId` en simple information, nullable)
- `InvoiceHistory` (qui, quand, champ, avant → après)
- `AuditLog` (suppressions : numéro, montant, date, auteur)
- `Reconciliation` (pointé, date de pointage, note, `invoiceUpdatedAt` au moment du pointage → détection « modifiée après pointage »)

Numéros libres : calculés à partir des numéros séquentiels générés par le format, en repérant les trous entre 1 et le compteur. La suppression supprime réellement la ligne, ce qui libère le numéro grâce à la contrainte d'unicité.

## 5. Questions

### Bloquantes avant l'étape 2
1. **Stack** : OK pour Next.js + Postgres (Neon) + Prisma sur Vercel ? Ou préfères-tu rester sur Firebase (forfait Blaze requis) ?
2. **Données réelles** : l'application actuelle contient-elle de vraies factures à conserver ? Si oui, je prévois un import depuis la sauvegarde JSON (bouton « Télécharger la sauvegarde » dans Paramètres).
3. **Clients et produits partagés aujourd'hui** : le cahier des charges veut des données par société. À l'import, faut-il dupliquer les clients et produits dans chaque société, ou les rattacher uniquement aux sociétés qui les ont facturés ?
4. **Modèles PDF** : faut-il garder le rendu visuel propre à chaque société (4 modèles actuels) ou passer à un modèle commun paramétrable (logo, couleur, mentions) ?
5. **« PDF identique à l'original »** : je propose de **stocker le PDF généré** à chaque enregistrement (dernière version = PDF de référence). D'accord ?
6. **Rôles** : garder admin / écriture / lecture seule ?

### Métier et fiscal (réponses possibles à la fin de l'étape 2)
7. Arrondi de la TVA : par ligne, ou par taux sur le total ?
8. Remise : en %, en montant, ou les deux ? Appliquée sur le HT avant TVA ?
9. Le compteur repart-il à 1 chaque année ?
10. Statuts de facture attendus (filtre « statut ») : brouillon / émise / payée ? Autre ?
11. Devise et TVA par défaut : DH et 20 / 14 / 10 / 7 % (Maroc) comme valeurs de départ configurables ?
12. **Réutiliser des numéros supprimés** peut être contraire à l'obligation de numérotation continue dans certains pays (dont le Maroc et la France). Confirmes-tu ce comportement ?

## 6. Décisions validées (réponses du 17/12/2026)

| Sujet | Décision |
|---|---|
| Stack | Next.js + PostgreSQL + Prisma. Contrainte n°1 : **gratuit** → base Neon (offre gratuite, 0,5 Go). Aucune API propre à Vercel (ni Vercel Blob ni Vercel Postgres) pour pouvoir changer d'hébergeur. |
| Hébergement | ⚠️ L'offre gratuite Vercel (Hobby) est réservée à un usage **non commercial**. Une facturation d'entreprises peut ne pas y avoir droit. Alternatives gratuites qui acceptent l'usage commercial : Netlify ou Cloudflare. Choix à confirmer avant la mise en ligne. |
| Ancienne application | Déplacée dans `legacy/` (référence pour les modèles de facture). Pas de migration des anciennes données. |
| Clients et produits | **Communs à toutes les entreprises** (écart volontaire avec le §1 du cahier des charges). Factures, numérotation, déclaration et pointage restent par entreprise. |
| Entreprises | Structure multi-entreprises conservée, mais **une seule entreprise préparée** pour l'instant. |
| Modèles PDF | Un modèle par entreprise (champ `Company.template`). Un seul modèle construit au départ. |
| PDF de référence | Le PDF est stocké en base à chaque version de la facture. Le re-téléchargement renvoie ce fichier. |
| Rôles | Admin / Écriture & lecture / Lecture seule. |
| Export puis suppression après 2 semaines | **À clarifier** : voir la question A. |

## 7. Réponses du 18/12/2026 et choix de l'étape 3

| Sujet | Décision |
|---|---|
| Stockage des PDF | **Aucun PDF stocké.** La facture garde ses données figées (quelques Ko) ; le PDF est régénéré à la demande à partir de ces données et d'une **version figée du modèle** (`zkmaroc-v1`, jamais modifiée une fois utilisée). L'export hebdomadaire (ZIP de PDF) sert de sauvegarde. |
| Entreprise préparée | ZK MAROC (infos et modèle de l'ancienne application). |
| TVA | Un seul taux par facture (20 % ou 10 % pour le transport), refus clair sinon. TVA calculée une fois sur le total HT, arrondi au centime (demi supérieur). Taux supplémentaires ajoutables dans les paramètres. La valeur d'un taux existant ne peut pas changer (créer un nouveau taux, désactiver l'ancien). |
| Remise | Aucune. |
| Numérotation | `{préfixe}{année}{séparateur}{compteur}` : ZK MAROC = préfixe vide, `_`, 5 chiffres → `2026_00001` (comme l'ancienne application). Compteur remis à 1 chaque année. « Premier numéro » réglable par année pour reprendre la suite de factures émises hors application. |
| Statuts | Payée / Non payée. |
| Numéros réutilisés | Confirmé : un numéro supprimé redevient libre ; le comptable repère les trous dans la déclaration. |
| Alerte « modifiée après pointage » | Déclenchée par toute modification du contenu (date, client, lignes, numéro, notes, paiement…). **Changer seulement le statut payée/non payée ne la déclenche pas.** Re-pointer la facture efface l'alerte. |
| Suppression de produits / clients | Autorisée : les factures gardent leurs copies figées. Un produit peut aussi être archivé. |
| Modification d'une facture | Les lignes renvoient toujours leurs valeurs figées ; le serveur ne complète jamais une ligne modifiée avec le prix actuel du produit. |

## 8. Réponses du 18/12/2026 (suite)

| Sujet | Décision |
|---|---|
| Payée / pointée | Deux notions distinctes. La facture n'affiche que son statut **payée / non payée**. Le **pointage** (montant retrouvé sur le relevé bancaire) n'existe que sur la page Déclaration. |
| Données de démonstration | Conservées pour les tests de validation. |
| Numérotation de départ | Sans objet : l'application sera utilisée à partir de 2027, les réglages seront faits à ce moment-là. |

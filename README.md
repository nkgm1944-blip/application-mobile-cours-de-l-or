# Or en direct

**En ligne : https://or-live-omega.vercel.app**  
**Code : https://github.com/nkgm1944-blip/application-mobile-cours-de-l-or**

Web app mobile qui affiche en direct la valeur de 30 modèles de pièces d'or (Napoléon,
Vreneli, Souverain, Krugerrand, Philharmonique, American Eagle, 20 francs belges,
20 lires…), en euros ou en francs suisses.

- Courbe 24 h / 1 semaine / 1 mois / 1 an : glissez le doigt pour voir le prix à chaque instant.
- Fiche de chaque pièce : caractéristiques, prix chez un négociant, niveau du prix sur
  l'année et chances qu'un achat devienne rentable en un mois.
- Projection à une semaine ou un mois : zone probable calculée avec trois modèles combinés
  (GARCH simulé, historique sur 10 ans, volatilité sur un an). Elle ne prédit pas le sens.
  `npm run fiabilite` refait le test sur le passé et met à jour les chiffres affichés.
- Reconnaissance gratuite : photographiez la pièce, puis trouvez-la par taille, pays ou motif
  gravé ; la fiche animée s'ouvre avec vos photos. (Reconnaissance automatique par Claude
  possible en option, payante : voir l'étape 3.)
- Ma collection : valeur de votre stock, plus-value, et impôt à la revente
  (taxe forfaitaire de 11,5 % ou régime des plus-values).
- Sauvegarde de la collection dans un fichier, à restaurer sur un autre appareil.
- Appli installable, qui s'ouvre sans réseau avec le dernier prix connu et sa date.
- Mode sombre ou clair.

## Organisation des fichiers

```
public/            ← ce que voit le navigateur
  index.html         la page
  style.css          le style (thème sombre)
  app.js             la logique : prix, courbe, primes, photos
  manifest.webmanifest, icones/   nom et icône de l'appli installée
  sw.js              mode hors ligne, fabriqué par Workbox (« npm run vendor »)
  coins.js           ★ LA LISTE DES PIÈCES (c'est ici qu'on en ajoute)
api/               ← fonctions serveur (exécutées chez Vercel, jamais dans le navigateur)
  price.js           GET  /api/price      cours de l'or en direct
  history.js         GET  /api/history    historique pour la courbe
  identify.js        POST /api/identify   identification photo avec Claude
lib/gold.js        ← appels aux sources de prix (partagés par price et history)
public/vendor/     ← bibliothèques du navigateur (copiées par « npm run vendor »)
scripts/vendor.mjs ← script qui fait cette copie
dev-server.js      ← serveur de test sur votre ordinateur (facultatif)
```

### Bibliothèques utilisées

| Bibliothèque | Rôle | Où |
|---|---|---|
| [Chart.js](https://www.chartjs.org) | la courbe | navigateur |
| [Fuse.js](https://www.fusejs.io) | recherche qui tolère les fautes (« krugerand », « napolon ») | navigateur |
| [browser-image-compression](https://github.com/Donaldcwl/browser-image-compression) | réduit les photos avant l'envoi | navigateur |
| [Workbox](https://developer.chrome.com/docs/workbox) | appli installable et mode hors ligne | construction du site |
| [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) | historique du cours | serveur |
| [simple-statistics](https://simple-statistics.github.io) | calculs de la projection | serveur |
| [@anthropic-ai/sdk](https://github.com/anthropics/anthropic-sdk-typescript) + [zod](https://zod.dev) | identification photo avec Claude, réponse vérifiée | serveur |

Les bibliothèques du navigateur sont copiées dans `public/vendor/` au moment où Vercel
construit le site (`vercel.json` lance `npm run vendor`) : la page ne dépend d'aucun site
externe pour s'afficher.

### Ajouter une pièce

Ouvrez `public/coins.js` et ajoutez une ligne sur le modèle des autres, par exemple :

```js
{ id: "5-roubles", face: "5 R", nom: "5 Roubles Nicolas II", pays: "Russie", annees: "1897-1911",
  poids: 4.301, titre: 900, orFin: 3.871, diametre: 18.5,
  avers: "Nicolas II", revers: "Aigle bicéphale",
  decote: 4, prime: 10, motsCles: "russie, rouble, tsar" },
```

`orFin` est le poids d'**or fin** en grammes (et non le poids total de la pièce).
`avers` et `revers` décrivent les motifs : ils aident Claude à reconnaître la pièce en photo.
`motsCles` (facultatif) liste les autres façons de chercher la pièce avec la loupe 🔍
(surnom, pays, valeur faciale…). Les majuscules et les accents ne comptent pas.
La pièce apparaît automatiquement dans la liste et l'identification photo la connaît.

---

## Déployer gratuitement sur Vercel (pas à pas, sans ligne de commande)

Vous aurez besoin de 15 minutes environ, et de deux comptes gratuits : GitHub (qui stocke le
code) et Vercel (qui le met en ligne).

### Étape 1 : mettre le code sur GitHub

1. Allez sur **github.com** et créez un compte (bouton *Sign up*).
2. En haut à droite, cliquez sur **+**, puis **New repository**.
3. Nom : `or-live`. Laissez **Private** ou choisissez **Public** (le code ne contient
   aucun secret). Cliquez sur **Create repository**.
4. Sur la page qui s'affiche, cliquez sur le lien **uploading an existing file**.
5. Décompressez `or-live.zip` sur votre ordinateur, ouvrez le dossier, sélectionnez **tout
   son contenu** (`api`, `lib`, `public`, `package.json`, etc.) et faites-le glisser dans la
   page GitHub.
   ⚠️ Glissez le *contenu* du dossier, pas le dossier lui-même : `package.json` doit se
   retrouver à la racine du dépôt.
6. Cliquez sur **Commit changes** en bas de la page.

### Étape 2 : mettre en ligne avec Vercel

1. Allez sur **vercel.com**, cliquez sur **Sign Up**, choisissez le plan **Hobby** (gratuit,
   usage personnel) puis **Continue with GitHub**.
2. Sur le tableau de bord, cliquez sur **Add New… → Project**.
3. Dans la liste, trouvez `or-live` et cliquez sur **Import**. (Si le dépôt n'apparaît pas,
   cliquez sur *Adjust GitHub App Permissions* et autorisez-le.)
4. *Framework Preset* : laissez **Other**. Ne touchez à rien d'autre.
5. Cliquez sur **Deploy**. Patientez environ 1 minute.
6. Vercel affiche des confettis et l'adresse de votre app, du genre
   `https://or-live-xxxx.vercel.app`. **C'est le lien à partager.** Toute personne qui l'ouvre
   voit les prix à jour, rafraîchis toutes les 60 secondes.

À ce stade, tout fonctionne sauf l'identification photo, qui demande une clé API.

### Étape 3 (facultative et payante) : reconnaissance automatique par Claude

Sans cette étape, le site reste 100 % gratuit et utilise le guide de reconnaissance.

1. Allez sur **platform.claude.com**, créez un compte, ajoutez quelques euros de crédit
   (*Billing*).
2. **Fixez une limite de dépense mensuelle** (dans les réglages de limites de la console), par exemple 5 €. Comme le
   lien est public, c'est votre garde-fou.
3. Menu **API Keys → Create Key**. Copiez la clé (elle commence par `sk-ant-`).
   Ne la collez **nulle part ailleurs** que dans Vercel (jamais dans le code, jamais par mail).
4. Sur Vercel : ouvrez votre projet → **Settings → Environment Variables**.
   - *Key* : `ANTHROPIC_API_KEY`
   - *Value* : collez la clé
   - cliquez sur **Save**.
5. Onglet **Deployments** → sur la ligne du haut, menu **⋯ → Redeploy**. Après une minute,
   l'identification photo fonctionne.

La clé reste sur les serveurs de Vercel. Le navigateur envoie les photos à `/api/identify`,
c'est cette fonction serveur qui appelle Claude, et le navigateur ne voit jamais la clé.

### Mettre à jour l'app plus tard

Pour que chaque modification sur GitHub soit mise en ligne toute seule, Vercel doit avoir
accès au dépôt (à faire une seule fois) :

1. Ouvrez https://github.com/apps/vercel et cliquez sur **Configure** (ou **Install**).
2. Choisissez votre compte **nkgm1944-blip**, puis **Only select repositories**,
   cochez **application-mobile-cours-de-l-or** et validez.
3. Sur vercel.com, ouvrez le projet **or-live**, puis **Settings → Git → Connect Git Repository**
   et choisissez ce dépôt.

Ensuite, modifiez un fichier sur GitHub (icône crayon ✏️, puis *Commit changes*) :
Vercel redéploie automatiquement en une minute, et le lien reste le même.

### Astuce téléphone

Sur iPhone, ouvrez le lien dans Safari → bouton Partager → **Sur l'écran d'accueil**.
Sur Android, touchez **Installer** en bas de la page.

Sur iPhone, l'appli installée a sa propre mémoire, séparée de Safari : sauvegardez d'abord
votre collection dans un fichier, puis restaurez-la dans l'appli.

---

## Tester sur votre ordinateur (facultatif)

Il faut [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
npm install
npm run dev          # puis ouvrez http://localhost:3000
```

Le mode hors ligne est coupé sur `localhost`, pour que vos modifications s'affichent tout de
suite. Pour l'essayer : http://127.0.0.1:3000.

Pour tester la photo en local : `ANTHROPIC_API_KEY=sk-ant-... npm run dev`.

---

## D'où viennent les chiffres

| Donnée | Source | Statut |
|---|---|---|
| Cours de l'or (€/g, €/once) | gold-api.com, `XAU/EUR`, gratuit, sans clé | **direct** |
| Courbe 1J (24 h)/1S/1M/1A | Yahoo Finance (bibliothèque yahoo-finance2) : contrat à terme or COMEX (`GC=F`) ÷ `EURUSD=X` | historique réel, source non officielle |
| Valeur métal de la pièce | or fin × cours au gramme | calculée en direct |
| Prix de rachat / vente | valeur métal ∓ prime réglable | **estimé** |
| Identification photo | Claude (API Anthropic) | payant à l'usage |

Si l'historique en ligne ne répond pas, la page utilise les cours relevés sur l'appareil
pendant qu'elle était ouverte. Sinon elle affiche « historique indisponible ». Aucune
donnée n'est inventée.

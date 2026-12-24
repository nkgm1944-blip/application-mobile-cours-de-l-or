# Or en direct

**En ligne : https://or-live-omega.vercel.app**  
**Code : https://github.com/nkgm1944-blip/application-mobile-cours-de-l-or**

Web app mobile qui affiche la valeur d'une pièce d'or (Napoléon, Vreneli, Souverain,
Krugerrand, Maple Leaf, 50 Pesos), avec une courbe 1J / 1S / 1M / 1A dans le style de
l'app Bourse.

## Organisation des fichiers

```
public/            ← ce que voit le navigateur
  index.html         la page
  style.css          le style (thème sombre)
  app.js             la logique : prix, courbe, primes, photos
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
| [yahoo-finance2](https://github.com/gadicc/yahoo-finance2) | historique du cours | serveur |
| [@anthropic-ai/sdk](https://github.com/anthropics/anthropic-sdk-typescript) + [zod](https://zod.dev) | identification photo avec Claude, réponse vérifiée | serveur |

Les bibliothèques du navigateur sont copiées dans `public/vendor/` au moment où Vercel
construit le site (`vercel.json` lance `npm run vendor`) : la page ne dépend d'aucun site
externe pour s'afficher.

### Ajouter une pièce

Ouvrez `public/coins.js` et ajoutez une ligne sur le modèle des autres, par exemple :

```js
{ id: "10-francs", nom: "Demi-Napoléon 10 F", pays: "France", orFin: 2.903, decote: 4, prime: 10 },
```

`orFin` est le poids d'**or fin** en grammes (et non le poids total de la pièce).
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

### Étape 3 (facultative) : activer l'identification photo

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

Modifiez un fichier directement sur GitHub (icône crayon ✏️, puis *Commit changes*).
Vercel redéploie automatiquement en une minute, et le lien reste le même.

### Astuce téléphone

Sur iPhone, ouvrez le lien dans Safari → bouton Partager → **Sur l'écran d'accueil**.
L'app s'ouvre alors en plein écran comme une vraie application.

---

## Tester sur votre ordinateur (facultatif)

Il faut [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
npm install
npm run dev          # puis ouvrez http://localhost:3000
```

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

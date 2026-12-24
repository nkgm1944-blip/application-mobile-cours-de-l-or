// =====================================================================
//  PROJECTION : zone probable du cours dans une semaine ou un mois.
//
//  On fait la moyenne de trois modèles (plus fiable qu'un seul, voir
//  scripts/fiabilite.mjs qui les compare sur le passé) :
//   1. GARCH(1,1) + simulation : l'or alterne périodes calmes et agitées.
//      Le modèle mesure l'agitation actuelle, puis simule des milliers de
//      suites possibles en retirant au sort de vrais mouvements passés.
//   2. Historique : toutes les variations réelles sur 10 ans, à même durée.
//   3. Courbe en cloche classique avec l'agitation de la dernière année.
//
//  Aucun de ces modèles ne dit si l'or va monter ou baisser : dans nos
//  tests, aucune méthode n'y arrive mieux que « le prix reste où il est ».
// =====================================================================
import { mean, standardDeviation, quantileSorted, probit } from "simple-statistics";

export const HORIZONS = { "1w": 5, "1m": 21 }; // en séances de bourse
const PROBAS = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);

// Tirage au sort reproductible : même cours = même résultat à chaque visite
function hasard(graine) {
  return () => {
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Variations d'un jour à l'autre (logarithmes)
export const variations = (prix) => prix.slice(1).map((p, i) => Math.log(p / prix[i]));

// Réglage du GARCH : on essaie une grille de valeurs, on garde la plus
// vraisemblable. variance de demain = w + a × (mouvement du jour)² + b × variance du jour
export function reglerGarch(r) {
  const v = mean(r.map((x) => x * x));
  let mieux = null;
  for (const a of [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.13, 0.16, 0.2]) {
    for (const persistance of [0.9, 0.93, 0.95, 0.97, 0.98, 0.99, 0.995]) {
      const b = persistance - a, w = v * (1 - persistance);
      let h = v, cout = 0;
      for (const x of r) { cout += Math.log(h) + (x * x) / h; h = w + a * x * x + b * h; }
      if (!mieux || cout < mieux.cout) mieux = { cout, a, b, w };
    }
  }
  return mieux;
}

// Pour chaque séance 1..H : tous les cumuls simulés, triés
function simuler(r, { a, b, w }, H, nb) {
  let h = mean(r.map((x) => x * x));
  const z = r.map((x) => { const y = x / Math.sqrt(h); h = w + a * x * x + b * h; return y; });
  const m = mean(z), s = standardDeviation(z);
  const tirage = hasard(12345);
  const cumuls = Array.from({ length: H }, () => []);
  for (let n = 0; n < nb; n++) {
    let hh = h, c = 0;
    for (let k = 0; k < H; k++) {
      const x = ((z[Math.floor(tirage() * z.length)] - m) / s) * Math.sqrt(hh);
      c += x;
      cumuls[k].push(c, -c); // hausse et baisse traitées à égalité
      hh = w + a * x * x + b * hh;
    }
  }
  return cumuls.map((l) => l.sort((x, y) => x - y));
}

// Vraies variations sur k séances, triées
function historiques(r, k) {
  const somme = [0];
  for (const x of r) somme.push(somme[somme.length - 1] + x);
  const l = [];
  for (let i = 0; i + k < somme.length; i++) l.push(somme[i + k] - somme[i]);
  return l.sort((x, y) => x - y);
}

// Renvoie, pour les séances demandées, une fonction proba -> variation (log)
export function modele(r, H, { garch, nb = 4000, seances } = {}) {
  const recent = r.slice(-1500); // environ 6 ans
  const sims = simuler(recent, garch || reglerGarch(recent), H, nb);
  const sigma = standardDeviation(r.slice(-252)); // agitation sur 1 an
  return (seances || Array.from({ length: H }, (_, i) => i + 1)).map((k) => {
    const passe = historiques(r, k);
    return (p) => (quantileSorted(sims[k - 1], p) + quantileSorted(passe, p) + sigma * Math.sqrt(k) * probit(p)) / 3;
  });
}

// Zones à afficher, en multiples du prix d'aujourd'hui (1,05 = +5 %)
export function projeter(prix, horizon) {
  const etapes = modele(variations(prix), HORIZONS[horizon]);
  const fin = etapes[etapes.length - 1];
  return {
    etapes: [
      { lo95: 1, lo68: 1, hi68: 1, hi95: 1 }, // aujourd'hui
      ...etapes.map((q) => ({ lo95: Math.exp(q(0.025)), lo68: Math.exp(q(0.16)), hi68: Math.exp(q(0.84)), hi95: Math.exp(q(0.975)) })),
    ],
    centiles: PROBAS.map((p) => Math.exp(fin(p))), // répartition complète à la fin
  };
}

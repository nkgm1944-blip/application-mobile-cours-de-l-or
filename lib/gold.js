// =====================================================================
//  Récupération du cours de l'or (côté serveur uniquement).
//
//  Sources :
//   1. Cours en direct : gold-api.com (gratuit, sans clé, sans quota annoncé)
//        https://api.gold-api.com/price/XAU/EUR
//      Secours : même API en USD, converti avec le taux EUR/USD de Yahoo.
//   2. Historique : Yahoo Finance, via la bibliothèque « yahoo-finance2 »
//      (gratuite, non officielle) :
//        - contrat à terme or COMEX « GC=F » (USD / once)
//        - taux de change « EURUSD=X » et « EURCHF=X » (franc suisse)
//      converti en € / gramme.
//
//  Rien n'est inventé : si une source ne répond pas, on renvoie une erreur
//  et la page affiche « historique indisponible ».
// =====================================================================
import YahooFinance from "yahoo-finance2";

const yahoo = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

export const GRAMMES_PAR_ONCE = 31.1034768; // 1 once troy
const JOUR = 864e5;

// Petit cache en mémoire : tant que la fonction serveur reste « chaude »,
// on évite de rappeler les API à chaque visiteur.
const cache = new Map();
async function avecCache(cle, dureeMs, fn) {
  const c = cache.get(cle);
  if (c && Date.now() - c.t < dureeMs) return c.v;
  const v = await fn();
  cache.set(cle, { t: Date.now(), v });
  return v;
}

// fetch avec délai maximum (une API lente ne doit pas bloquer la page)
async function getJson(url, ms = 8000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`${new URL(url).host} a répondu ${r.status}`);
  return r.json();
}

// Série Yahoo : [{ t: horodatage ms, v: clôture }] sans les points vides
async function serieYahoo(symbole, depuisMs, interval) {
  const res = await yahoo.chart(symbole, { period1: new Date(Date.now() - depuisMs), interval });
  return res.quotes
    .filter((q) => typeof q.close === "number")
    .map((q) => ({ t: new Date(q.date).getTime(), v: q.close }));
}

// ---------------------------------------------------------------------
//  COURS EN DIRECT (€ / once et € / gramme)
// ---------------------------------------------------------------------
// Taux EUR -> CHF du moment (Yahoo « EURCHF=X »). null si indisponible :
// la page désactive alors le franc suisse au lieu d'inventer un taux.
async function tauxChf() {
  try {
    const s = await avecCache("chf", 60_000, () => serieYahoo("EURCHF=X", 4 * JOUR, "5m"));
    return s.length ? s[s.length - 1].v : null;
  } catch (e) {
    console.warn("EURCHF:", e.message);
    return null;
  }
}

export async function coursDirect() {
  const [cours, chfParEur] = await Promise.all([coursEur(), tauxChf()]);
  return { ...cours, chfParEur };
}

function coursEur() {
  return avecCache("spot", 20_000, async () => {
    // 1) directement en euros
    try {
      const d = await getJson("https://api.gold-api.com/price/XAU/EUR");
      if (typeof d.price === "number" && d.price > 0) {
        return {
          eurParOnce: d.price,
          eurParGramme: d.price / GRAMMES_PAR_ONCE,
          misAJour: d.updatedAt || new Date().toISOString(),
          source: "gold-api.com (XAU/EUR)",
        };
      }
    } catch (e) {
      console.warn("gold-api EUR:", e.message);
    }
    // 2) secours : prix en USD ÷ taux EUR/USD du moment
    const [usd, fx] = await Promise.all([
      getJson("https://api.gold-api.com/price/XAU"),
      serieYahoo("EURUSD=X", 4 * JOUR, "5m"),
    ]);
    const eurParOnce = usd.price / fx[fx.length - 1].v;
    return {
      eurParOnce,
      eurParGramme: eurParOnce / GRAMMES_PAR_ONCE,
      misAJour: usd.updatedAt || new Date().toISOString(),
      source: "gold-api.com (XAU/USD) converti avec EUR/USD Yahoo",
    };
  });
}

// ---------------------------------------------------------------------
//  HISTORIQUE
// ---------------------------------------------------------------------
// Pour chaque onglet : ce qu'on demande à Yahoo et combien de temps on garde.
//  - garder : durée affichée, comptée depuis le DERNIER point. Pour « 1J »,
//    on demande 4 jours puis on garde les 24 h avant le dernier cours :
//    le week-end, on voit donc la dernière séance au lieu d'un écran vide.
export const PERIODES = {
  "1d": { depuis: 4 * JOUR,   garder: JOUR,       interval: "5m",  cacheMs: 60_000 },
  "1w": { depuis: 7 * JOUR,   garder: 7 * JOUR,   interval: "30m", cacheMs: 5 * 60_000 },
  "1m": { depuis: 31 * JOUR,  garder: 31 * JOUR,  interval: "60m", cacheMs: 30 * 60_000 },
  "1y": { depuis: 366 * JOUR, garder: 366 * JOUR, interval: "1d",  cacheMs: 60 * 60_000 },
};

export function historique(periode) {
  const p = PERIODES[periode];
  if (!p) throw new Error("Période inconnue");
  return avecCache("hist-" + periode, p.cacheMs, async () => {
    const [orBrut, fx, chf] = await Promise.all([
      serieYahoo("GC=F", p.depuis, p.interval),
      serieYahoo("EURUSD=X", p.depuis, p.interval),
      // franc suisse : facultatif, la courbe en € marche sans
      serieYahoo("EURCHF=X", p.depuis, p.interval).catch(() => []),
    ]);
    if (orBrut.length < 2 || fx.length < 1) throw new Error("Historique trop court");
    const fin = orBrut[orBrut.length - 1].t;
    const or = orBrut.filter((pt) => pt.t >= fin - p.garder);

    // Conversion USD/once -> EUR/gramme : pour chaque point d'or, on prend
    // le dernier taux EUR/USD connu à ce moment-là (ou le premier disponible).
    // Même principe pour le taux EUR -> CHF de l'époque (champ « c »).
    let j = 0, k = 0;
    const points = or.map((pt) => {
      while (j + 1 < fx.length && fx[j + 1].t <= pt.t) j++;
      const point = { t: pt.t, v: pt.v / fx[j].v / GRAMMES_PAR_ONCE };
      if (chf.length) {
        while (k + 1 < chf.length && chf[k + 1].t <= pt.t) k++;
        point.c = chf[k].v;
      }
      return point;
    });
    return {
      periode,
      points, // [{ t: horodatage ms, v: € par gramme, c: CHF pour 1 € }]
      source: "Yahoo Finance : contrat à terme or COMEX (GC=F) converti avec EUR/USD",
    };
  });
}

// ---------------------------------------------------------------------
//  HISTORIQUE LONG : 10 ans, un point par séance (sert à la projection)
// ---------------------------------------------------------------------
export function seriesLongues() {
  return avecCache("long", 60 * 60_000, async () => {
    const [or, usd, chf] = await Promise.all(
      ["GC=F", "EURUSD=X", "EURCHF=X"].map((s) => serieYahoo(s, 3660 * JOUR, "1d")));
    if (!or.length || !usd.length || !chf.length) throw new Error("Historique long indisponible");
    let j = 0, k = 0;
    return or.map((pt) => {
      while (j + 1 < usd.length && usd[j + 1].t <= pt.t) j++;
      while (k + 1 < chf.length && chf[k + 1].t <= pt.t) k++;
      const eur = pt.v / usd[j].v / GRAMMES_PAR_ONCE;
      return { t: pt.t, EUR: eur, CHF: eur * chf[k].v };
    });
  });
}

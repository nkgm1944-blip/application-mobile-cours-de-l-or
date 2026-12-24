// GET /api/projection?horizon=1w|1m&devise=EUR|CHF
//   -> { etapes:[{lo95,lo68,hi68,hi95}], centiles:[99 valeurs], fiabilite }
import { seriesLongues } from "../lib/gold.js";
import { projeter, HORIZONS } from "../lib/projection.js";
import fiabilite from "../lib/fiabilite.js";

const cache = new Map(); // le calcul change peu en une heure
const UNE_HEURE = 3600_000;

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const q = new URL(req.url, "http://x").searchParams;
  const horizon = q.get("horizon"), devise = q.get("devise") || "EUR";
  if (!Object.hasOwn(HORIZONS, horizon) || !["EUR", "CHF"].includes(devise)) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ erreur: "Horizon ou devise inconnus" }));
  }
  try {
    const cle = horizon + devise;
    let c = cache.get(cle);
    if (!c || Date.now() - c.t > UNE_HEURE) {
      const serie = await seriesLongues();
      const prix = serie.map((p) => p[devise]);
      if (prix.length < 1500 || !prix.every((v) => v > 0)) throw new Error("Historique long incomplet");
      c = { t: Date.now(), v: { horizon, devise, ...projeter(prix, horizon), fiabilite: fiabilite[devise][horizon] } };
      cache.set(cle, c);
    }
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=3600");
    res.end(JSON.stringify(c.v));
  } catch (e) {
    console.error("projection:", e);
    res.statusCode = 502;
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ erreur: "Projection indisponible" }));
  }
}

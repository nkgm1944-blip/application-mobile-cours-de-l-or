// GET /api/history?periode=1d|1w|1m|1y  ->  { periode, points:[{t,v}], source }
import { historique, PERIODES } from "../lib/gold.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const periode = new URL(req.url, "http://x").searchParams.get("periode") || "1d";
  if (!PERIODES[periode]) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ erreur: "Période inconnue" }));
  }
  try {
    const data = await historique(periode);
    const cdn = Math.round(PERIODES[periode].cacheMs / 1000);
    res.setHeader("Cache-Control", `public, s-maxage=${cdn}, stale-while-revalidate=${cdn}`);
    res.end(JSON.stringify(data));
  } catch (e) {
    console.error("history:", e);
    res.statusCode = 502;
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ erreur: "Historique indisponible" }));
  }
}

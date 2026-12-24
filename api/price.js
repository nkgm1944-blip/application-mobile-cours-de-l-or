// GET /api/price  ->  { eurParOnce, eurParGramme, misAJour, source }
import { coursDirect } from "../lib/gold.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const data = await coursDirect();
    // Le CDN de Vercel garde la réponse 30 s : tous les visiteurs partagent
    // le même appel, ce qui ménage l'API gratuite.
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=30");
    res.end(JSON.stringify(data));
  } catch (e) {
    console.error("price:", e);
    res.statusCode = 502;
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ erreur: "Cours indisponible pour le moment" }));
  }
}

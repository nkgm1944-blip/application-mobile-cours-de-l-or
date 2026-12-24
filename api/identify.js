// =====================================================================
//  POST /api/identify   (fonction serveur)
//  Corps JSON : { avers: "<base64 jpeg>", revers: "<base64 jpeg>" }
//  Réponse    : { pieceId, nom, pays, annee, atelier, etat, confiance,
//                 remarques, orFinGrammes }
//
//  La clé ANTHROPIC_API_KEY est lue dans les variables d'environnement de
//  Vercel. Elle n'est JAMAIS envoyée au navigateur.
// =====================================================================
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { COINS } from "../public/coins.js";

const client = new Anthropic(); // lit ANTHROPIC_API_KEY automatiquement

// Forme exacte de la réponse attendue de Claude (sortie structurée).
const Resultat = z.object({
  pieceId: z.enum([...COINS.map((c) => c.id), "autre", "pas_une_piece"]),
  nom: z.string(),               // ex. « Napoléon 20 F, tête laurée »
  annee: z.string().nullable(),  // null si illisible
  atelier: z.string().nullable(), // ex. « A (Paris) », null si illisible
  pays: z.string().nullable(),
  etat: z.string().nullable(),   // état de conservation apparent (usée, belle, superbe…)
  confiance: z.enum(["haute", "moyenne", "faible"]),
  remarques: z.string(),         // ce qui est lisible / ce qui ne l'est pas
  // Seulement pour une pièce hors catalogue : poids d'or pur de ce type de
  // pièce selon les connaissances de Claude (null s'il ne le connaît pas).
  orFinGrammes: z.number().nullable(),
});

const CONSIGNE = `Tu es numismate. On te montre l'avers puis le revers d'une pièce.
Identifie le type de pièce, l'année et l'atelier (lettre ou marque d'atelier) UNIQUEMENT s'ils sont lisibles sur les photos.
Si l'année ou l'atelier ne sont pas lisibles, mets null : n'invente jamais.
Catalogue (champ pieceId), avec diamètre et motifs pour t'aider :
${COINS.map((c) => `- ${c.id} : ${c.nom} (${c.pays}, ${c.annees}, ${c.diametre} mm). Avers : ${c.avers}. Revers : ${c.revers}.`).join("\n")}
Attention aux pièces qui se ressemblent (ex. 20 F français, 20 F belges, 20 lires et Vreneli ont le même poids mais des motifs différents ; Krugerrand 1 oz et ½ oz) : décide d'après les motifs et les inscriptions.
Si c'est une autre pièce d'or, pieceId = "autre", décris-la dans "nom" et, si tu connais le poids d'or pur standard de ce type, mets-le dans "orFinGrammes" (sinon null).
Pour une pièce du catalogue, orFinGrammes = null. Si ce n'est pas une pièce, pieceId = "pas_une_piece".
"etat" : état de conservation apparent en quelques mots, ou null si on ne peut pas juger.
Réponds en français. Dans "remarques", une ou deux phrases maximum.`;

// Limite simple : 10 identifications par heure et par adresse IP
// (mémoire de l'instance serveur ; protège contre un usage abusif du lien public).
const compteurs = new Map();
function autorise(ip) {
  const maintenant = Date.now();
  const liste = (compteurs.get(ip) || []).filter((t) => maintenant - t < 3600_000);
  if (liste.length >= 10) return false;
  liste.push(maintenant);
  compteurs.set(ip, liste);
  return true;
}

// Lit le corps JSON (Vercel le fait déjà ; utile aussi en local)
async function lireCorps(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let brut = "";
  for await (const morceau of req) brut += morceau;
  return JSON.parse(brut || "{}");
}

function repondre(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

export default async function handler(req, res) {
  // GET : la page demande simplement si la reconnaissance automatique est active
  if (req.method === "GET") return repondre(res, 200, { active: Boolean(process.env.ANTHROPIC_API_KEY) });
  if (req.method !== "POST") return repondre(res, 405, { erreur: "Méthode non autorisée" });
  if (!process.env.ANTHROPIC_API_KEY) {
    return repondre(res, 503, { erreur: "Identification photo non configurée (clé API absente)" });
  }
  const ip = String(req.headers["x-forwarded-for"] || "local").split(",")[0].trim();
  if (!autorise(ip)) return repondre(res, 429, { erreur: "Trop de demandes, réessayez dans une heure" });

  let corps;
  try {
    corps = await lireCorps(req);
  } catch {
    return repondre(res, 400, { erreur: "Requête illisible" });
  }
  const { avers, revers } = corps;
  const valide = (s) => typeof s === "string" && s.length > 100 && s.length < 3_000_000;
  if (!valide(avers) || !valide(revers)) {
    return repondre(res, 400, { erreur: "Il faut deux photos (avers et revers)" });
  }

  try {
    const reponse = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      output_config: { effort: "low", format: betaZodOutputFormat(Resultat) },
      // Si le modèle refuse pour une raison de sécurité, l'API réessaie
      // automatiquement sur un modèle de secours.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: CONSIGNE,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Avers :" },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: avers } },
            { type: "text", text: "Revers :" },
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: revers } },
            { type: "text", text: "Identifie cette pièce." },
          ],
        },
      ],
    });

    if (reponse.stop_reason === "refusal" || !reponse.parsed_output) {
      return repondre(res, 422, { erreur: "Identification impossible avec ces photos" });
    }
    return repondre(res, 200, reponse.parsed_output);
  } catch (e) {
    console.error("identify:", e);
    if (e instanceof Anthropic.AuthenticationError) {
      return repondre(res, 503, { erreur: "Clé API invalide côté serveur" });
    }
    if (e instanceof Anthropic.RateLimitError) {
      return repondre(res, 429, { erreur: "Service saturé, réessayez dans un instant" });
    }
    return repondre(res, 502, { erreur: "Le service d'identification n'a pas répondu" });
  }
}

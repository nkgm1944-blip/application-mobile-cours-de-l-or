// =====================================================================
//  Or en direct — logique de la page (navigateur)
//  Aucune clé API ici : la page ne parle qu'à nos fonctions /api/*.
// =====================================================================
import { COINS } from "./coins.js";
import Fuse from "./vendor/fuse.min.mjs";                      // recherche tolérante aux fautes
import imageCompression from "./vendor/image-compression.mjs"; // réduction des photos
// Chart.js (la courbe) est chargé dans index.html et disponible sous le nom « Chart ».

const RAFRAICHISSEMENT_MS = 60_000; // toutes les 60 s
const NOMS_PERIODES = { "1d": "24 h", "1w": "1 semaine", "1m": "1 mois", "1y": "1 an" };
const DUREES_PERIODES = { "1d": 864e5, "1w": 7 * 864e5, "1m": 31 * 864e5, "1y": 366 * 864e5 };

// ---------- État de l'application ----------
const etat = {
  piece: COINS.find((c) => c.id === localStorage.getItem("piece")) || COINS[0],
  periode: "1d",
  cours: null,        // { eurParGramme, eurParOnce, misAJour, source }
  series: {},         // par période : { points:[{t,v}], source } ou { erreur }
  survol: null,       // index du point touché sur la courbe
};

// ---------- Outils de mise en forme (français) ----------
const fmtEur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const fmtNb = (n, d = 2) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
const signe = (n) => (n >= 0 ? "+" : "−");
const $ = (id) => document.getElementById(id);

function fmtDate(t, periode) {
  const d = new Date(t);
  if (periode === "1d") return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (periode === "1w") return d.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

// ---------- Primes réglables (mémorisées sur l'appareil) ----------
function primes(piece) {
  const p = JSON.parse(localStorage.getItem("primes-" + piece.id) || "null");
  return p || { decote: piece.decote, prime: piece.prime };
}
function enregistrerPrimes(piece, p) {
  localStorage.setItem("primes-" + piece.id, JSON.stringify(p));
}

// ---------- Relevés locaux ----------
// Chaque cours reçu est noté sur l'appareil. Ils servent UNIQUEMENT si
// l'historique en ligne ne répond pas (ce sont de vrais relevés, pas des
// données inventées).
function releves() {
  return JSON.parse(localStorage.getItem("releves") || "[]");
}
function noterReleve(t, v) {
  const liste = releves();
  const dernier = liste[liste.length - 1];
  if (dernier && t - dernier.t < 55_000) return;
  liste.push({ t, v });
  const limite = Date.now() - 8 * 864e5; // on garde 8 jours au plus
  localStorage.setItem("releves", JSON.stringify(liste.filter((p) => p.t > limite).slice(-3000)));
}

// =====================================================================
//  RÉSEAU
// =====================================================================
async function chargerCours() {
  try {
    const r = await fetch("/api/price");
    if (!r.ok) throw new Error();
    etat.cours = await r.json();
    noterReleve(Date.now(), etat.cours.eurParGramme);
    $("etat-direct").className = "etat-direct";
    $("etat-direct").textContent = "● Direct";
  } catch {
    $("etat-direct").className = "etat-direct hors-ligne";
    $("etat-direct").textContent = "○ Hors ligne";
  }
}

async function chargerHistorique(periode) {
  try {
    const r = await fetch("/api/history?periode=" + periode);
    if (!r.ok) throw new Error();
    etat.series[periode] = await r.json();
  } catch {
    // Pas d'historique en ligne : on regarde si l'appareil a des relevés
    const debut = Date.now() - DUREES_PERIODES[periode];
    const locaux = releves().filter((p) => p.t >= debut);
    etat.series[periode] =
      locaux.length >= 2
        ? { points: locaux, source: `Relevés enregistrés sur cet appareil depuis ${fmtDate(locaux[0].t, "1w")} (historique en ligne indisponible)` }
        : { erreur: "Historique indisponible pour cette période" };
  }
}

// =====================================================================
//  AFFICHAGE
// =====================================================================
function afficher() {
  const piece = etat.piece;
  const serie = etat.series[etat.periode];
  const pts = serie?.points;
  $("nom-piece").textContent = piece.nom;

  // --- Prix en grand + variation ---
  let prix = etat.cours ? etat.cours.eurParGramme * piece.orFin : null;
  let sousTitre = "Valeur métal de la pièce";
  let variationTxt = "";
  let hausse = true;

  if (pts && pts.length >= 2) {
    const i = etat.survol ?? pts.length - 1;
    const depart = pts[0].v * piece.orFin;
    const arrivee = pts[i].v * piece.orFin;
    const diff = arrivee - depart;
    hausse = diff >= 0;
    variationTxt = `${hausse ? "▲" : "▼"} ${signe(diff)}${fmtEur.format(Math.abs(diff))} (${signe(diff)}${fmtNb(Math.abs((diff / depart) * 100))} %)`;
    if (etat.survol !== null) {
      prix = arrivee; // valeur au point touché
      sousTitre = fmtDate(pts[i].t, etat.periode);
    } else {
      variationTxt += " · " + NOMS_PERIODES[etat.periode];
    }
  } else if (serie?.erreur) {
    variationTxt = "Variation indisponible";
  }
  $("prix").textContent = prix !== null ? fmtEur.format(prix) : "— €";
  $("variation").textContent = variationTxt || "\u00a0";
  $("variation").style.color = serie?.erreur ? "var(--gris)" : "";
  document.documentElement.style.setProperty("--couleur", hausse ? "var(--vert)" : "var(--rouge)");
  $("sous-titre").textContent = sousTitre;

  // --- Onglets ---
  document.querySelectorAll(".onglets button").forEach((b) =>
    b.setAttribute("aria-selected", b.dataset.periode === etat.periode));

  // --- Courbe ---
  dessinerCourbe(pts, hausse);
  const msg = $("courbe-message");
  msg.hidden = !serie?.erreur && !!pts;
  msg.textContent = serie?.erreur || (pts ? "" : "Chargement…");

  // --- Prix négociant estimés ---
  const p = primes(piece);
  $("txt-decote").textContent = "−" + fmtNb(p.decote, 1) + " %";
  $("txt-prime").textContent = "+" + fmtNb(p.prime, 1) + " %";
  $("rg-decote").value = p.decote;
  $("rg-prime").value = p.prime;
  const metal = etat.cours ? etat.cours.eurParGramme * piece.orFin : null;
  $("prix-rachat").textContent = metal ? "≈ " + fmtEur.format(metal * (1 - p.decote / 100)) : "—";
  $("prix-vente").textContent = metal ? "≈ " + fmtEur.format(metal * (1 + p.prime / 100)) : "—";

  // --- Cours de l'or ---
  if (etat.cours) {
    $("cours-g").textContent = fmtEur.format(etat.cours.eurParGramme);
    $("cours-oz").textContent = fmtEur.format(etat.cours.eurParOnce);
    $("maj").textContent = new Date(etat.cours.misAJour).toLocaleTimeString("fr-FR");
  }
  $("or-fin").textContent = fmtNb(piece.orFin, 3) + " g";

  // --- Sources ---
  $("sources").textContent =
    "Cours en direct : " + (etat.cours?.source || "—") + ". Courbe : " + (serie?.source || "—") + ".";
}

// ---------------------------------------------------------------------
//  COURBE (bibliothèque Chart.js)
// ---------------------------------------------------------------------
let graphique = null;
const VERT = "#30d158", ROUGE = "#ff453a";

// Petit module ajouté à Chart.js : ligne de départ en pointillés
// + ligne verticale et point à l'endroit touché par le doigt.
const reperes = {
  id: "reperes",
  afterDatasetsDraw(chart) {
    const { ctx, chartArea: zone, scales } = chart;
    const valeurs = chart.data.datasets[0].data;
    if (!valeurs.length) return;
    ctx.save();
    // ligne de départ
    const y0 = scales.y.getPixelForValue(valeurs[0]);
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = "#48484a";
    ctx.beginPath(); ctx.moveTo(zone.left, y0); ctx.lineTo(zone.right, y0); ctx.stroke();
    // point touché
    const i = etat.survol;
    if (i !== null && i < valeurs.length) {
      const x = scales.x.getPixelForValue(i), y = scales.y.getPixelForValue(valeurs[i]);
      ctx.setLineDash([]);
      ctx.strokeStyle = "#8e8e93";
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, chart.height); ctx.stroke();
      ctx.fillStyle = chart.$couleur || VERT; ctx.strokeStyle = "#000"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  },
};

function creerGraphique() {
  return new Chart($("canvas-courbe"), {
    type: "line",
    data: { labels: [], datasets: [{
      data: [],
      borderWidth: 2,
      pointRadius: 0,
      tension: 0,
      fill: "start",
      // dégradé sous la courbe, de la couleur vers le transparent
      backgroundColor: ({ chart }) => {
        const z = chart.chartArea;
        if (!z || !chart.$couleur) return "transparent"; // pas encore prêt
        const g = chart.ctx.createLinearGradient(0, z.top, 0, z.bottom);
        g.addColorStop(0, chart.$couleur + "59");
        g.addColorStop(1, chart.$couleur + "00");
        return g;
      },
    }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      events: [], // le doigt est géré plus bas (brancherCourbe)
      layout: { padding: { top: 12, bottom: 12 } },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      // les points sont placés dans l'ordre : les nuits et week-ends sans
      // cotation ne font pas de « trou » (comme dans l'app Bourse)
      scales: { x: { type: "category", display: false }, y: { display: false, grace: "5%" } },
    },
    plugins: [reperes],
  });
}

function dessinerCourbe(pts, hausse) {
  if (!pts || pts.length < 2) {
    graphique?.destroy();
    graphique = null;
    return;
  }
  graphique ??= creerGraphique();
  graphique.$couleur = hausse ? VERT : ROUGE;
  graphique.data.labels = pts.map((p) => p.t);
  const ds = graphique.data.datasets[0];
  ds.data = pts.map((p) => p.v * etat.piece.orFin); // valeur de la pièce
  ds.borderColor = graphique.$couleur;
  graphique.update("none");
}

// Doigt (ou souris) sur la courbe : on prend le point le plus proche
function brancherCourbe() {
  const zone = $("courbe");
  const pointer = (e) => {
    if (!graphique) return;
    const r = zone.getBoundingClientRect();
    const n = graphique.data.labels.length;
    const i = Math.min(n - 1, Math.max(0, Math.round(graphique.scales.x.getValueForPixel(e.clientX - r.left))));
    if (i !== etat.survol) {
      etat.survol = i;
      if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate(1);
      afficher();
    }
  };
  const fin = () => { etat.survol = null; afficher(); };
  zone.addEventListener("pointerdown", (e) => { zone.setPointerCapture(e.pointerId); pointer(e); });
  zone.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) pointer(e); });
  zone.addEventListener("pointerup", fin);
  zone.addEventListener("pointercancel", fin);
  zone.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") fin(); });
}

// =====================================================================
//  CHOIX DE LA PIÈCE
// =====================================================================
function choisirPiece(id) {
  etat.piece = COINS.find((c) => c.id === id) || etat.piece;
  localStorage.setItem("piece", etat.piece.id);
  afficher();
}
// Recherche avec Fuse.js : tolère les fautes de frappe (« krugerand »),
// les accents et les majuscules. Le nom compte plus que le reste.
const fuse = new Fuse(COINS, {
  keys: [{ name: "nom", weight: 3 }, { name: "motsCles", weight: 2 }, "pays", "id"],
  threshold: 0.35,       // 0 = exact, 1 = tout passe
  ignoreLocation: true,  // le mot peut être n'importe où dans le nom
  ignoreDiacritics: true,
});

function afficherListe() {
  const requete = $("recherche").value;
  const trouvees = requete.trim() ? fuse.search(requete.trim()).map((r) => r.item) : COINS;
  $("liste-pieces").innerHTML = trouvees.map((c) => `
    <li><button data-id="${c.id}">
      <span><span class="${c.id === etat.piece.id ? "actif" : ""}">${c.nom}</span><br><small>${c.pays} · ${fmtNb(c.orFin, 3)} g d'or fin</small></span>
      <span>${etat.cours ? fmtEur.format(etat.cours.eurParGramme * c.orFin) : ""}</span>
    </button></li>`).join("");
  $("aucun-resultat").hidden = trouvees.length > 0;
  return trouvees;
}

function ouvrirListe(avecClavier = false) {
  $("recherche").value = "";
  afficherListe();
  $("feuille").showModal();
  if (avecClavier) $("recherche").focus(); // la loupe ouvre directement le clavier
  else $("recherche").blur();
}

// =====================================================================
//  IDENTIFICATION PAR PHOTO
// =====================================================================
const photos = { avers: null, revers: null };

// Réduit la photo avec browser-image-compression : max 1024 px, ~300 Ko,
// orientation corrigée. Envoi plus rapide et appel à Claude moins cher.
async function reduirePhoto(fichier) {
  const petit = await imageCompression(fichier, {
    maxWidthOrHeight: 1024,
    maxSizeMB: 0.3,
    fileType: "image/jpeg",
    useWebWorker: false, // pas de téléchargement externe
  });
  return imageCompression.getDataUrlFromFile(petit);
}

function brancherPhotos() {
  for (const face of ["avers", "revers"]) {
    $("ph-" + face).addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const dataUrl = await reduirePhoto(f);
      photos[face] = dataUrl.split(",")[1];
      $("apercu-" + face).src = dataUrl;
      $("apercu-" + face).hidden = false;
      $("btn-identifier").disabled = !(photos.avers && photos.revers);
    });
  }
  $("btn-identifier").addEventListener("click", async () => {
    const zone = $("resultat-id");
    zone.hidden = false;
    zone.textContent = "Analyse en cours…";
    $("btn-identifier").disabled = true;
    try {
      const r = await fetch("/api/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(photos),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erreur || "Erreur");
      const connue = COINS.find((c) => c.id === d.pieceId);
      zone.innerHTML = `
        <div><b>${echapper(d.nom)}</b></div>
        <div>Année : ${echapper(d.annee ?? "illisible")} · Atelier : ${echapper(d.atelier ?? "illisible")}</div>
        <div class="note">Confiance : ${echapper(d.confiance)}. ${echapper(d.remarques)}</div>
        ${connue ? `<button class="bouton" id="btn-choisir">Afficher la valeur de cette pièce</button>` : `<div class="note">Cette pièce n'est pas dans la liste.</div>`}`;
      if (connue) $("btn-choisir").onclick = () => { choisirPiece(connue.id); scrollTo({ top: 0, behavior: "smooth" }); };
    } catch (e) {
      zone.textContent = "⚠️ " + e.message;
    } finally {
      $("btn-identifier").disabled = false;
    }
  });
}
const echapper = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// =====================================================================
//  DÉMARRAGE
// =====================================================================
async function rafraichir() {
  await Promise.all([chargerCours(), chargerHistorique(etat.periode)]);
  afficher();
}

function demarrer() {
  brancherCourbe();
  brancherPhotos();
  $("btn-piece").addEventListener("click", () => ouvrirListe(false));
  $("btn-recherche").addEventListener("click", () => ouvrirListe(true));
  $("recherche").addEventListener("input", afficherListe);
  // Touche « Entrée » : on choisit la première pièce trouvée
  $("recherche").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // sinon « Entrée » rouvre la liste via la loupe
    const [premiere] = afficherListe();
    if (premiere) { choisirPiece(premiere.id); $("feuille").close(); }
  });
  $("liste-pieces").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (b) { choisirPiece(b.dataset.id); $("feuille").close(); }
  });
  $("feuille").addEventListener("click", (e) => { if (e.target.id === "feuille") e.target.close(); });

  document.querySelectorAll(".onglets button").forEach((b) =>
    b.addEventListener("click", async () => {
      etat.periode = b.dataset.periode;
      etat.survol = null;
      afficher(); // affiche tout de suite ce qu'on a déjà
      await chargerHistorique(etat.periode);
      afficher();
    }));

  // Réglage des primes
  const majPrimes = () => {
    enregistrerPrimes(etat.piece, { decote: +$("rg-decote").value, prime: +$("rg-prime").value });
    afficher();
  };
  $("rg-decote").addEventListener("input", majPrimes);
  $("rg-prime").addEventListener("input", majPrimes);
  $("btn-reinit").addEventListener("click", () => { localStorage.removeItem("primes-" + etat.piece.id); afficher(); });

  addEventListener("resize", afficher);

  // Rafraîchissement automatique toutes les 60 s, seulement si la page est visible
  rafraichir();
  setInterval(() => { if (document.visibilityState === "visible") rafraichir(); }, RAFRAICHISSEMENT_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rafraichir(); });
}

demarrer();

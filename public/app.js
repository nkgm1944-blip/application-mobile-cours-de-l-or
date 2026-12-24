// =====================================================================
//  Or en direct — logique de la page (navigateur)
//  Aucune clé API ici : la page ne parle qu'à nos fonctions /api/*.
// =====================================================================
import { COINS } from "./coins.js";
import Fuse from "./vendor/fuse.min.mjs";                      // recherche tolérante aux fautes
import imageCompression from "./vendor/image-compression.mjs"; // réduction des photos
// Chart.js (la courbe) est chargé dans index.html et disponible sous le nom « Chart ».

const RAFRAICHISSEMENT_MS = 60_000; // toutes les 60 s
const NOMS_PERIODES = { "1d": "en 24 h", "1w": "en 1 semaine", "1m": "en 1 mois", "1y": "en 1 an" };
const DEPUIS_PERIODES = { "1d": "depuis hier", "1w": "depuis une semaine", "1m": "depuis un mois", "1y": "depuis un an" };
const DUREES_PERIODES = { "1d": 864e5, "1w": 7 * 864e5, "1m": 31 * 864e5, "1y": 366 * 864e5 };
const ORDRE_PERIODES = ["1d", "1w", "1m", "1y"];

// ---------- Devises ----------
// Le franc CFA (XOF) a une parité FIXE avec l'euro : 1 € = 655,957 FCFA.
// Le franc suisse (CHF) flotte : on utilise le taux du jour, et pour la
// courbe le taux de chaque instant (fourni par le serveur).
const XOF_PAR_EUR = 655.957;
const DEVISES = {
  EUR: { fmt: new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }) },
  CHF: { fmt: new Intl.NumberFormat("fr-FR", { style: "currency", currency: "CHF" }) },
  XOF: { fmt: new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 }) },
};

// ---------- État de l'application ----------
const etat = {
  piece: COINS.find((c) => c.id === localStorage.getItem("piece")) || COINS[0],
  devise: DEVISES[localStorage.getItem("devise")] ? localStorage.getItem("devise") : "EUR",
  quantite: Math.max(1, +localStorage.getItem("quantite") || 1),
  periode: "1d",
  cours: null,        // { eurParGramme, eurParOnce, chfParEur, misAJour, source }
  series: {},         // par période : { points:[{t,v,c}], source } ou { erreur }
  survol: null,       // index du point touché sur la courbe
};

// ---------- Outils ----------
const fmtNb = (n, d = 2) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
const signe = (n) => (n >= 0 ? "+" : "−");
const $ = (id) => document.getElementById(id);
const fmt = (n) => DEVISES[etat.devise].fmt.format(n);

// Combien vaut 1 € dans la devise choisie (pour un point de la courbe ou maintenant)
function taux(point) {
  if (etat.devise === "XOF") return XOF_PAR_EUR;
  if (etat.devise === "CHF") return point ? point.c : etat.cours?.chfParEur;
  return 1;
}

function fmtDate(t, periode) {
  const d = new Date(t);
  if (periode === "1d") return "à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (periode === "1w") return d.toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

// Un nombre qui « défile » jusqu'à sa nouvelle valeur (0,45 s).
// instant = true pour suivre le doigt sans retard.
function animerNombre(el, cible, instant = false) {
  cancelAnimationFrame(el._anim);
  if (cible == null || !isFinite(cible)) { el.textContent = "—"; el._val = null; return; }
  const depart = el._val;
  el._val = cible;
  if (instant || depart == null || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = fmt(cible);
    return;
  }
  const t0 = performance.now();
  const pas = (t) => {
    const k = Math.min(1, (t - t0) / 450);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(depart + (cible - depart) * e);
    if (k < 1) el._anim = requestAnimationFrame(pas);
  };
  el._anim = requestAnimationFrame(pas);
}

// ---------- Marges réglables (mémorisées sur l'appareil) ----------
function primes(piece) {
  const p = JSON.parse(localStorage.getItem("primes-" + piece.id) || "null");
  return p || { decote: piece.decote, prime: piece.prime };
}
function enregistrerPrimes(piece, p) {
  localStorage.setItem("primes-" + piece.id, JSON.stringify(p));
}

// ---------- Relevés locaux ----------
// Chaque cours reçu est noté sur l'appareil (en €). Ils servent UNIQUEMENT si
// l'historique en ligne ne répond pas : ce sont de vrais relevés.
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
    $("etat-direct").textContent = "En direct";
  } catch {
    $("etat-direct").className = "etat-direct hors-ligne";
    $("etat-direct").textContent = "Hors ligne";
  }
}

async function chargerHistorique(periode) {
  try {
    const r = await fetch("/api/history?periode=" + periode);
    if (!r.ok) throw new Error();
    etat.series[periode] = await r.json();
  } catch {
    const debut = Date.now() - DUREES_PERIODES[periode];
    const locaux = releves().filter((p) => p.t >= debut);
    etat.series[periode] =
      locaux.length >= 2
        ? { points: locaux, source: `relevés enregistrés sur cet appareil (historique en ligne indisponible)` }
        : { erreur: "Historique indisponible pour cette période" };
  }
}

// Points de la courbe dans la devise choisie, ou un message d'erreur.
// Rien n'est deviné : sans taux CHF d'époque, on le dit.
function serieAffichee() {
  const serie = etat.series[etat.periode];
  if (!serie) return { chargement: true };
  if (serie.erreur) return { erreur: serie.erreur };
  if (etat.devise === "CHF" && !serie.points.every((p) => p.c)) return { erreur: "Historique en francs suisses indisponible. Passez en € pour voir la courbe." };
  return { points: serie.points, source: serie.source };
}

// =====================================================================
//  AFFICHAGE
// =====================================================================
function afficher({ instant = false } = {}) {
  const piece = etat.piece;
  const serie = serieAffichee();
  const pts = serie.points;
  const valeurPoint = (p) => p.v * taux(p) * piece.orFin;

  $("nom-piece").textContent = piece.nom;
  $("face").textContent = piece.face || "OR";
  $("disque").classList.toggle("long", (piece.face || "").length > 4);
  $("prix").classList.toggle("long", etat.devise === "XOF");
  $("total").classList.toggle("long", etat.devise === "XOF" && etat.quantite > 9);

  // --- Sélecteurs à curseur glissant ---
  document.querySelectorAll(".devises button").forEach((b, i) => {
    const actif = b.dataset.devise === etat.devise;
    b.setAttribute("aria-checked", actif);
    if (actif) b.parentElement.style.setProperty("--i", i);
    if (b.dataset.devise === "CHF") b.disabled = etat.cours && !etat.cours.chfParEur;
  });
  document.querySelectorAll(".onglets button").forEach((b) =>
    b.setAttribute("aria-selected", b.dataset.periode === etat.periode));
  document.querySelector(".onglets").style.setProperty("--i", ORDRE_PERIODES.indexOf(etat.periode));

  // --- Prix en grand + variation ---
  const tauxDirect = taux();
  const valeurDirecte = etat.cours && tauxDirect ? etat.cours.eurParGramme * tauxDirect * piece.orFin : null;
  let prix = valeurDirecte;
  let sousTitre = "";
  let hausse = true;
  const pastille = $("variation");

  if (pts && pts.length >= 2) {
    const i = etat.survol ?? pts.length - 1;
    const depart = valeurPoint(pts[0]);
    const arrivee = valeurPoint(pts[i]);
    const diff = arrivee - depart;
    const pct = (diff / depart) * 100;
    hausse = diff >= 0;
    pastille.className = "pastille";
    pastille.textContent = `${hausse ? "▲" : "▼"} ${signe(diff)}${fmt(Math.abs(diff))} (${signe(diff)}${fmtNb(Math.abs(pct))} %)`;
    if (etat.survol !== null) {
      prix = arrivee;
      sousTitre = fmtDate(pts[i].t, etat.periode);
    } else {
      sousTitre = NOMS_PERIODES[etat.periode];
      $("phrase").innerHTML = `Votre ${piece.nom} vaut environ <b>${fmt(valeurDirecte ?? arrivee)}</b> en or. ` +
        `${DEPUIS_PERIODES[etat.periode][0].toUpperCase() + DEPUIS_PERIODES[etat.periode].slice(1)}, elle a ` +
        `<b>${hausse ? "gagné" : "perdu"} ${fmt(Math.abs(diff))}</b>.`;
    }
  } else {
    pastille.className = "pastille neutre";
    pastille.textContent = serie.erreur ? "Variation indisponible" : "Chargement…";
    if (valeurDirecte) $("phrase").innerHTML = `Votre ${piece.nom} vaut environ <b>${fmt(valeurDirecte)}</b> en or.`;
  }
  animerNombre($("prix"), prix, instant);
  document.documentElement.style.setProperty("--couleur", hausse ? "var(--hausse)" : "var(--baisse)");
  $("sous-titre").textContent = sousTitre;

  // --- Courbe ---
  dessinerCourbe(pts ? pts.map(valeurPoint) : null);
  placerBulle(pts, valeurPoint);
  const msg = $("courbe-message");
  msg.hidden = !!pts;
  msg.textContent = serie.erreur || "Chargement de la courbe…";
  $("astuce").hidden = !pts || etat.survol !== null || !!localStorage.getItem("astuce-vue");

  if (instant) return; // en suivant le doigt, le reste ne change pas

  // --- Quantité ---
  $("nb").textContent = etat.quantite;
  animerNombre($("total"), valeurDirecte != null ? valeurDirecte * etat.quantite : null);

  // --- Prix négociant estimés + jauge ---
  const p = primes(piece);
  $("txt-decote").textContent = "−" + fmtNb(p.decote, 1) + " %";
  $("txt-prime").textContent = "+" + fmtNb(p.prime, 1) + " %";
  $("rg-decote").value = p.decote;
  $("rg-prime").value = p.prime;
  const m = valeurDirecte;
  animerNombre($("prix-rachat"), m != null ? m * (1 - p.decote / 100) : null);
  animerNombre($("prix-metal"), m);
  animerNombre($("prix-vente"), m != null ? m * (1 + p.prime / 100) : null);
  // jauge : échelle de −15 % à +25 % autour de la valeur de l'or
  const pos = (pct) => ((pct + 15) / 40) * 100 + "%";
  $("jauge-rachat").style.left = pos(-p.decote);
  $("jauge-metal").style.left = pos(0);
  $("jauge-vente").style.left = pos(p.prime);

  // --- Cours de l'or ---
  if (etat.cours && tauxDirect) {
    $("cours-g").textContent = fmt(etat.cours.eurParGramme * tauxDirect);
    $("cours-oz").textContent = fmt(etat.cours.eurParOnce * tauxDirect);
    $("maj").textContent = new Date(etat.cours.misAJour).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  $("or-fin").textContent = fmtNb(piece.orFin, 3) + " g";

  // --- Sources ---
  const sourceDevise = { EUR: "", CHF: " Franc suisse : taux EUR/CHF Yahoo Finance.", XOF: " Franc CFA : parité fixe 1 € = 655,957 FCFA." }[etat.devise];
  $("sources").textContent =
    "Cours en direct : " + (etat.cours?.source || "—") + ". Courbe : " + (serie.source || "—") + "." + sourceDevise;
}

// ---------------------------------------------------------------------
//  COURBE (bibliothèque Chart.js)
// ---------------------------------------------------------------------
let graphique = null;
let cleCourbe = "";
const OR = "#f2c14e";

// Petit module ajouté à Chart.js : ligne de départ en pointillés
// + ligne verticale et point à l'endroit touché par le doigt.
const reperes = {
  id: "reperes",
  afterDatasetsDraw(chart) {
    const { ctx, chartArea: zone, scales } = chart;
    const valeurs = chart.data.datasets[0].data;
    if (!valeurs.length) return;
    ctx.save();
    const y0 = scales.y.getPixelForValue(valeurs[0]);
    ctx.setLineDash([3, 5]);
    ctx.strokeStyle = "rgba(169,182,211,.45)";
    ctx.beginPath(); ctx.moveTo(zone.left, y0); ctx.lineTo(zone.right, y0); ctx.stroke();
    const i = etat.survol;
    if (i !== null && i < valeurs.length) {
      const x = scales.x.getPixelForValue(i), y = scales.y.getPixelForValue(valeurs[i]);
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(245,241,230,.5)";
      ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, zone.bottom); ctx.stroke();
      // halo + point
      ctx.fillStyle = "rgba(242,193,78,.25)";
      ctx.beginPath(); ctx.arc(x, y, 12, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = OR; ctx.strokeStyle = "#0e1a36"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  },
};

function creerGraphique() {
  return new Chart($("canvas-courbe"), {
    type: "line",
    data: { labels: [], datasets: [{
      data: [],
      borderColor: OR,
      borderWidth: 2.5,
      pointRadius: 0,
      tension: 0.25,
      fill: "start",
      backgroundColor: ({ chart }) => {
        const z = chart.chartArea;
        if (!z) return "transparent";
        const g = chart.ctx.createLinearGradient(0, z.top, 0, z.bottom);
        g.addColorStop(0, "rgba(242,193,78,.38)");
        g.addColorStop(1, "rgba(242,193,78,0)");
        return g;
      },
    }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      events: [], // le doigt est géré plus bas (brancherCourbe)
      layout: { padding: { top: 52, bottom: 8 } }, // place pour la bulle
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      // points placés dans l'ordre : nuits et week-ends sans cotation ne font pas de « trou »
      scales: { x: { type: "category", display: false }, y: { display: false, grace: "4%" } },
    },
    plugins: [reperes],
  });
}

function dessinerCourbe(valeurs) {
  if (!valeurs || valeurs.length < 2) {
    graphique?.destroy();
    graphique = null;
    cleCourbe = "";
    return;
  }
  graphique ??= creerGraphique();
  graphique.data.labels = valeurs.map((_, i) => i);
  graphique.data.datasets[0].data = valeurs;
  graphique.update("none");
  // nouvelle période / pièce / devise : la courbe se « dessine » de gauche à droite
  const cle = etat.periode + etat.piece.id + etat.devise;
  if (cle !== cleCourbe) {
    cleCourbe = cle;
    const c = $("canvas-courbe");
    c.style.animation = "none"; void c.offsetWidth; c.style.animation = "";
  }
}

// Bulle au-dessus du doigt : prix et date du point touché
function placerBulle(pts, valeurPoint) {
  const bulle = $("bulle");
  if (!graphique || !pts || etat.survol === null) { bulle.hidden = true; return; }
  const i = etat.survol;
  $("bulle-prix").textContent = fmt(valeurPoint(pts[i]));
  $("bulle-date").textContent = fmtDate(pts[i].t, etat.periode);
  bulle.hidden = false;
  const x = graphique.scales.x.getPixelForValue(i);
  const demi = bulle.offsetWidth / 2;
  const largeur = $("courbe").clientWidth;
  bulle.style.left = Math.min(largeur - demi, Math.max(demi, x)) + "px";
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
      localStorage.setItem("astuce-vue", "1");
      if (navigator.vibrate && e.pointerType === "touch") navigator.vibrate(1);
      afficher({ instant: true });
    }
  };
  const fin = () => { if (etat.survol === null) return; etat.survol = null; afficher(); };
  zone.addEventListener("pointerdown", (e) => { zone.setPointerCapture(e.pointerId); pointer(e); });
  zone.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) pointer(e); });
  zone.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") fin(); });
  zone.addEventListener("pointercancel", fin);
  zone.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") fin(); });
}

// =====================================================================
//  CHOIX DE LA PIÈCE
// =====================================================================
function choisirPiece(id) {
  const avant = etat.piece.id;
  etat.piece = COINS.find((c) => c.id === id) || etat.piece;
  localStorage.setItem("piece", etat.piece.id);
  if (avant !== etat.piece.id) {
    const d = $("disque");
    d.classList.remove("tourne"); void d.offsetWidth; d.classList.add("tourne"); // la pièce se retourne
  }
  afficher();
}
// Recherche avec Fuse.js : tolère les fautes de frappe (« krugerand »),
// les accents et les majuscules. Le nom compte plus que le reste.
const fuse = new Fuse(COINS, {
  keys: [{ name: "nom", weight: 3 }, { name: "motsCles", weight: 2 }, "pays", "id"],
  threshold: 0.35,
  ignoreLocation: true,
  ignoreDiacritics: true,
});

function afficherListe() {
  const requete = $("recherche").value;
  const trouvees = requete.trim() ? fuse.search(requete.trim()).map((r) => r.item) : COINS;
  const t = taux();
  $("liste-pieces").innerHTML = trouvees.map((c) => `
    <li><button data-id="${c.id}">
      <span class="mini${(c.face || "").length > 4 ? " long" : ""}">${c.face || "OR"}</span>
      <span class="info"><span class="${c.id === etat.piece.id ? "actif" : ""}">${c.nom}</span><br><small>${c.pays}, ${fmtNb(c.orFin, 3)} g d'or pur</small></span>
      <span class="px">${etat.cours && t ? fmt(etat.cours.eurParGramme * t * c.orFin) : ""}</span>
    </button></li>`).join("");
  $("aucun-resultat").hidden = trouvees.length > 0;
  return trouvees;
}

function ouvrirListe(avecClavier = false) {
  $("recherche").value = "";
  afficherListe();
  $("feuille").showModal();
  if (avecClavier) $("recherche").focus();
  else $("recherche").blur();
}

// =====================================================================
//  IDENTIFICATION PAR PHOTO
// =====================================================================
const photos = { avers: null, revers: null };

// Réduit la photo : max 1024 px, ~300 Ko. Envoi rapide, appel à Claude moins cher.
async function reduirePhoto(fichier) {
  const petit = await imageCompression(fichier, {
    maxWidthOrHeight: 1024,
    maxSizeMB: 0.3,
    fileType: "image/jpeg",
    useWebWorker: false,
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
    zone.textContent = "Analyse des photos…";
    $("btn-identifier").disabled = true;
    try {
      const r = await fetch("/api/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(photos),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erreur || "La reconnaissance n'a pas répondu. Réessayez dans un instant.");
      const connue = COINS.find((c) => c.id === d.pieceId);
      zone.innerHTML = `
        <div><b>${echapper(d.nom)}</b></div>
        <div>Année : ${echapper(d.annee ?? "illisible")}. Atelier : ${echapper(d.atelier ?? "illisible")}.</div>
        <div class="note">Confiance : ${echapper(d.confiance)}. ${echapper(d.remarques)}</div>
        ${connue ? `<button class="bouton" id="btn-choisir">Voir la valeur de cette pièce</button>` : `<div class="note">Cette pièce n'est pas encore dans la liste.</div>`}`;
      if (connue) $("btn-choisir").onclick = () => { choisirPiece(connue.id); scrollTo({ top: 0, behavior: "smooth" }); };
    } catch (e) {
      zone.textContent = e.message;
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

  // Devise
  document.querySelectorAll(".devises button").forEach((b) =>
    b.addEventListener("click", () => {
      etat.devise = b.dataset.devise;
      localStorage.setItem("devise", etat.devise);
      afficher();
    }));

  // Périodes
  document.querySelectorAll(".onglets button").forEach((b) =>
    b.addEventListener("click", async () => {
      etat.periode = b.dataset.periode;
      etat.survol = null;
      afficher();
      await chargerHistorique(etat.periode);
      afficher();
    }));

  // Quantité
  const changerQuantite = (d) => {
    etat.quantite = Math.min(999, Math.max(1, etat.quantite + d));
    localStorage.setItem("quantite", etat.quantite);
    afficher();
  };
  $("moins").addEventListener("click", () => changerQuantite(-1));
  $("plus").addEventListener("click", () => changerQuantite(1));

  // Marges
  const majPrimes = () => {
    enregistrerPrimes(etat.piece, { decote: +$("rg-decote").value, prime: +$("rg-prime").value });
    afficher();
  };
  $("rg-decote").addEventListener("input", majPrimes);
  $("rg-prime").addEventListener("input", majPrimes);
  $("btn-reinit").addEventListener("click", () => { localStorage.removeItem("primes-" + etat.piece.id); afficher(); });

  addEventListener("resize", () => afficher({ instant: true }));

  // Rafraîchissement automatique toutes les 60 s, seulement si la page est visible
  rafraichir();
  setInterval(() => { if (document.visibilityState === "visible") rafraichir(); }, RAFRAICHISSEMENT_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") rafraichir(); });
}

demarrer();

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
// Le franc suisse (CHF) flotte : on utilise le taux du jour, et pour la
// courbe le taux de chaque instant (fourni par le serveur).
const DEVISES = {
  EUR: { fmt: new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }) },
  CHF: { fmt: new Intl.NumberFormat("fr-FR", { style: "currency", currency: "CHF" }) },
};

// ---------- État de l'application ----------
const etat = {
  piece: COINS.find((c) => c.id === localStorage.getItem("piece")) || COINS.find((c) => c.id === "napoleon-20f"), // par défaut : Napoléon Coq
  devise: DEVISES[localStorage.getItem("devise")] ? localStorage.getItem("devise") : "EUR",
  collection: JSON.parse(localStorage.getItem("collection") || "[]"), // [{ id, qte, prix, annee }]
  periode: "1d",
  cours: null,        // { eurParGramme, eurParOnce, chfParEur, misAJour, source }
  series: {},         // par période : { points:[{t,v,c}], source } ou { erreur }
  survol: null,       // index du point touché sur la courbe
  projection: null,   // "1w" ou "1m" : zone probable de la semaine / du mois à venir
};

// ---------- Outils ----------
const fmtNb = (n, d = 2) => n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
const estIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const signe = (n) => (n >= 0 ? "+" : "−");
const $ = (id) => document.getElementById(id);
const fmt = (n) => DEVISES[etat.devise].fmt.format(n);
const fmtEur = (n) => DEVISES.EUR.fmt.format(n);

// Combien vaut 1 € dans la devise choisie (pour un point de la courbe ou maintenant)
function taux(point) {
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
// Chaque réponse du serveur est gardée sur l'appareil. Sans réseau, on relit la
// dernière copie en indiquant sa date (« ancien ») : un vieux prix n'est jamais
// présenté comme un prix en direct.
async function lireApi(url) {
  const cle = "copie-" + url;
  try {
    // no-store : sinon le navigateur ressort une vieille réponse sans le dire
    const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout?.(20_000) });
    if (!r.ok) throw new Error();
    const data = await r.json();
    try { localStorage.setItem(cle, JSON.stringify({ t: Date.now(), data })); } catch { /* mémoire pleine : tant pis */ }
    return data;
  } catch {
    const copie = JSON.parse(localStorage.getItem(cle) || "null");
    if (!copie) throw new Error("ni réseau, ni copie");
    return { ...copie.data, ancien: copie.t };
  }
}
const fmtMoment = (t) => new Date(t).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

async function chargerCours() {
  try {
    etat.cours = await lireApi("/api/price");
    if (etat.cours.ancien) throw new Error();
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
    etat.series[periode] = await lireApi("/api/history?periode=" + periode);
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
  return { points: serie.points, source: serie.source, ancien: serie.ancien };
}

// =====================================================================
//  AFFICHAGE
// =====================================================================
function afficher({ instant = false } = {}) {
  const piece = etat.piece;
  const serie = serieAffichee();
  const pts = serie.points;
  const valeurPoint = (p) => p.v * taux(p) * piece.orFin;
  const futur = etat.projection && pts ? calculerProjection(pts, valeurPoint) : null;
  const base = pts ? pts.length - 1 : 0; // index d'« aujourd'hui » sur la courbe
  const fSurvol = futur && etat.survol !== null && etat.survol > base ? futur[etat.survol - base] : null;

  $("nom-piece").textContent = piece.nom;
  $("face").textContent = piece.face || "OR";
  $("disque").classList.toggle("long", (piece.face || "").length > 4);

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

  if (fSurvol) {
    // doigt sur la partie « projection »
    prix = fSurvol.med;
    pastille.className = "pastille neutre";
    pastille.textContent = `entre ${fmt(fSurvol.lo68)} et ${fmt(fSurvol.hi68)}`;
    sousTitre = fmtDate(fSurvol.t, "1m") + ", projection";
  } else if (pts && pts.length >= 2) {
    const i = Math.min(etat.survol ?? base, base);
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
  // Hors ligne : on dit de quand date le prix, au lieu de « depuis hier… »
  const ancien = etat.cours?.ancien;
  if (etat.survol === null && valeurDirecte && (ancien || serie.ancien)) {
    $("phrase").innerHTML = ancien
      ? `Cours en direct injoignable. Dernier prix connu, le ${fmtMoment(ancien)} : votre ${piece.nom} valait environ <b>${fmt(valeurDirecte)}</b> en or.`
      : `Votre ${piece.nom} vaut environ <b>${fmt(valeurDirecte)}</b> en or.`;
    if (serie.ancien) sousTitre += `, au ${fmtMoment(serie.ancien)}`;
  }
  animerNombre($("prix"), prix, instant);
  document.documentElement.style.setProperty("--couleur", hausse ? "var(--hausse)" : "var(--baisse)");
  $("sous-titre").textContent = sousTitre;

  // --- Courbe ---
  dessinerCourbe(pts ? pts.map(valeurPoint) : null, futur);
  placerBulle(pts, valeurPoint, futur);
  document.querySelectorAll(".projection button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.proj === etat.projection));
  const txt = $("projection-texte");
  txt.hidden = !etat.projection;
  if (etat.projection && !instant) {
    const h = HORIZONS[etat.projection];
    const f = futur?.[futur.length - 1];
    const { fiabilite, erreur, ancien } = projectionActuelle() || {};
    const vieux = ancien || serie.ancien;
    txt.innerHTML = erreur ? "Projection indisponible pour le moment. Réessayez dans quelques minutes."
      : !f ? "Calcul de la projection…"
      : `${vieux ? `Projection faite avec les cours du ${fmtMoment(vieux)}. ` : ""}L'or de votre pièce vaudra probablement, ${h.dans}, entre <b>${fmt(f.lo68)}</b> et <b>${fmt(f.hi68)}</b> (2 chances sur 3).
         Presque sûrement entre <b>${fmt(f.lo95)}</b> et <b>${fmt(f.hi95)}</b> (19 chances sur 20).
         <small>Méthode testée sur ${fiabilite.tests} dates passées depuis ${fiabilite.depuis.slice(0, 4)} : l'or a fini dans la zone foncée ${fiabilite.dans68} % du temps,
         dans la zone claire ${fiabilite.dans95} %. Elle indique de combien l'or peut bouger, pas s'il va monter ou baisser : ça, personne ne sait le prévoir.</small>`;
  }
  const msg = $("courbe-message");
  msg.hidden = !!pts;
  msg.textContent = serie.erreur || "Chargement de la courbe…";
  $("astuce").hidden = !pts || etat.survol !== null || !!localStorage.getItem("astuce-vue");

  if (instant) return; // en suivant le doigt, le reste ne change pas

  afficherCollection();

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

  // --- Cours de l'or (bas de page) ---
  if (etat.cours && tauxDirect) {
    $("pied-cours").innerHTML = `Or : <b>${fmt(etat.cours.eurParGramme * tauxDirect)}</b> le gramme, <b>${fmt(etat.cours.eurParOnce * tauxDirect)}</b> l'once.
      Mis à jour ${ancien ? "le " + fmtMoment(etat.cours.misAJour) : "à " + new Date(etat.cours.misAJour).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`;
  }

  // --- Sources ---
  const sourceDevise = etat.devise === "CHF" ? " Franc suisse : taux EUR/CHF Yahoo Finance." : "";
  $("sources").textContent =
    "Cours en direct : " + (etat.cours?.source || "—") + ". Courbe : " + (serie.source || "—") + "." + sourceDevise;
}

// ---------------------------------------------------------------------
//  COURBE (bibliothèque Chart.js)
// ---------------------------------------------------------------------
let graphique = null;
let cleCourbe = "";
// Couleurs lues dans le thème (sombre ou clair) au moment de dessiner
const css = (nom) => getComputedStyle(document.documentElement).getPropertyValue(nom).trim();
const transparence = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

// ---------------------------------------------------------------------
//  PROJECTION : zone où le cours a des chances de se trouver
//  Le calcul est fait par le serveur (lib/projection.js : trois modèles
//  combinés, sur 10 ans de cours). Ici on ne fait que le dessiner.
//  Le centre reste le prix d'aujourd'hui : on ne prétend pas savoir si
//  l'or va monter ou baisser.
// ---------------------------------------------------------------------
const HORIZONS = {
  "1w": { jours: 7, dans: "dans une semaine" },
  "1m": { jours: 30, dans: "dans un mois" },
};
const projections = {}; // réponses du serveur, par horizon + devise
const projectionActuelle = (h = etat.projection) => projections[h + etat.devise];

async function chargerProjection(h) {
  const cle = h + etat.devise, devise = etat.devise;
  if (projections[cle]?.etapes && Date.now() - projections[cle].recu < 3600_000) return;
  try {
    const p = await lireApi(`/api/projection?horizon=${h}&devise=${devise}`);
    projections[cle] = { ...p, recu: p.ancien ? 0 : Date.now() }; // copie : à redemander dès que possible
  } catch {
    projections[cle] ??= { erreur: true };
  }
}

// Transforme les étapes (une par séance) en points à dessiner
function calculerProjection(pts, valeurPoint) {
  const etapes = projectionActuelle()?.etapes;
  if (!etapes) return null;
  const dernier = pts[pts.length - 1];
  const v0 = valeurPoint(dernier);
  const H = etapes.length - 1;
  const n = Math.min(pts.length, 400);
  return Array.from({ length: n + 1 }, (_, k) => {
    const x = (H * k) / n;
    const a = Math.min(Math.floor(x), H - 1);
    // entre deux séances, l'écart grandit comme la racine du temps
    const f = (Math.sqrt(x) - Math.sqrt(a)) / (Math.sqrt(a + 1) - Math.sqrt(a));
    const val = (c) => v0 * (etapes[a][c] + (etapes[a + 1][c] - etapes[a][c]) * f);
    return {
      t: dernier.t + (HORIZONS[etat.projection].jours * 864e5 * k) / n,
      med: v0, lo68: val("lo68"), hi68: val("hi68"), lo95: val("lo95"), hi95: val("hi95"),
    };
  });
}

// Chances (en %) que le cours soit à la fin au-dessus de « facteur » × prix actuel
function chancesAuDessus(projection, facteur) {
  const c = projection?.centiles;
  return c ? 100 - c.filter((x) => x < facteur).length : null;
}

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
    ctx.strokeStyle = transparence(css("--doux"), 0.45);
    ctx.beginPath(); ctx.moveTo(zone.left, y0); ctx.lineTo(zone.right, y0); ctx.stroke();
    // séparation « aujourd'hui » quand la projection est affichée
    if (chart.$base != null) {
      const xb = scales.x.getPixelForValue(chart.$base);
      ctx.strokeStyle = transparence(css("--doux"), 0.6);
      ctx.beginPath(); ctx.moveTo(xb, zone.top - 6); ctx.lineTo(xb, zone.bottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = css("--doux"); ctx.font = "12px Bricolage, system-ui, sans-serif";
      ctx.textAlign = "left"; ctx.fillText("projection", xb + 6, zone.top + 4);
    }
    const i = etat.survol;
    const centre = chart.data.datasets[5].data;
    if (i !== null && (valeurs[i] ?? centre[i]) != null) {
      const x = scales.x.getPixelForValue(i), y = scales.y.getPixelForValue(valeurs[i] ?? centre[i]);
      ctx.setLineDash([]);
      ctx.strokeStyle = transparence(css("--texte"), 0.4);
      ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, zone.bottom); ctx.stroke();
      // halo + point
      ctx.fillStyle = transparence(css("--or"), 0.25);
      ctx.beginPath(); ctx.arc(x, y, 12, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = css("--or"); ctx.strokeStyle = css("--nuit"); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  },
};

const bande = (remplirJusqua, opacite) => ({
  data: [], borderWidth: 0, pointRadius: 0, tension: 0, fill: remplirJusqua,
  backgroundColor: () => transparence(css("--or"), opacite ?? 0),
});

function creerGraphique() {
  return new Chart($("canvas-courbe"), {
    type: "line",
    data: { labels: [], datasets: [{
      data: [],
      borderColor: () => css("--or"),
      borderWidth: 2.5,
      pointRadius: 0,
      tension: 0.25,
      fill: "start",
      backgroundColor: ({ chart }) => {
        const z = chart.chartArea;
        if (!z) return "transparent";
        const g = chart.ctx.createLinearGradient(0, z.top, 0, z.bottom);
        g.addColorStop(0, transparence(css("--or"), 0.38));
        g.addColorStop(1, transparence(css("--or"), 0));
        return g;
      },
    },
    // Projection : zones 19 chances sur 20 (1-2) et 2 chances sur 3 (3-4), centre (5)
    bande(2, 0.13), bande(false), bande(4, 0.24), bande(false),
    { data: [], borderColor: () => css("--or"), borderDash: [5, 5], borderWidth: 1.5, pointRadius: 0, fill: false },
    ] },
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

function dessinerCourbe(valeurs, futur) {
  if (!valeurs || valeurs.length < 2) {
    graphique?.destroy();
    graphique = null;
    cleCourbe = "";
    return;
  }
  graphique ??= creerGraphique();
  const n = valeurs.length + (futur ? futur.length - 1 : 0);
  graphique.data.labels = Array.from({ length: n }, (_, i) => i);
  graphique.data.datasets[0].data = valeurs;
  const avant = Array(valeurs.length - 1).fill(null); // la projection part d'aujourd'hui
  ["hi95", "lo95", "hi68", "lo68", "med"].forEach((cle, j) => {
    graphique.data.datasets[j + 1].data = futur ? avant.concat(futur.map((f) => f[cle])) : [];
  });
  graphique.$base = futur ? valeurs.length - 1 : null;
  graphique.update("none");
  // nouvelle période / pièce / devise / projection : la courbe se « dessine » de gauche à droite
  const cle = etat.periode + etat.piece.id + etat.devise + (futur ? etat.projection : "");
  if (cle !== cleCourbe) {
    cleCourbe = cle;
    const c = $("canvas-courbe");
    c.style.animation = "none"; void c.offsetWidth; c.style.animation = "";
  }
}

// Bulle au-dessus du doigt : prix et date du point touché
function placerBulle(pts, valeurPoint, futur) {
  const bulle = $("bulle");
  if (!graphique || !pts || etat.survol === null) { bulle.hidden = true; return; }
  const i = etat.survol;
  const f = futur && i > pts.length - 1 ? futur[i - (pts.length - 1)] : null;
  if (f) {
    $("bulle-prix").textContent = `${fmt(f.lo68)} à ${fmt(f.hi68)}`;
    $("bulle-date").textContent = fmtDate(f.t, "1m") + " (projection)";
  } else {
    $("bulle-prix").textContent = fmt(valeurPoint(pts[i]));
    $("bulle-date").textContent = fmtDate(pts[i].t, etat.periode);
  }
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
  keys: [{ name: "nom", weight: 3 }, { name: "motsCles", weight: 2 }, "pays", "id", { name: "avers", weight: 0.5 }, { name: "revers", weight: 0.5 }],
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
      majBoutonIdentifier();
    });
  }
  $("btn-guide").addEventListener("click", ouvrirGuide);
  $("btn-identifier").addEventListener("click", async () => {
    if (!iaActive) return ouvrirGuide(); // gratuit : guide de reconnaissance
    const zone = $("resultat-id");
    zone.hidden = false;
    zone.textContent = "Analyse des photos…";
    $("btn-identifier").disabled = true;
    $("photos").classList.add("scan"); // balayage doré pendant l'analyse
    try {
      const r = await fetch("/api/identify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(photos),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erreur || "La reconnaissance n'a pas répondu. Réessayez dans un instant.");
      if (d.pieceId === "pas_une_piece") throw new Error("Ces photos ne semblent pas montrer une pièce. Reprenez-les de plus près, bien à plat.");
      zone.hidden = true;
      ouvrirFiche(d, { avers: $("apercu-avers").src, revers: $("apercu-revers").src });
    } catch (e) {
      zone.textContent = e.message;
    } finally {
      majBoutonIdentifier();
      $("photos").classList.remove("scan");
    }
  });
}
// Photos prises (pour la fiche) : celles qui existent seulement
const photosPrises = () => ({
  avers: $("apercu-avers").hidden ? null : $("apercu-avers").src,
  revers: $("apercu-revers").hidden ? null : $("apercu-revers").src,
});

// Reconnaissance automatique par Claude : seulement si une clé est configurée
// sur le serveur (payant). Sinon, le guide gratuit est utilisé.
let iaActive = false;
async function verifierIA() {
  try {
    const r = await fetch("/api/identify");
    iaActive = r.ok && (await r.json()).active === true;
  } catch { iaActive = false; }
  $("btn-guide").hidden = !iaActive;
  majBoutonIdentifier();
}
function majBoutonIdentifier() {
  const b = $("btn-identifier");
  b.textContent = iaActive ? "Reconnaître automatiquement" : "Trouver ma pièce";
  b.disabled = iaActive && !(photos.avers && photos.revers);
}

// ---------------------------------------------------------------------
//  GUIDE DE RECONNAISSANCE (gratuit) : taille, pays, motif gravé
// ---------------------------------------------------------------------
const TAILLES = [
  { nom: "Moins de 20 mm", min: 0, max: 20 },
  { nom: "20 à 23 mm", min: 20, max: 23.5 },
  { nom: "24 à 30 mm", min: 23.5, max: 30.5 },
  { nom: "Plus de 30 mm", min: 30.5, max: 99 },
];
const PAYS = [...new Set(COINS.map((c) => c.pays))];
const filtre = { taille: null, pays: null };
const fuseMotifs = new Fuse(COINS, {
  keys: [{ name: "nom", weight: 2 }, "motsCles", "avers", "revers", "pays"],
  threshold: 0.35, ignoreLocation: true, ignoreDiacritics: true,
});

function puces(zone, valeurs, cle) {
  zone.innerHTML = valeurs.map((v, i) => `<button type="button" data-i="${i}" aria-pressed="${filtre[cle] === i}">${echapper(v)}</button>`).join("");
}
function afficherGuide() {
  puces($("puces-taille"), TAILLES.map((t) => t.nom), "taille");
  puces($("puces-pays"), PAYS, "pays");
  const motif = $("guide-motif").value.trim();
  // mot court (« coq ») : recherche exacte ; mot long : tolère les fautes de frappe
  const sansAccent = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let liste = !motif ? COINS
    : motif.length <= 4 ? COINS.filter((c) => sansAccent([c.nom, c.motsCles, c.avers, c.revers, c.pays].join(" ")).includes(sansAccent(motif)))
    : fuseMotifs.search(motif).map((r) => r.item);
  if (filtre.taille !== null) { const t = TAILLES[filtre.taille]; liste = liste.filter((c) => c.diametre >= t.min && c.diametre < t.max); }
  if (filtre.pays !== null) liste = liste.filter((c) => c.pays === PAYS[filtre.pays]);
  $("guide-nb").textContent = liste.length
    ? `${liste.length} pièce${liste.length > 1 ? "s" : ""} possible${liste.length > 1 ? "s" : ""}. Comparez les motifs avec votre pièce.`
    : "Aucune pièce ne correspond. Retirez un critère.";
  $("guide-liste").innerHTML = liste.map((c) => `
    <li><button data-id="${c.id}">
      <span class="mini">${echapper(c.face)}</span>
      <span><b>${echapper(c.nom)}</b><small>${fmtNb(c.diametre, 1)} mm, ${echapper(c.pays)}, ${echapper(c.annees)}</small>
        <small>Face : ${echapper(c.avers)}. Pile : ${echapper(c.revers)}.</small></span>
    </button></li>`).join("");
}
function ouvrirGuide() {
  const ph = photosPrises();
  $("guide-photos").innerHTML = [ph.avers, ph.revers].filter(Boolean).map((src) => `<img src="${src}" alt="Votre photo">`).join("");
  afficherGuide();
  $("guide").showModal();
  $("guide").scrollTop = 0;
}

const echapper = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// =====================================================================
//  MA COLLECTION (enregistrée sur cet appareil uniquement)
//  Montants en euros : la fiscalité calculée est la fiscalité française.
// =====================================================================
const TAXE_FORFAITAIRE = 0.115; // 11 % + 0,5 % de CRDS, sur le prix de vente
const TAUX_PLUS_VALUE = 0.362;  // 19 % d'impôt + 17,2 % de prélèvements sociaux

// Impôt à la revente pour une ligne de la collection.
// Régime des plus-values : seulement si on connaît le prix et l'année d'achat
// (factures à l'appui) ; abattement de 5 % par année au-delà de la 2e,
// exonération totale après 22 ans.
function impots(vente, ligne) {
  const forfait = vente * TAXE_FORFAITAIRE;
  if (!ligne.prix || !ligne.annee) return { forfait, plusValue: forfait, justifiable: false };
  const achat = ligne.prix * ligne.qte;
  const ans = new Date().getFullYear() - ligne.annee;
  const abattement = Math.min(1, Math.max(0, ans - 2) * 0.05);
  const gain = vente - achat;
  return { forfait, plusValue: gain > 0 ? gain * (1 - abattement) * TAUX_PLUS_VALUE : 0, justifiable: true };
}

function enregistrerCollection() {
  localStorage.setItem("collection", JSON.stringify(etat.collection));
}

// ---------- Sauvegarde de la collection dans un fichier ----------
const ANNEE_MIN = 1900;

function messageCollection(texte) {
  $("collection-message").textContent = texte;
  $("collection-message").hidden = !texte;
}

async function sauvegarderCollection() {
  const jour = new Date().toLocaleDateString("sv-SE"); // aaaa-mm-jj
  const contenu = JSON.stringify({ format: "or-en-direct", version: 1, date: new Date().toISOString(), collection: etat.collection }, null, 2);
  const fichier = new File([contenu], `ma-collection-or-${jour}.json`, { type: "application/json" });
  // iPhone / iPad : menu Partager (« Enregistrer dans Fichiers », Mail…)
  if (estIOS && navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
      return messageCollection("Fichier créé. Gardez-le en lieu sûr : il contient toutes vos pièces.");
    } catch (e) {
      if (e.name === "AbortError") return; // partage annulé
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(fichier);
  a.download = fichier.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  messageCollection(`Fichier « ${fichier.name} » téléchargé. Gardez-le en lieu sûr : il contient toutes vos pièces.`);
}

// Relit un fichier de sauvegarde. Tout est vérifié : le fichier a pu être
// modifié ou ne pas venir du site.
function lireSauvegarde(texte) {
  let data;
  try { data = JSON.parse(texte); } catch { data = null; }
  if (data?.format !== "or-en-direct" || !Array.isArray(data.collection)) throw new Error("Ce fichier n'est pas une sauvegarde de votre collection.");
  if (data.version !== 1) throw new Error("Cette sauvegarde vient d'une version plus récente du site. Rechargez la page et réessayez.");
  const cetteAnnee = new Date().getFullYear();
  const lignes = data.collection.slice(0, 2000).map((l) => {
    const qte = Number(l?.qte), prix = Number(l?.prix), annee = Number(l?.annee);
    if (!COINS.some((c) => c.id === l?.id) || !Number.isInteger(qte) || qte < 1 || qte > 9999) return null;
    return {
      id: l.id, qte,
      prix: prix > 0 && prix < 1e8 ? prix : null,
      annee: Number.isInteger(annee) && annee >= ANNEE_MIN && annee <= cetteAnnee ? annee : null,
    };
  });
  const valides = lignes.filter(Boolean);
  if (!valides.length) throw new Error("Cette sauvegarde ne contient aucune pièce lisible.");
  return { lignes: valides, ignorees: data.collection.length - valides.length };
}

const compter = (lignes) => { const n = lignes.reduce((a, l) => a + l.qte, 0); return `${n} pièce${n > 1 ? "s" : ""}`; };

let sauvegardeLue = null; // en attente de votre choix : remplacer ou ajouter
async function ouvrirSauvegarde(fichier) {
  messageCollection("");
  try {
    if (fichier.size > 1e6) throw new Error("Ce fichier est trop gros pour être une sauvegarde de votre collection.");
    sauvegardeLue = lireSauvegarde(await fichier.text());
  } catch (e) {
    return messageCollection(e.name === "Error" ? e.message : "Impossible de lire ce fichier.");
  }
  if (!etat.collection.length) return restaurer(false);
  $("restaurer-texte").textContent = `La sauvegarde contient ${compter(sauvegardeLue.lignes)}. Votre collection actuelle en contient ${compter(etat.collection)}.`;
  $("restaurer").showModal();
}

function restaurer(garderActuelles) {
  const { lignes, ignorees } = sauvegardeLue;
  etat.collection = garderActuelles ? [...etat.collection, ...lignes] : lignes;
  enregistrerCollection();
  afficher();
  messageCollection(`${garderActuelles ? "Ajouté à votre collection" : "Collection restaurée"} : ${compter(lignes)}.` +
    (ignorees ? ` Lignes illisibles ignorées : ${ignorees}.` : ""));
}

function afficherCollection() {
  $("btn-sauvegarder").hidden = !etat.collection.length;
  const lignes = etat.collection.map((l, i) => ({ ...l, i, piece: COINS.find((c) => c.id === l.id) })).filter((l) => l.piece);
  $("collection-vide").hidden = lignes.length > 0;
  $("collection-total").hidden = !lignes.length;
  $("fisc").hidden = !lignes.length || !etat.cours;
  const nbPieces = lignes.reduce((a, l) => a + l.qte, 0);
  $("collection-nb").textContent = lignes.length ? `${nbPieces} pièce${nbPieces > 1 ? "s" : ""}` : "";
  if (!lignes.length) { $("liste-collection").innerHTML = ""; $("collection-pv").textContent = ""; return; }
  const g = etat.cours?.eurParGramme;

  let total = 0, totalVente = 0, totalAchat = 0, venteAvecAchat = 0, forfait = 0, plusValue = 0, tousJustifiables = true;
  $("liste-collection").innerHTML = lignes.map((l) => {
    const metal = g ? g * l.piece.orFin * l.qte : null;
    const vente = metal != null ? metal * (1 - primes(l.piece).decote / 100) : null; // ce qu'un négociant en donnerait
    let pv = "";
    if (metal != null) {
      total += metal; totalVente += vente;
      const imp = impots(vente, l);
      forfait += imp.forfait; plusValue += imp.plusValue;
      if (!imp.justifiable) tousJustifiables = false;
      if (l.prix) {
        const gain = vente - l.prix * l.qte;
        totalAchat += l.prix * l.qte; venteAvecAchat += vente;
        pv = `<small class="${gain >= 0 ? "hausse" : "baisse"}">${gain >= 0 ? "▲ +" : "▼ −"}${fmtEur(Math.abs(gain))}</small>`;
      }
    }
    return `<li>
      <span class="mini">${echapper(l.piece.face)}</span>
      <span>${echapper(l.piece.nom)}<small>× ${l.qte}${l.annee ? ", achat " + l.annee : ""}${l.prix ? ", " + fmtEur(l.prix) + " pièce" : ""}</small>
        <button class="suppr" data-i="${l.i}">Retirer</button></span>
      <span class="droite">${metal != null ? fmtEur(metal) : "—"}${pv}</span>
    </li>`;
  }).join("");

  animerNombreEur($("collection-total"), g ? total : null);
  if (totalAchat) {
    const gain = venteAvecAchat - totalAchat;
    const pct = (gain / totalAchat) * 100;
    $("collection-pv").innerHTML = `<span class="${gain >= 0 ? "hausse" : "baisse"}">${gain >= 0 ? "▲ +" : "▼ −"}${fmtEur(Math.abs(gain))} (${signe(gain)}${fmtNb(Math.abs(pct), 1)} %)</span>
      <span class="note">de plus-value si vous revendez à un négociant</span>`;
  } else {
    $("collection-pv").innerHTML = `<span class="note">Valeur de l'or contenu. Indiquez vos prix d'achat pour voir votre plus-value.</span>`;
  }

  // Impôt si vous revendiez tout aujourd'hui
  if (g) {
    const deuxRegimes = tousJustifiables || plusValue < forfait;
    const meilleur = !deuxRegimes ? "" : plusValue < forfait ? "pv" : "forfait";
    $("fisc").innerHTML = `
      <div class="fisc-ligne"><span>Revente estimée chez un négociant</span><span>${fmtEur(totalVente)}</span></div>
      <div class="fisc-ligne ${meilleur === "forfait" ? "meilleur" : ""}"><span>Taxe forfaitaire 11,5 %</span><span>− ${fmtEur(forfait)}</span></div>
      ${deuxRegimes ? `<div class="fisc-ligne ${meilleur === "pv" ? "meilleur" : ""}"><span>Ou régime des plus-values${tousJustifiables ? "" : " (lignes sans facture : forfait)"}</span><span>− ${fmtEur(plusValue)}</span></div>` : ""}
      <div class="fisc-ligne"><span><b>Il vous resterait environ</b></span><span><b>${fmtEur(totalVente - Math.min(forfait, plusValue))}</b></span></div>
      <p class="note">Fiscalité française simplifiée. Le régime des plus-values exige une facture d'achat : abattement de 5 % par an après 2 ans, exonération après 22 ans.</p>`;
  }
}
// même défilement que les autres prix, mais toujours en euros
function animerNombreEur(el, cible) {
  const garde = etat.devise;
  etat.devise = "EUR";
  animerNombre(el, cible, true);
  etat.devise = garde;
}

function ouvrirAjout(idParDefaut) {
  $("aj-piece").innerHTML = COINS.map((c) => `<option value="${c.id}">${echapper(c.nom)}</option>`).join("");
  $("aj-piece").value = idParDefaut || etat.piece.id;
  $("aj-qte").value = 1; $("aj-prix").value = ""; $("aj-annee").value = "";
  $("aj-annee").max = new Date().getFullYear();
  $("ajout").showModal();
}

// =====================================================================
//  THÈME CLAIR / SOMBRE
// =====================================================================
const ICONES = {
  lune: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  soleil: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
};
function appliquerTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const clair = theme === "clair";
  $("icone-theme").innerHTML = clair ? ICONES.lune : ICONES.soleil;
  $("btn-theme").setAttribute("aria-label", clair ? "Passer en mode sombre" : "Passer en mode clair");
  document.querySelector('meta[name="theme-color"]').content = css("--nuit");
  graphique?.update("none"); // la courbe reprend les couleurs du thème
}

// =====================================================================
//  FICHE D'UNE PIÈCE : pièce qui tourne, infos, niveau du prix et chances de rentabilité
//  « id » : une pièce du catalogue, OU le résultat de la reconnaissance
//  photo ({ pieceId, nom, annee, atelier, etat, confiance, … }).
// =====================================================================
let pieceFiche = null;

function ouvrirFiche(source, photosFiche = null) {
  const connue = COINS.find((c) => c.id === (source.pieceId ?? source.id));
  const reco = source.pieceId ? source : null; // résultat photo ?
  // Pièce hors catalogue : on n'a que le poids d'or pur donné par Claude (à vérifier)
  const piece = connue || (reco?.orFinGrammes
    ? { nom: reco.nom, pays: reco.pays, orFin: reco.orFinGrammes, decote: 4, prime: 10, face: "?", estimee: true }
    : { nom: reco?.nom || "Pièce inconnue", pays: reco?.pays, face: "?" });
  pieceFiche = connue || null;

  // --- Les deux côtés : vos photos, sinon un dessin ---
  const dessin = (gros, petit) => `<span><span class="gros">${echapper(gros)}</span><small>${echapper(petit || "")}</small></span>`;
  $("cote-avant").innerHTML = photosFiche?.avers ? `<img src="${photosFiche.avers}" alt="Côté face de votre pièce">` : dessin(piece.face || "OR", piece.avers);
  $("cote-arriere").innerHTML = photosFiche?.revers ? `<img src="${photosFiche.revers}" alt="Côté pile de votre pièce">` : dessin(piece.pays || "", piece.revers);
  $("piece3d").classList.remove("retournee");

  // --- Titre ---
  $("fiche-nom").textContent = reco ? reco.nom : piece.nom;
  $("fiche-sous").textContent = reco
    ? `Reconnue par photo, confiance ${reco.confiance}.${reco.remarques ? " " + reco.remarques : ""}`
    : `${piece.pays}${piece.annees ? ", " + piece.annees : ""}`;

  // --- Infos ---
  const lignes = [];
  if (reco?.annee) lignes.push(["Année", reco.annee]);
  if (reco?.atelier) lignes.push(["Atelier", reco.atelier]);
  if (reco?.etat) lignes.push(["État apparent", reco.etat]);
  if (connue) {
    lignes.push(["Pays", connue.pays], ["Années de frappe", connue.annees],
      ["Poids total", fmtNb(connue.poids, 2) + " g"], ["Pureté", fmtNb(connue.titre / 10, 1) + " %"],
      ["Or pur", fmtNb(connue.orFin, 3) + " g"], ["Diamètre", fmtNb(connue.diametre, 1) + " mm"]);
  } else if (piece.orFin) {
    lignes.push(["Or pur (selon Claude, à vérifier)", fmtNb(piece.orFin, 3) + " g"]);
  }
  const t = taux();
  const metal = piece.orFin && etat.cours && t ? etat.cours.eurParGramme * t * piece.orFin : null;
  if (metal) {
    const p = connue ? primes(connue) : piece;
    lignes.push(["Un négociant vous l'achète", "≈ " + fmt(metal * (1 - p.decote / 100))],
      ["Un négociant vous la vend", "≈ " + fmt(metal * (1 + p.prime / 100))]);
  }
  $("fiche-infos").innerHTML = lignes.map(([a, b]) => `<dt>${echapper(a)}</dt><dd>${echapper(b)}</dd>`).join("");
  $("fiche-infos").hidden = !lignes.length;

  // --- Valeur (elle « compte » depuis zéro) ---
  const el = $("fiche-valeur");
  el._val = null;
  if (metal) { el.textContent = fmt(0); el._val = 0; setTimeout(() => animerNombre(el, metal), 1100); }
  else el.textContent = piece.estimee === undefined && !connue ? "Pièce hors catalogue" : "—";

  $("fiche-suivre").hidden = !connue;
  $("fiche-ajouter").hidden = !connue;
  $("fiche").showModal();
  $("fiche").scrollTop = 0;
  afficherVerdict(piece);
}

// Prix haut ou bas, et chances d'être rentable. On ne dit PAS « achetez » ou
// « vendez » : testé sur 10 ans, un prix bas n'annonçait pas une hausse, ni
// un prix haut une baisse. On compare le cours d'aujourd'hui à celui de la
// dernière année (vraies données). Ce n'est PAS une prédiction.
async function afficherVerdict(piece) {
  const zone = $("fiche-verdict");
  if (!piece.orFin) { zone.innerHTML = `<h3 class="ton-neutre">Valeur inconnue</h3><p>Cette pièce n'est pas dans le catalogue et son poids d'or n'a pas pu être estimé. Montrez-la à un négociant.</p>`; return; }
  zone.innerHTML = `<p>Comparaison avec la dernière année…</p>`;
  await Promise.all([etat.series["1y"]?.points ? null : chargerHistorique("1y"), chargerProjection("1m")]);
  const pts = etat.series["1y"]?.points;
  if (!pts || pts.length < 30) { zone.innerHTML = `<h3 class="ton-neutre">Avis indisponible</h3><p>Historique sur 1 an indisponible pour le moment.</p>`; return; }

  const v = pts.map((p) => p.v);
  const actuel = v[v.length - 1];
  const min = Math.min(...v), max = Math.max(...v);
  const moyenne = v.reduce((a, b) => a + b, 0) / v.length;
  const position = (actuel - min) / (max - min); // 0 = plus bas de l'année, 1 = plus haut
  const ecart = (actuel / moyenne - 1) * 100;
  const p = pieceFiche ? primes(pieceFiche) : piece;
  // Combien l'or doit monter pour qu'un achat d'aujourd'hui soit rentable à la revente
  const seuil = ((1 + p.prime / 100) / (1 - p.decote / 100) - 1) * 100;
  // Si vous l'aviez achetée il y a un an chez un négociant et la revendiez aujourd'hui
  const valeur = (pt) => pt.v * (etat.devise === "CHF" ? (pt.c || etat.cours?.chfParEur || 1) : 1) * piece.orFin;
  const achatIlYaUnAn = valeur(pts[0]) * (1 + p.prime / 100);
  const reventeAujourdhui = valeur(pts[pts.length - 1]) * (1 - p.decote / 100);
  const gain = reventeAujourdhui - achatIlYaUnAn;

  const parRapport = `${fmtNb(Math.abs(ecart), 1)} % ${ecart >= 0 ? "au-dessus" : "en dessous"} de sa moyenne sur un an`;
  const titre = position >= 0.75 ? "Prix haut pour l'année" : position <= 0.3 ? "Prix bas pour l'année" : "Prix moyen pour l'année";
  const chances = chancesAuDessus(projectionActuelle("1m"), 1 + seuil / 100);
  const chancesTxt = chances == null ? "" : chances < 1 ? "moins de 1 chance sur 100" : `environ ${chances} chance${chances > 1 ? "s" : ""} sur 100`;
  zone.innerHTML = `
    <h3 class="ton-neutre">${titre}</h3>
    <p>L'or est <b>${parRapport}</b>.</p>
    <div class="fourchette" aria-label="Position du cours dans sa fourchette sur un an">
      <div class="fourchette-barre"><span id="fourchette-point" style="left: 0%"></span></div>
      <div class="fourchette-legende"><span>Plus bas sur 1 an</span><span>Plus haut</span></div>
    </div>
    <p>Achetée il y a un an chez un négociant (≈ ${fmt(achatIlYaUnAn)}) et revendue aujourd'hui (≈ ${fmt(reventeAujourdhui)}) :
      <b>${gain >= 0 ? "gain" : "perte"} de ${fmt(Math.abs(gain))}</b>.</p>
    <p><b>Si vous achetez maintenant</b>, l'or doit monter d'environ <b>${fmtNb(seuil, 1)} %</b> pour couvrir les marges du négociant${chancesTxt ? ` : <b>${chancesTxt}</b> d'y arriver en un mois` : ""}. L'or se garde plutôt des années.</p>
    <p><b>Si vous vendez maintenant</b>, un négociant vous en donnerait environ <b>${fmt(reventeAujourdhui)}</b>.</p>
    ${etat.series["1y"].ancien ? `<p><b>Calculé avec les cours du ${fmtMoment(etat.series["1y"].ancien)}</b>, faute de connexion.</p>` : ""}
    <p class="note">Un prix bas ne veut pas dire que l'or va remonter, ni un prix haut qu'il va baisser. ${piece.estimee ? " Poids d'or estimé par Claude, à vérifier." : ""}</p>`;
  requestAnimationFrame(() => setTimeout(() => { const pt = $("fourchette-point"); if (pt) pt.style.left = position * 100 + "%"; }, 50));
}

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
  $("btn-fiche").addEventListener("click", () => ouvrirFiche(etat.piece));
  $("piece3d").addEventListener("click", () => $("piece3d").classList.toggle("retournee"));
  $("fiche-suivre").addEventListener("click", () => {
    if (pieceFiche) choisirPiece(pieceFiche.id);
    $("fiche").close();
    scrollTo({ top: 0, behavior: "smooth" });
  });
  $("fiche").addEventListener("click", (e) => { if (e.target.id === "fiche") e.target.close(); });
  $("fiche-ajouter").addEventListener("click", () => { $("fiche").close(); if (pieceFiche) ouvrirAjout(pieceFiche.id); });
  $("nb-modeles").textContent = COINS.length + " modèles au catalogue.";
  verifierIA();
  // Guide : puces (on retouche une puce pour la désactiver), motif, choix d'une pièce
  for (const [zone, cle] of [["puces-taille", "taille"], ["puces-pays", "pays"]]) {
    $(zone).addEventListener("click", (e) => {
      const b = e.target.closest("button[data-i]");
      if (!b) return;
      filtre[cle] = filtre[cle] === +b.dataset.i ? null : +b.dataset.i;
      afficherGuide();
    });
  }
  $("guide-motif").addEventListener("input", afficherGuide);
  $("guide").addEventListener("click", (e) => { if (e.target.id === "guide") e.target.close(); });
  $("guide-liste").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b) return;
    $("guide").close();
    const ph = photosPrises();
    ouvrirFiche(COINS.find((c) => c.id === b.dataset.id), ph.avers || ph.revers ? ph : null);
  });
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
    b.addEventListener("click", async () => {
      etat.devise = b.dataset.devise;
      localStorage.setItem("devise", etat.devise);
      afficher();
      if (etat.projection) { await chargerProjection(etat.projection); afficher(); }
    }));

  // Projection : semaine ou mois à venir (on retouche le bouton pour l'enlever)
  document.querySelectorAll(".projection button").forEach((b) =>
    b.addEventListener("click", async () => {
      etat.projection = etat.projection === b.dataset.proj ? null : b.dataset.proj;
      etat.survol = null;
      if (etat.projection) etat.periode = etat.projection; // 1 semaine passée + 1 semaine à venir, etc.
      afficher();
      await Promise.all([
        etat.series[etat.periode]?.points ? null : chargerHistorique(etat.periode),
        etat.projection && chargerProjection(etat.projection),
      ]);
      afficher();
    }));

  // Périodes
  document.querySelectorAll(".onglets button").forEach((b) =>
    b.addEventListener("click", async () => {
      etat.periode = b.dataset.periode;
      if (etat.projection !== etat.periode) etat.projection = null;
      etat.survol = null;
      afficher();
      await chargerHistorique(etat.periode);
      afficher();
    }));

  // Thème
  appliquerTheme(document.documentElement.dataset.theme);
  $("btn-theme").addEventListener("click", () => {
    const t = document.documentElement.dataset.theme === "clair" ? "sombre" : "clair";
    localStorage.setItem("theme", t);
    appliquerTheme(t);
  });

  // Collection
  $("btn-ajouter").addEventListener("click", () => ouvrirAjout());
  $("form-ajout").addEventListener("submit", () => {
    const ligne = {
      id: $("aj-piece").value,
      qte: Math.max(1, Math.round(+$("aj-qte").value || 1)),
      prix: +$("aj-prix").value || null,
      annee: +$("aj-annee").value || null,
    };
    etat.collection.push(ligne);
    enregistrerCollection();
    afficher();
  });
  $("liste-collection").addEventListener("click", (e) => {
    const b = e.target.closest(".suppr");
    if (!b) return;
    etat.collection.splice(+b.dataset.i, 1);
    enregistrerCollection();
    afficher();
  });

  $("btn-sauvegarder").addEventListener("click", sauvegarderCollection);
  $("btn-restaurer").addEventListener("click", () => $("fichier-sauvegarde").click());
  $("fichier-sauvegarde").addEventListener("change", (e) => {
    const [f] = e.target.files;
    if (f) ouvrirSauvegarde(f);
    e.target.value = ""; // permet de rechoisir le même fichier
  });
  $("btn-remplacer").addEventListener("click", () => { $("restaurer").close(); restaurer(false); });
  $("btn-completer").addEventListener("click", () => { $("restaurer").close(); restaurer(true); });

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
  // Sans connexion : on réessaie toutes les 15 s, et dès que le réseau revient
  setInterval(() => { if (document.visibilityState === "visible" && (!etat.cours || etat.cours.ancien)) rafraichir(); }, 15_000);
  addEventListener("online", rafraichir);
  addEventListener("offline", rafraichir);
  brancherInstallation();
}

// =====================================================================
//  APPLI INSTALLABLE ET HORS LIGNE (Workbox)
//  Workbox fabrique sw.js pendant la construction du site (scripts/vendor.mjs).
//  Ce fichier garde la page sur le téléphone, pour l'ouvrir sans réseau.
// =====================================================================
function brancherInstallation() {
  // Pas sur http://localhost : en modifiant le code, vous verriez l'ancienne version.
  // Pour essayer le mode hors ligne en local : http://127.0.0.1:3000
  if ("serviceWorker" in navigator && location.hostname !== "localhost") {
    const dejaInstalle = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (dejaInstalle) $("nouvelle-version").hidden = false; // une mise à jour vient d'arriver
    });
    navigator.serviceWorker.register("/sw.js").then((reg) => {
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch((e) => console.warn("Mode hors ligne indisponible :", e));
  }
  $("btn-maj").addEventListener("click", () => location.reload());

  // Bouton « Installer » : Android et ordinateur le proposent eux-mêmes ;
  // sur iPhone il n'existe pas de bouton, on explique comment faire.
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) return;
  if (estIOS) { $("installer").hidden = false; $("installer-ios").hidden = false; return; }
  let invitation = null;
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    invitation = e;
    $("installer").hidden = $("btn-installer").hidden = false;
  });
  $("btn-installer").addEventListener("click", async () => {
    await invitation?.prompt();
    invitation = null; // une invitation ne sert qu'une fois
    $("installer").hidden = true;
  });
  addEventListener("appinstalled", () => { $("installer").hidden = true; });
}

demarrer();

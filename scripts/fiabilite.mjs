// Mesure la fiabilité de la projection sur le passé, puis écrit le résultat
// dans lib/fiabilite.js (affiché sur le site).   npm run fiabilite
//
// Toutes les 5 séances, on se replace dans le passé : le modèle ne voit que
// les cours connus à cette date, puis on regarde où l'or a vraiment fini.
import { writeFileSync } from "node:fs";
import { seriesLongues } from "../lib/gold.js";
import { modele, variations, reglerGarch, HORIZONS } from "../lib/projection.js";

const serie = (await seriesLongues()).slice(0, -1); // sans la séance en cours
const jour = (t) => new Date(t).toISOString().slice(0, 10);
const resultat = {};
for (const devise of ["EUR", "CHF"]) {
  const r = variations(serie.map((p) => p[devise]));
  resultat[devise] = {};
  for (const [horizon, H] of Object.entries(HORIZONS)) {
    let n = 0, dans68 = 0, dans95 = 0, garch;
    for (let i = 1000; i + H <= r.length; i += 5) {
      const connu = r.slice(0, i);
      if (n % 4 === 0) garch = reglerGarch(connu.slice(-1500));
      const [q] = modele(connu, H, { garch, nb: 1000, seances: [H] });
      const reel = r.slice(i, i + H).reduce((a, b) => a + b, 0);
      dans68 += reel >= q(0.16) && reel <= q(0.84);
      dans95 += reel >= q(0.025) && reel <= q(0.975);
      n++;
    }
    resultat[devise][horizon] = { tests: n, depuis: jour(serie[1000].t), dans68: Math.round((dans68 / n) * 100), dans95: Math.round((dans95 / n) * 100) };
  }
}
writeFileSync(new URL("../lib/fiabilite.js", import.meta.url),
  `// Écrit par scripts/fiabilite.mjs (npm run fiabilite), ne pas modifier à la main.\n// Mesuré le ${jour(Date.now())}.\nexport default ${JSON.stringify(resultat, null, 2)};\n`);
console.log(JSON.stringify(resultat, null, 1));

// Copie les bibliothèques du navigateur de node_modules vers public/vendor.
// À relancer après une mise à jour :  npm run vendor
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/vendor", { recursive: true });
const fichiers = {
  "chart.js/dist/chart.umd.min.js": "chart.umd.min.js",                        // courbe
  "fuse.js/dist/fuse.min.mjs": "fuse.min.mjs",                                  // recherche tolérante
  "browser-image-compression/dist/browser-image-compression.mjs": "image-compression.mjs", // photos
  "@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2": "bricolage.woff2", // police
};
for (const [src, dst] of Object.entries(fichiers)) {
  copyFileSync("node_modules/" + src, "public/vendor/" + dst);
  console.log("copié :", dst);
}

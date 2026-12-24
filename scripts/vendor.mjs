// Copie les bibliothèques du navigateur de node_modules vers public/vendor.
// À relancer après une mise à jour :  npm run vendor
// Fabrique aussi public/sw.js avec Workbox (site utilisable sans réseau).
import { copyFileSync, mkdirSync } from "node:fs";
import { generateSW } from "workbox-build";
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

// Workbox : garde la page et ses fichiers sur le téléphone. Les prix (/api/…)
// n'y sont PAS : app.js s'en occupe, pour pouvoir afficher leur date.
const { count, size, warnings } = await generateSW({
  globDirectory: "public",
  globPatterns: ["index.html", "*.js", "style.css", "manifest.webmanifest", "vendor/*"],
  globIgnores: ["sw.js"],
  swDest: "public/sw.js",
  inlineWorkboxRuntime: true, // un seul fichier
  sourcemap: false,
  skipWaiting: true,          // une mise à jour s'installe tout de suite…
  clientsClaim: true,         // … et la page propose de se recharger
  cleanupOutdatedCaches: true,
});
warnings.forEach((w) => console.warn(w));
console.log(`sw.js : ${count} fichiers gardés hors ligne (${Math.round(size / 1024)} Ko)`);

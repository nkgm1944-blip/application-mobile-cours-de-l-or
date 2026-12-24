// Serveur de test local (facultatif) : node dev-server.js  puis http://localhost:3000
// Il imite Vercel : fichiers de /public + fonctions de /api.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      const nom = path.basename(url.pathname);
      const { default: handler } = await import(`./api/${nom}.js`);
      return await handler(req, res);
    }
    const fichier = path.join("public", url.pathname === "/" ? "index.html" : path.normalize(url.pathname));
    const contenu = await readFile(fichier);
    res.setHeader("Content-Type", TYPES[path.extname(fichier)] || "application/octet-stream");
    res.end(contenu);
  } catch {
    res.statusCode = 404;
    res.end("Introuvable");
  }
}).listen(3000, () => console.log("http://localhost:3000"));

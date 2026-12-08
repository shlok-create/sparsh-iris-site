import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const siteFiles = [
  "index.html",
  "citizen-portal.html",
  "business-desk.html",
  "io-cards-demo.html",
  "io-cards-card-removal-simulation.html",
  "portal-auth.css",
  "portal-auth.js"
];

await mkdir("dist", { recursive: true });
await Promise.all(siteFiles.map(file => copyFile(file, join("dist", file))));

// Copies maplibre-gl's web worker into public/ so the web build can load it.
// (Metro can't bundle it as a separate worker file.) Runs on every npm install.
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs');
const dest = path.join(__dirname, '..', 'public', 'maplibre-gl-worker.mjs');

if (!fs.existsSync(src)) {
  console.warn('maplibre-gl not installed yet; skipping worker copy.');
  process.exit(0);
}

fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(src, dest);
console.log('Copied maplibre-gl worker to public/.');

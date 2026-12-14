// Render a still of a GLB with the same model-viewer build the site ships.
//
//   node render-poster.mjs <model.glb> <out.jpg> [--orbit "35deg 62deg auto"]
//        [--fov 28deg] [--target "auto auto auto"] [--width 1600] [--height 1000]
//        [--exposure 1] [--shadow 0.6] [--bg #ffffff] [--tone neutral|aces|agx] [--env neutral|legacy]
//
// Paths are relative to the repository root. Needs Playwright with Chromium.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const args = {
  orbit: "35deg 62deg auto", fov: "28deg", target: "auto auto auto",
  width: "1600", height: "1000", exposure: "1", shadow: "0.6", bg: "#ffffff", tone: "neutral", env: "neutral",
};
const pos = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) args[argv[i].slice(2)] = argv[++i];
  else pos.push(argv[i]);
}
if (pos.length !== 2) {
  console.error('usage: node render-poster.mjs <model.glb> <out.jpg> [--orbit "35deg 62deg auto"]');
  process.exit(1);
}
const [modelPath, outPath] = pos;
const W = Number(args.width), H = Number(args.height);

const TYPES = { ".js": "text/javascript", ".glb": "model/gltf-binary", ".html": "text/html" };
const page = `<!doctype html><meta charset="utf-8">
<style>html,body{margin:0;background:${args.bg}}model-viewer{width:${W}px;height:${H}px;background:${args.bg};--poster-color:transparent;--progress-bar-height:0px}</style>
<script type="module" src="/vendor/model-viewer-4.4.0.min.js"></script>
<model-viewer src="/${modelPath}" camera-orbit="${args.orbit}" camera-target="${args.target}"
  field-of-view="${args.fov}" environment-image="${args.env}" tone-mapping="${args.tone}"
  exposure="${args.exposure}" shadow-intensity="${args.shadow}" shadow-softness="1"
  interaction-prompt="none" disable-zoom></model-viewer>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (url === "/__poster") {
    res.writeHead(200, { "content-type": "text/html" });
    return res.end(page);
  }
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const tab = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  tab.on("console", (m) => m.type() === "error" && console.error("page:", m.text()));
  await tab.goto(`http://127.0.0.1:${port}/__poster`);
  await tab.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const mv = document.querySelector("model-viewer");
        const done = () => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 400)));
        if (mv.loaded) return done();
        mv.addEventListener("load", done, { once: true });
        mv.addEventListener("error", (e) => reject(new Error("model error: " + JSON.stringify(e.detail))), { once: true });
        setTimeout(() => reject(new Error("timed out loading model")), 60000);
      })
  );
  await tab.locator("model-viewer").screenshot({ path: path.resolve(ROOT, outPath), type: "jpeg", quality: 88 });
  console.log(`${outPath}: ${W}x${H}, ${(fs.statSync(path.resolve(ROOT, outPath)).size / 1024).toFixed(0)} KB`);
} finally {
  await browser.close();
  server.close();
}

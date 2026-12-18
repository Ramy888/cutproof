// Captures the desk's three states (idle, running, done) at laptop and phone sizes, full page, for design review.
// Usage: node scripts/demo/capture.mjs <out-dir> [url]
import { launch, sleep } from "./cdp.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2];
const URL_ = process.argv[3] ?? "http://localhost:3011/";
const THEME = process.env.THEME ?? "light";
if (!OUT) throw new Error("usage: capture.mjs <out-dir> [url]");
const SIZES = [
  { name: "laptop", width: 1440, height: 900, mobile: false },
  { name: "phone", width: 390, height: 844, mobile: true },
];
const manifest = [];

for (const [i, size] of SIZES.entries()) {
  const dir = join(OUT, size.name);
  mkdirSync(dir, { recursive: true });
  const b = await launch({ width: size.width, height: size.height, scale: 1, port: 9350 + i });
  await b.send("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: size.mobile ? 2 : 1, mobile: size.mobile });
  if (size.mobile) await b.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await b.goto(URL_, 5000);
  const shot = async (state, what) => {
    await b.evaluate("document.getElementById('rec-cursor')?.remove(); document.getElementById('rec-ripple')?.remove(); window.scrollTo(0,0)");
    await sleep(400);
    const { w, h } = await b.evaluate("({w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight})");
    const r = await b.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(h, 6000), scale: 1 } });
    const file = `${size.name}/${state}.png`;
    writeFileSync(join(OUT, file), Buffer.from(r.result.data, "base64"));
    manifest.push({ file, state, language: "en", theme: THEME, viewport: `${size.width}x${size.height}`, fullPage: true, shows: what });
  };
  await shot("1-idle", "First visit, before anything is pressed");
  // Wait until the page is interactive, then start the run; fail loudly if the button is missing.
  for (let t = 0; t < 40 && !(await b.evaluate("document.readyState === 'complete'")); t++) await sleep(250);
  await sleep(1500);
  const started = await b.evaluate("(() => { const x = [...document.querySelectorAll('button')].find(x => /check this video/i.test(x.textContent)); x?.click(); return !!x })()");
  if (!started) throw new Error(`${size.name}: start button not found`);
  await sleep(11000);
  await shot("2-running", "About 11 s into a run: agents are working, the desk is not ready yet");
  await sleep(20000);
  await b.evaluate("document.querySelector('.fix .btn.primary')?.click()");
  await sleep(1000);
  await shot("3-done", "Run finished; the first fix has been approved");
  b.close();
}
writeFileSync(join(OUT, "manifest.json"), JSON.stringify({ product: "CUTPROOF", images: manifest }, null, 2));
console.log(`captured ${manifest.length} images to ${OUT}`);

// Records a ~60 s silent walk-through of the live desk, with caption banners drawn in the page (judges watch muted).
// Run: node scripts/demo/record.mjs [url], then the ffmpeg line it prints.
import { launch, sleep } from "./cdp.mjs";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const URL_ = process.argv[2] ?? "https://cutproof-mu.vercel.app/";
const DIR = fileURLToPath(new URL("./out/", import.meta.url));
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR + "frames", { recursive: true });

const b = await launch({ scale: 4 / 3 });
await b.goto(URL_, 6000);
const caption = (text) =>
  b.evaluate(`(()=>{let c=document.getElementById('demo-cap');if(!c){c=document.createElement('div');c.id='demo-cap';Object.assign(c.style,{position:'fixed',left:'50%',bottom:'28px',transform:'translateX(-50%)',maxWidth:'1100px',padding:'14px 26px',borderRadius:'12px',background:'rgba(0,0,0,.82)',color:'#fff',font:'600 26px/1.35 Inter,system-ui,sans-serif',textAlign:'center',zIndex:2147483646,boxShadow:'0 6px 30px rgba(0,0,0,.5)'});document.body.appendChild(c);}c.textContent=${JSON.stringify(text)};})()`);
const at = async (sel) => {
  const p = await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',behavior:'smooth'});return 1})()`);
  if (!p) throw new Error("missing " + sel);
  await sleep(700);
  return b.evaluate(`(()=>{const q=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:q.x+Math.min(q.width/2,260),y:q.y+q.height/2}})()`);
};
const click = async (sel) => {
  const p = await at(sel);
  await b.moveTo(p);
  await sleep(300);
  await b.clickAt(p);
};

await b.startRec();
await caption("A video says the Eiffel Tower opened in 1899. Who checks that before it goes out?");
await sleep(4500);
await caption("CUTPROOF: six AI agents fact-check every claim in a video, and you approve each fix.");
await sleep(4000);
await click("button.run");
await caption("Ear transcribes · Claims picks the checkable facts · Trace and Devil gather evidence through Monid");
await sleep(9000);
await caption("Every source is a real page, fetched and paid for per call, under a hard budget");
await sleep(9000);
await caption("The Editor rules only from evidence it cites. The Architect writes this desk in OpenUI Lang.");
await sleep(9000);
await caption("Two of the four claims are wrong. Each verdict links to the sources behind it.");
await b.evaluate("window.scrollTo({top:0,behavior:'smooth'})");
await sleep(4500);
await click(".claim.contradicted .said");
await caption("Click a claim and the video jumps to where it is said");
await sleep(3500);
await click(".claim.contradicted .approve");
await caption("Approve the fix: the subtitle on the video is corrected on the spot");
await sleep(1000);
await b.evaluate("(()=>{const v=document.querySelector('video');v.muted=true;v.currentTime=2.5;v.pause()})()");
await b.evaluate("window.scrollTo({top:0,behavior:'smooth'})");
await sleep(4500);
await click(".claim.contradicted .approve");
await sleep(1500);
await click(".receipts summary");
await caption("Receipts: every paid tool call, its provider and its cost. This whole check: about 3 cents.");
await sleep(5000);
await b.evaluate("window.scrollTo({top:0,behavior:'smooth'})");
await caption("Download the corrected subtitles. CUTPROOF: cutproof-mu.vercel.app");
await sleep(5000);

const { frames, end } = await b.stopRec();
b.close();
const FPS = 30, start = frames[0].t, slots = Math.ceil((end - start) * FPS);
const list = [];
const written = new Map();
let j = 0;
for (let s = 0; s < slots; s++) {
  const t = start + s / FPS;
  while (j + 1 < frames.length && frames[j + 1].t <= t) j++;
  if (!written.has(j)) {
    const name = `frames/${String(j).padStart(5, "0")}.jpg`;
    writeFileSync(DIR + name, Buffer.from(frames[j].data, "base64"));
    written.set(j, name);
  }
  list.push(`file '${written.get(j)}'`, `duration ${(1 / FPS).toFixed(6)}`);
}
list.push(list[list.length - 2]);
writeFileSync(DIR + "list.txt", list.join("\n") + "\n");
console.log(`frames ${frames.length}, length ${(end - start).toFixed(1)} s`);
console.log(`cd ${DIR} && ffmpeg -f concat -safe 0 -i list.txt -vf "scale=1920:1200,format=yuv420p" -r 30 -c:v libx264 -crf 18 cutproof-demo.mp4`);

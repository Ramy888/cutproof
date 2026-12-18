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
  b.evaluate(`(()=>{let c=document.getElementById('demo-cap');if(!c){c=document.createElement('div');c.id='demo-cap';Object.assign(c.style,{position:'fixed',left:'50%',bottom:'28px',transform:'translateX(-50%)',maxWidth:'1100px',padding:'14px 26px',borderRadius:'12px',background:'rgba(0,0,0,.82)',color:'#fff',font:'600 26px/1.35 Inter,system-ui,sans-serif',textAlign:'center',zIndex:2147483646,pointerEvents:'none',boxShadow:'0 6px 30px rgba(0,0,0,.5)'});document.body.appendChild(c);}c.textContent=${JSON.stringify(text)};})()`);
const at = async (sel) => {
  const p = await b.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center',behavior:'smooth'});return 1})()`);
  if (!p) throw new Error("missing " + sel);
  await sleep(700);
  return b.evaluate(`(()=>{const q=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:q.x+Math.min(q.width/2,260),y:q.y+q.height/2}})()`);
};
// show the pointer, then click in the DOM: after a page load, CDP mouse presses are sometimes dropped
const click = async (sel) => {
  await b.moveTo(await at(sel));
  await sleep(300);
  await b.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
};

const play = (from) =>
  b.evaluate(`(()=>{const v=document.querySelector('video');if(!v)return;v.muted=true;v.loop=true;${from != null ? `v.currentTime=${from};` : ""}v.play()})()`);
const waitDone = async () => {
  for (let i = 0; i < 240 && !(await b.evaluate("/checked/.test(document.querySelector('.summary h1')?.textContent ?? '')")); i++) await sleep(500);
};
const top = () => b.evaluate("window.scrollTo({top:0,behavior:'smooth'})");

// Cold open: the finished desk first, so the first seconds show what it does
await b.evaluate("document.querySelector('.start .btn.primary').click()");
await waitDone();
await b.evaluate("(()=>{const v=document.querySelector('video');v.muted=true;v.currentTime=2.2;v.play()})()");
await sleep(500);
await b.startRec();
await caption("This travel clip makes three false claims. Seven AI agents found them all, with sources.");
await sleep(3500);
b.pause();
await b.goto(URL_, 4000);
await play(0);
await b.resume();

// Part 1: the sample clip, end to end
await caption("A travel clip makes five claims about the Eiffel Tower, spoken and on screen. Which are wrong?");
await sleep(4500);
await caption("CUTPROOF: seven AI agents fact-check every claim in a video, and you approve each fix.");
await sleep(3500);
await b.moveTo(await at(".start .btn.primary"));
await b.evaluate("document.querySelector('.start .btn.primary').click()");
await sleep(400);
await play(0);
await caption("Ear transcribes the speech · Eye reads captions and footage · Claims picks the checkable facts");
await sleep(5000);
await caption("Trace and Devil gather evidence through Monid: real pages, paid per call, under a hard budget");
await sleep(5000);
await caption("The Editor rules only from evidence it cites. The Architect writes this desk in OpenUI Lang.");
await sleep(4000);
await waitDone();
await top();
await caption("Three of the five claims are wrong. Each verdict quotes the sources behind it.");
await sleep(4000);
await at("#claim-c1 .said");
await caption("Eye caught the caption burned into the picture: repainted every 20 years. It is every 7.");
await sleep(4000);
await click("#claim-c4 .seek");
await caption("Click a claim's time and the video jumps to where it is said");
await top();
await b.evaluate("document.querySelector('video').play()");
await sleep(3000);
await click(".claim.contradicted .btn.primary");
await caption("Approve the fix: the subtitle on the video is corrected on the spot");
await top();
await play(1.4);
await sleep(4500);
await click(".claim.contradicted .btn.primary");
await sleep(1200);
await caption("Receipts: every paid tool call, its provider and its cost. This whole check: about 4 cents.");
// the body has a fixed height, so pad main to let the receipts clear the caption banner
await b.evaluate("(()=>{const s=document.createElement('div');s.style.height='170px';document.querySelector('main').appendChild(s);document.querySelector('.receipts').scrollIntoView({block:'center',behavior:'smooth'})})()");
await sleep(2000);
await click(".receipts summary");
await sleep(600);
await b.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'})");
await sleep(4000);
// guard: the recording is useless if the clicks above did not land
const state = await b.evaluate("document.querySelector('.summary p').textContent + ' | receipts open: ' + document.querySelector('.receipts').open");
console.log("paris state:", state);
if (!/2 of 2 fixes approved/.test(state) || !/open: true/.test(state)) throw new Error("clicks did not land: " + state);

// Part 2: real viral clips, replayed from their recorded runs (local build only; the clips are not ours to host)
const viral = async (clip, intro, verdict) => {
  b.pause();
  await b.goto(`${URL_}?clip=${clip}`, 4000);
  for (let i = 0; i < 40 && !(await b.evaluate("document.querySelector('video')?.src.includes('/eval/')")); i++) await sleep(250);
  await play(0);
  await sleep(800);
  await b.resume();
  await caption(intro);
  await sleep(3500);
  // show the pointer, then click in the DOM: a CDP press after this navigation is sometimes dropped
  await b.moveTo(await at(".start .btn.primary"));
  await b.evaluate("document.querySelector('.start .btn.primary').click()");
  await sleep(400);
  await play(0);
  await caption("Same seven agents, no changes for this clip");
  await sleep(2000);
  b.pause();
  await waitDone();
  await play(0);
  await sleep(600);
  await b.resume();
  await caption(verdict);
  await sleep(3000);
  await at(".claim .sources");
  await sleep(3000);
};
await viral(
  "hyderabad-flood",
  "Real viral clip 1: a flooded runway, captioned as Hyderabad's Shamshabad airport",
  "Contradicted: BOOM and Alt News fact-checks trace this video to Mexico City's airport",
);
await viral(
  "eiffel-fire",
  "Real viral clip 2: the Eiffel Tower in flames",
  "Contradicted: Reuters and NDTV fact-checks found 'tower on fire' images were fake or smoke from a nearby fire",
);
await viral(
  "fire-kite",
  "Real viral clip 3, in Arabic: the kite bird causes forest fires in Australia every year",
  "Unresolved: kites do spread fires (Audubon, National Geographic), but nothing shows they cause them every year",
);
await caption("Check before you post. CUTPROOF: cutproof-mu.vercel.app");
await sleep(4000);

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

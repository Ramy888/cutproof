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
const showCaption = (text) =>
  b.evaluate(`(()=>{let c=document.getElementById('demo-cap');if(!c){c=document.createElement('div');c.id='demo-cap';Object.assign(c.style,{position:'fixed',left:'50%',bottom:'28px',transform:'translateX(-50%)',maxWidth:'1100px',padding:'14px 26px',borderRadius:'12px',background:'rgba(0,0,0,.82)',color:'#fff',font:'600 26px/1.35 Inter,system-ui,sans-serif',textAlign:'center',zIndex:2147483646,pointerEvents:'none',boxShadow:'0 6px 30px rgba(0,0,0,.5)'});document.body.appendChild(c);}c.textContent=${JSON.stringify(text)};})()`);
// Each caption has a spoken line; the next caption waits until that line has had time to be said.
const CHARS_PER_S = 13; // the cloned voice speaks about 12-13 characters a second
const cues = [];
const caption = async (text, say = "") => {
  const last = cues.at(-1);
  // the clock stands still while paused, so a caption shown during a cut would wait forever
  for (let i = 0; last && b.mark() < last.end; i++) {
    if (i > 150) throw new Error(`caption waited 15 s (paused?): ${text} | mark ${b.mark()} last end ${last.end}`);
    await sleep(100);
  }
  await showCaption(text);
  if (say) cues.push({ start: b.mark(), end: b.mark() + say.length / CHARS_PER_S + 0.5, text: say });
};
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
  // the desk's queries refresh every second, so the last cards land just after the summary
  for (let i = 0; i < 20 && (await b.evaluate("!!document.querySelector('.claim.checking')")); i++) await sleep(250);
};
const top = () => b.evaluate("window.scrollTo({top:0,behavior:'smooth'})");

const checked = () => b.evaluate("document.querySelector('.summary h1')?.textContent ?? ''");
// A replayed run, cut so the waiting is not shown: open the clip, start, skip to the verdict.
const verdictOf = async (clip, intro, verdict, sayIntro, sayVerdict) => {
  b.pause();
  await b.goto(`${URL_}?clip=${clip}`, 4000);
  for (let i = 0; i < 40 && !(await b.evaluate("document.querySelector('video')?.src.includes('/eval/')")); i++) await sleep(250);
  await play(0);
  await sleep(800);
  await b.resume();
  if (intro) {
    await caption(intro, sayIntro);
    await sleep(3200);
  }
  await b.moveTo(await at(".start .btn.primary"));
  await b.evaluate("document.querySelector('.start .btn.primary').click()");
  b.pause();
  await waitDone();
  if (!/checked/.test(await checked())) throw new Error(`${clip} did not finish`);
  await play(0);
  await sleep(600);
  await at(".claim .reason");
  await b.resume();
  await caption(verdict, sayVerdict);
  await sleep(4200);
};

// Cold open: a real viral clip and its verdict (local build only; the clips are not ours to host)
await b.startRec();
b.pause();
await verdictOf(
  "hyderabad-flood",
  "This video went viral as Hyderabad's airport, flooded. True?",
  "Contradicted in 29 s, for under a cent: BOOM and Alt News traced it to Mexico City's airport, 2017.",
  "This video went viral as Hyderabad's airport, under water.",
  "Contradicted, in twenty-nine seconds, for under a cent. Fact-checkers traced it to Mexico City.",
);

// The sample clip, end to end
b.pause();
await b.goto(URL_, 4000);
await play(0);
await b.resume();
await caption("CUTPROOF: seven AI agents fact-check every claim in a video, spoken or shown, before you post.", "CUTPROOF: seven AI agents fact-check every claim, before you post.");
await sleep(3800);
await b.moveTo(await at(".start .btn.primary"));
await b.evaluate("document.querySelector('.start .btn.primary').click()");
await sleep(400);
await play(0);
await caption("Ear, Eye and Claims find 5 claims. Trace and Devil buy evidence through Monid.", "Ear, Eye and Claims find five claims. Trace and Devil buy the evidence through Monid.");
for (let i = 0; i < 80 && !(await b.evaluate("!!document.querySelector('.deskview .claim.checking')")); i++) await sleep(250);
await sleep(2500);
await caption("OpenUI draws the desk live: each card fills in as the Editor rules on it.", "OpenUI draws the desk live, and each card fills in as the Editor rules.");
await sleep(4000);
b.pause();
await waitDone();
for (let i = 0; i < 40 && (await b.evaluate("document.querySelector('.claim-group h2')?.textContent === 'Claims in video order'")); i++) await sleep(250);
await top();
await sleep(800);
await b.resume();
await caption("The Architect laid out this desk for this clip: caption fixes apart from subtitle fixes.", "The Architect laid out this desk for this clip.");
await sleep(3800);
await at("#claim-c1 .said");
await caption("Eye caught the caption in the picture: repainted every 20 years. It is every 7.", "Eye caught the caption in the picture. It's every seven years, not twenty.");
await sleep(3600);
await click(".claim.contradicted .btn.primary");
await caption("Approve a fix and the subtitle on the video is corrected on the spot.", "Approve a fix, and the subtitle is corrected on the spot.");
await top();
await play(1.4);
await sleep(4200);
await click(".claim.contradicted .btn.primary");
await sleep(600);
await caption("Every lookup is bought through Monid under a hard cap. This whole check: about 4 cents.", "Every lookup is paid through Monid, under a hard cap. This check cost about four cents.");
// the body has a fixed height, so pad main to let the receipts clear the caption banner
await b.evaluate("(()=>{const s=document.createElement('div');s.style.height='170px';document.querySelector('main').appendChild(s);document.querySelector('.receipts').scrollIntoView({block:'center',behavior:'smooth'})})()");
await sleep(1200);
await click(".receipts summary");
await sleep(500);
await b.evaluate("window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'})");
await sleep(3200);
// guard: the recording is useless if the clicks above did not land
const state = await b.evaluate("document.querySelector('.summary p').textContent + ' | receipts open: ' + document.querySelector('.receipts').open + ' | layout: ' + document.querySelector('.claim-group h2')?.textContent");
console.log("paris state:", state);
if (!/2 of 2 fixes approved/.test(state) || !/open: true/.test(state) || /layout: Claims in video order/.test(state)) throw new Error("clicks did not land: " + state);

// Your own clip
b.pause();
await b.goto(URL_, 4000);
await play(0);
await b.resume();
await b.moveTo(await at(".start .upload"));
await caption("Or check your own clip, up to 30 seconds, live. The video file stays on your device.", "Or check your own clip, up to thirty seconds, live.");
await sleep(4000);

// Two more real viral clips
await verdictOf("eiffel-fire", "", "Eiffel Tower in flames? Contradicted: Reuters and NDTV fact-checks.", "", "The Eiffel Tower in flames? Contradicted, by Reuters and NDTV.");
await verdictOf("fire-kite", "", "Arabic caption, kites cause Australia's fires every year? Unresolved: they spread fires, no source says they cause them.", "", "Kites cause Australia's fires every year? Unresolved. They spread fires, but no source says they cause them.");
await caption("Check before you post. CUTPROOF: cutproof-mu.vercel.app", "Check before you post. CUTPROOF.");
await sleep(3500);

while (b.mark() < cues.at(-1).end + 0.4) await sleep(100);
const { frames, end } = await b.stopRec();
b.close();
// guard: a stalled screencast yields a slideshow; refuse it
if (frames.length / (end - frames[0].t) < 5) throw new Error(`only ${frames.length} frames captured; record again`);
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
// Narration script for narrate.py: times in seconds from the first frame, the same clock as list.txt.
const t0 = frames[0].t;
writeFileSync(
  DIR + "narration.json",
  JSON.stringify({ language: "en", segments: cues.map((c) => ({ start: +(c.start - t0).toFixed(2), end: +(c.end - t0).toFixed(2), text: c.text })) }, null, 1),
);
console.log(`frames ${frames.length}, length ${(end - start).toFixed(1)} s`);
console.log(`cd ${DIR} && ffmpeg -f concat -safe 0 -i list.txt -vf "scale=1920:1200,format=yuv420p" -r 30 -c:v libx264 -crf 18 cutproof-demo.mp4`);

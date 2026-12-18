"use client";
import { Renderer } from "@openuidev/react-lang";
import { useMemo, useRef, useState } from "react";
import { DeskContext, deskLibrary } from "@/desk/library";
import recorded from "@/generated/runs/paris-tour.json";
import { patchCue, toVtt } from "@/desk/vtt";
import type { AgentEvent, Claim, Receipt } from "@/pipeline/types";

type Line = { agent: string; text: string };
type Mode = { live: boolean; recordedAt?: string };

const AGENTS = [
  ["Ear", "hears the narration (AssemblyAI)"],
  ["Claims", "picks checkable claims (Nebius)"],
  ["Trace", "searches and reads sources (Monid)"],
  ["Devil", "hunts disagreement elsewhere (Monid)"],
  ["Editor", "rules from cited evidence (Nebius)"],
  ["Architect", "writes this desk in OpenUI (Nebius)"],
] as const;

export default function Home() {
  const video = useRef<HTMLVideoElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [program, setProgram] = useState("");
  const [vtt, setVtt] = useState("WEBVTT\n");
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<Mode | null>(null);
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [run, setRun] = useState(0);

  // A data URL is identical on server and client, so hydration matches.
  const vttUrl = "data:text/vtt;charset=utf-8," + encodeURIComponent(vtt);
  const tools = useMemo(
    () => ({
      list_claims: async () => ({ rows: claims }),
      list_receipts: async () => ({ rows: receipts }),
    }),
    [claims, receipts],
  );

  function handle(e: AgentEvent | ({ type: "mode" } & Mode)) {
    if (e.type === "mode") setMode(e);
    else if (e.type === "log") setLines((l) => [...l, e]);
    else if (e.type === "receipt") setReceipts((r) => [...r, e.receipt]);
    else if (e.type === "transcript") setVtt(toVtt(e.sentences));
    else if (e.type === "claims") setClaims(e.claims);
    else if (e.type === "program") setProgram(e.program);
    else if (e.type === "error") throw new Error(e.text);
  }

  /** Visitors replay a real recorded run in the browser, so they spend nothing; ?live=1 runs the agents (local only). */
  async function replay() {
    handle({ type: "mode", live: false, recordedAt: recorded.recordedAt });
    let last = 0;
    for (const { at, event } of recorded.events) {
      await new Promise((r) => setTimeout(r, Math.min(at - last, 2500)));
      last = at;
      handle(event as AgentEvent);
    }
  }

  async function live() {
    const res = await fetch("/api/analyze?clip=paris-tour");
    if (!res.ok || !res.body) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      const parts = buf.split("\n");
      buf = parts.pop()!;
      for (const p of parts.filter(Boolean)) handle(JSON.parse(p));
    }
  }

  async function start() {
    setLines([]);
    setReceipts([]);
    setClaims([]);
    setProgram("");
    setApproved(new Set());
    setState("running");
    try {
      await (new URLSearchParams(location.search).get("live") === "1" ? live() : replay());
      setRun((n) => n + 1);
      setState("done");
    } catch (err) {
      setLines((l) => [...l, { agent: "Desk", text: err instanceof Error ? err.message : String(err) }]);
      setState("error");
    }
  }

  const desk = {
    approved,
    seek: (t: number) => {
      if (!video.current) return;
      video.current.currentTime = t;
      void video.current.play();
    },
    approve: (id: string) => {
      const c = claims.find((x) => x.id === id);
      if (!c) return;
      try {
        setVtt(patchCue(vtt, c.start, c.said, c.fix));
        setApproved((s) => new Set(s).add(id));
      } catch (err) {
        // The words were already changed by another fix in the same sentence; say so instead of crashing.
        setLines((l) => [...l, { agent: "Desk", text: `${c.id}: fix not applied (${err instanceof Error ? err.message : err})` }]);
      }
    },
  };

  return (
    <main className="desk">
      <header>
        <h1>CUTPROOF</h1>
        <p>A fact-check desk for video. Six agents check every claim before it goes out, and you approve each fix.</p>
      </header>

      <section className="stage">
        <video ref={video} src="/demo/paris-tour.mp4" controls playsInline>
          <track key={vttUrl} kind="subtitles" src={vttUrl} srcLang="en" label="English" default />
        </video>
        <div className="controls">
          <button className="run" onClick={start} disabled={state === "running"}>
            {state === "running" ? "Agents at work…" : state === "idle" ? "Check this video" : "Check again"}
          </button>
          {state === "done" && (
            <a className="download" href={vttUrl} download="paris-tour.corrected.vtt">
              Download corrected subtitles
            </a>
          )}
        </div>
        {mode && (
          <p className="mode">
            {mode.live
              ? "Live run: every source below was fetched just now."
              : `Replay of a real run recorded ${new Date(mode.recordedAt!).toUTCString().slice(5, 22)} UTC, replayed in your browser so visitors don't spend the evidence wallet.`}
          </p>
        )}

        <ol className="agents">
          {AGENTS.map(([name, job]) => (
            <li key={name} className={lines.some((l) => l.agent === name) ? "active" : ""}>
              <b className={`agent ${name.toLowerCase()}`}>{name}</b> {job}
            </li>
          ))}
        </ol>
        <ol className="log" aria-live="polite">
          {lines.map((l, i) => (
            <li key={i}>
              <b className={`agent ${l.agent.toLowerCase()}`}>{l.agent}</b> {l.text}
            </li>
          ))}
        </ol>
      </section>

      <section className="result">
        {state === "done" && program ? (
          <DeskContext.Provider value={desk}>
            <Renderer key={run} library={deskLibrary} response={program} toolProvider={tools} />
          </DeskContext.Provider>
        ) : (
          <p className="placeholder">
            {state === "running" ? "The desk appears when the Editor has ruled on every claim." : "Press “Check this video” to start."}
          </p>
        )}
      </section>
    </main>
  );
}

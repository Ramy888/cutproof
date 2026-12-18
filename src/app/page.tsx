"use client";
import { Renderer } from "@openuidev/react-lang";
import { CircleCheck, Download, Ear, LayoutTemplate, ListChecks, Loader, RotateCcw, Scale, Search, ShieldCheck, Swords } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { DeskContext, deskLibrary } from "@/desk/library";
import recorded from "@/generated/runs/paris-tour.json";
import { patchCue, toVtt } from "@/desk/vtt";
import type { AgentEvent, Claim, Receipt } from "@/pipeline/types";

type Line = { agent: string; text: string };
type Mode = { live: boolean; recordedAt?: string };
type Stage = "idle" | "running" | "done" | "error";

const AGENTS = [
  { name: "Ear", job: "Transcribes the narration", Icon: Ear },
  { name: "Claims", job: "Finds every checkable fact", Icon: ListChecks },
  { name: "Trace", job: "Searches and reads sources", Icon: Search },
  { name: "Devil", job: "Hunts for disagreement elsewhere", Icon: Swords },
  { name: "Editor", job: "Rules only from cited evidence", Icon: Scale },
  { name: "Architect", job: "Lays out this desk in OpenUI", Icon: LayoutTemplate },
] as const;

const recordedLabel = new Date(recorded.recordedAt).toUTCString().slice(5, 22) + " UTC";
// Log lines name claims c1…cN; people read "Claim 1".
const readable = (t: string) => t.replace(/^c(\d+):\s*/, "Claim $1 · ");

export default function Home() {
  const video = useRef<HTMLVideoElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [program, setProgram] = useState("");
  const [heard, setHeard] = useState(false);
  const [vtt, setVtt] = useState("WEBVTT\n");
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [, setMode] = useState<Mode | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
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
    else if (e.type === "transcript") {
      setVtt(toVtt(e.sentences));
      setHeard(true);
    } else if (e.type === "claims") setClaims(e.claims);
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
    setHeard(false);
    setVtt("WEBVTT\n");
    setApproved(new Set());
    setKept(new Set());
    setStage("running");
    try {
      await (new URLSearchParams(location.search).get("live") === "1" ? live() : replay());
      setRun((n) => n + 1);
      setStage("done");
    } catch (err) {
      setLines((l) => [...l, { agent: "Desk", text: err instanceof Error ? err.message : String(err) }]);
      setStage("error");
    }
  }

  function swap(id: string, undo: boolean) {
    const c = claims.find((x) => x.id === id);
    if (!c) return;
    try {
      setVtt(undo ? patchCue(vtt, c.start, c.fix, c.said) : patchCue(vtt, c.start, c.said, c.fix));
      setApproved((s) => {
        const next = new Set(s);
        if (undo) next.delete(id);
        else next.add(id);
        return next;
      });
    } catch (err) {
      // The words were already changed by another fix in the same sentence; say so instead of crashing.
      setLines((l) => [...l, { agent: "Desk", text: `${c.id}: fix not applied (${err instanceof Error ? err.message : err})` }]);
    }
  }

  const desk = {
    approved,
    kept,
    seek: (t: number) => {
      if (!video.current) return;
      video.current.currentTime = t;
      void video.current.play();
    },
    approve: (id: string) => swap(id, false),
    undo: (id: string) => swap(id, true),
    keep: (id: string) => setKept((s) => new Set(s).add(id)),
  };

  // Each agent's state comes from the events it has produced.
  const finished = stage === "done";
  const claimTotal = Number(lines.find((l) => l.agent === "Claims" && /^\d+ claims/.test(l.text))?.text.match(/^\d+/)?.[0] ?? 0);
  const doneFor = {
    Ear: heard,
    Claims: claimTotal > 0,
    Trace: finished,
    Devil: finished,
    Editor: finished,
    Architect: program !== "",
  } as Record<string, boolean>;
  const agentState = (name: string) => {
    const mine = lines.filter((l) => l.agent === name);
    const status = doneFor[name] ? "done" : mine.length ? "working" : "queued";
    const touched = new Set(mine.map((l) => l.text.match(/^c(\d+):/)?.[1]).filter(Boolean)).size;
    const last = mine.at(-1)?.text;
    const note =
      status === "queued"
        ? "Waiting"
        : ["Trace", "Devil", "Editor"].includes(name) && claimTotal
          ? `${finished ? claimTotal : touched} of ${claimTotal} claims${last && !finished ? ` · ${readable(last).replace(/^Claim \d+ · /, "")}` : ""}`
          : readable(last ?? "");
    return { status, note };
  };

  const fixes = claims.filter((c) => c.fix);
  const count = (v: Claim["verdict"]) => claims.filter((c) => c.verdict === v).length;
  const errors = lines.filter((l) => l.agent === "Desk");

  const topbar = (
    <header className="topbar">
      <div className="brand">
        <span className="mark" aria-hidden>
          <ShieldCheck size={16} strokeWidth={2.25} />
        </span>
        CUTPROOF
      </div>
      <span className="replay-pill" title="Visitors replay a real recorded run in the browser, so no new searches are paid for.">
        Replay of a real run · {recordedLabel}
      </span>
    </header>
  );

  const player = (
    <figure className="player">
      <video ref={video} src="/demo/paris-tour.mp4" controls playsInline preload="metadata">
        <track key={vttUrl} kind="subtitles" src={vttUrl} srcLang="en" label="English" default />
      </video>
      <figcaption>
        <span>Sample clip · paris-tour.mp4</span>
        <span>0:14</span>
      </figcaption>
    </figure>
  );

  if (stage === "idle")
    return (
      <div className="app">
        {topbar}
        <main className="landing">
          <h1>Fact-check a video before it goes out.</h1>
          <p className="lede">Six AI agents find every claim, gather evidence from real sources and propose fixes. You approve each one.</p>
          {player}
          <div className="start">
            <button className="btn primary large" onClick={start}>
              Check this video
            </button>
            <p className="helper">Replays a real run recorded {recordedLabel}. Nothing new is fetched or paid for.</p>
          </div>
          <section className="how" aria-label="The agents">
            <h2>The desk</h2>
            <ol className="roster">
              {AGENTS.map(({ name, job, Icon }) => (
                <li key={name}>
                  <Icon size={18} aria-hidden />
                  <div>
                    <b>{name}</b>
                    <span>{job}</span>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </main>
      </div>
    );

  return (
    <div className="app">
      {topbar}
      <main className={`workspace ${stage}`}>
        <div className="area-player">{player}</div>

        <section className="area-main" aria-live="polite">
          <div className="summary">
            {finished ? (
              <>
                <div>
                  <h1>{claims.length} claims checked</h1>
                  <p>
                    {count("contradicted")} contradicted · {count("supported")} supported
                    {count("disputed") ? ` · ${count("disputed")} unresolved` : ""} · {approved.size} of {fixes.length} fixes approved
                  </p>
                </div>
                <div className="summary-actions">
                  <button className="btn ghost" onClick={start}>
                    <RotateCcw size={14} aria-hidden /> Run again
                  </button>
                  <a className="btn primary" href={vttUrl} download="paris-tour.corrected.vtt">
                    <Download size={14} aria-hidden /> Download subtitles
                  </a>
                </div>
              </>
            ) : (
              <div>
                <h1>{stage === "error" ? "The check stopped" : "Checking the video…"}</h1>
                <p>
                  {stage === "error"
                    ? errors.at(-1)?.text
                    : claimTotal
                      ? `${claimTotal} claims found. The Editor rules once every source is in.`
                      : "The agents are listening to the narration."}
                </p>
              </div>
            )}
          </div>

          {finished && program ? (
            <DeskContext.Provider value={desk}>
              <Renderer key={run} library={deskLibrary} response={program} toolProvider={tools} />
            </DeskContext.Provider>
          ) : (
            stage === "running" && (
              <ol className="claims" aria-hidden>
                {Array.from({ length: claimTotal || 3 }, (_, i) => (
                  <li key={i} className="claim skeleton">
                    <span />
                    <span />
                    <span />
                  </li>
                ))}
              </ol>
            )
          )}
        </section>

        <section className="area-agents" aria-label="Agent progress">
          <details open>
            <summary>
              <span>Agents</span>
              <span className="muted">{finished ? "All six finished" : `${AGENTS.filter((a) => doneFor[a.name]).length} of 6 done`}</span>
            </summary>
            <ol className="timeline">
              {AGENTS.map(({ name, Icon }) => {
                const { status, note } = agentState(name);
                return (
                  <li key={name} className={status}>
                    <span className="status" aria-label={status}>
                      {status === "done" ? (
                        <CircleCheck size={18} aria-hidden />
                      ) : status === "working" ? (
                        <Loader size={18} className="spin" aria-hidden />
                      ) : (
                        <Icon size={18} aria-hidden />
                      )}
                    </span>
                    <div>
                      <b>{name}</b>
                      <span>{note}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </details>
        </section>
      </main>
    </div>
  );
}

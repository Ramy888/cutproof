"use client";
import { Renderer } from "@openuidev/react-lang";
import {
  Circle,
  CircleCheck,
  Download,
  Eye,
  Ear,
  LayoutTemplate,
  ListChecks,
  Loader,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  Swords,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DeskContext,
  deskLibrary,
  timecode,
  type DeskClaim,
} from "@/desk/library";
import { FALLBACK_PROGRAM } from "@/desk/fallback";
import { MAX_SECONDS, prepareClip, type Prepared } from "@/desk/clip";
import recorded from "@/generated/runs/paris-tour.json";
import { patchCue, toVtt } from "@/desk/vtt";
import type { AgentEvent, Claim, Receipt } from "@/pipeline/types";

type Line = { agent: string; text: string };
type Mode = { live: boolean; recordedAt?: string };
type Stage = "idle" | "running" | "done" | "error";
type Found = Extract<AgentEvent, { type: "found" }>["claims"];

const AGENTS = [
  {
    name: "Ear",
    job: "Transcribes the narration",
    by: "AssemblyAI",
    Icon: Ear,
  },
  {
    name: "Eye",
    job: "Reads captions and what the footage shows",
    by: "Nebius",
    Icon: Eye,
  },
  {
    name: "Claims",
    job: "Finds every checkable fact",
    by: "Nebius",
    Icon: ListChecks,
  },
  {
    name: "Trace",
    job: "Searches and reads sources",
    by: "Monid",
    Icon: Search,
  },
  {
    name: "Devil",
    job: "Hunts for disagreement elsewhere",
    by: "Monid",
    Icon: Swords,
  },
  {
    name: "Editor",
    job: "Rules only from cited evidence",
    by: "Nebius",
    Icon: Scale,
  },
  {
    name: "Architect",
    job: "Lays out this desk in OpenUI",
    by: "Nebius",
    Icon: LayoutTemplate,
  },
] as const;

// Log lines name claims c1…cN; people read "Claim 1".
const readable = (t: string) => t.replace(/^c(\d+):\s*/, "Claim $1 · ");

export default function Home() {
  const video = useRef<HTMLVideoElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [found, setFound] = useState<Found>([]);
  const [program, setProgram] = useState("");
  const [heard, setHeard] = useState(false);
  const [vtt, setVtt] = useState("WEBVTT\n");
  const [approved, setApproved] = useState<Set<string>>(new Set());
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [, setMode] = useState<Mode | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [run, setRun] = useState(0);
  // Local evaluation only: a build with NEXT_PUBLIC_EVAL=1 replays ?clip=<name> from public/eval/, which is never committed or deployed.
  const [duration, setDuration] = useState(0);
  const [clip, setClip] = useState("paris-tour");
  const [rec, setRec] = useState(recorded);
  // A visitor's own clip: it plays from this device; only frames and speech go to the agents.
  const [own, setOwn] = useState<Prepared | null>(null);
  const [ownError, setOwnError] = useState("");
  useEffect(() => {
    const name =
      process.env.NEXT_PUBLIC_EVAL === "1" &&
      new URLSearchParams(location.search).get("clip");
    if (!name) return;
    fetch(`/eval/${name}.json`)
      .then((r) => r.json())
      .then((r) => (setRec(r), setClip(name)));
  }, []);
  const src =
    own?.url ??
    (clip === "paris-tour" ? "/demo/paris-tour.mp4" : `/eval/${clip}.mp4`);
  const recordedLabel =
    new Date(rec.recordedAt).toUTCString().slice(5, 22) + " UTC";
  const recordedDay = new Date(rec.recordedAt).toUTCString().slice(5, 16);

  // A data URL is identical on server and client, so hydration matches.
  const vttUrl = "data:text/vtt;charset=utf-8," + encodeURIComponent(vtt);
  // Found claims show as "checking" until the Editor rules, so the desk can be drawn during the run.
  const rows = useMemo<DeskClaim[]>(
    () =>
      found.map(
        (f) =>
          claims.find((c) => c.id === f.id) ?? {
            ...f,
            verdict: "checking",
            reason: "",
            fix: "",
            evidence: [],
          },
      ),
    [found, claims],
  );
  // A new tool provider makes the Renderer run its Queries again, so the desk updates as rulings and receipts arrive.
  const tools = useMemo(
    () => ({
      list_claims: async () => ({ rows }),
      list_receipts: async () => ({ rows: receipts }),
    }),
    [rows, receipts],
  );

  function handle(e: AgentEvent | ({ type: "mode" } & Mode)) {
    if (e.type === "mode") setMode(e);
    else if (e.type === "log") setLines((l) => [...l, e]);
    else if (e.type === "receipt") setReceipts((r) => [...r, e.receipt]);
    else if (e.type === "transcript") {
      setVtt(toVtt(e.sentences));
      setHeard(true);
    } else if (e.type === "found") setFound(e.claims);
    else if (e.type === "ruled")
      setClaims((cs) => [...cs.filter((c) => c.id !== e.claim.id), e.claim]);
    else if (e.type === "claims") setClaims(e.claims);
    else if (e.type === "program") setProgram(e.program);
    else if (e.type === "error") throw new Error(e.text);
  }

  /** Visitors replay a real recorded run in the browser, so they spend nothing; ?live=1 runs the agents (local only). */
  async function replay() {
    handle({ type: "mode", live: false, recordedAt: rec.recordedAt });
    let last = 0;
    for (const { at, event } of rec.events) {
      await new Promise((r) => setTimeout(r, Math.min(at - last, 2500)));
      last = at;
      handle(event as AgentEvent);
    }
  }

  async function live(res: Response) {
    if (!res.ok || !res.body)
      throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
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

  async function chooseClip(file: File | undefined) {
    if (!file) return;
    setOwnError("");
    try {
      const prepared = await prepareClip(file);
      setOwn(prepared);
      await start(prepared);
    } catch (e) {
      setOwnError(e instanceof Error ? e.message : String(e));
    }
  }

  async function start(mine: Prepared | null = own) {
    setLines([]);
    setReceipts([]);
    setClaims([]);
    setFound([]);
    setProgram("");
    setHeard(false);
    setVtt("WEBVTT\n");
    setApproved(new Set());
    setKept(new Set());
    setStage("running");
    setRun((n) => n + 1);
    try {
      await (mine
        ? live(
            await fetch("/api/check", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(mine.body),
            }),
          )
        : new URLSearchParams(location.search).get("live") === "1"
          ? live(await fetch("/api/analyze?clip=paris-tour"))
          : replay());
      setStage("done");
    } catch (err) {
      setLines((l) => [
        ...l,
        {
          agent: "Desk",
          text: err instanceof Error ? err.message : String(err),
        },
      ]);
      setStage("error");
    }
  }

  function swap(id: string, undo: boolean) {
    const c = claims.find((x) => x.id === id);
    if (!c) return;
    try {
      setVtt(
        undo
          ? patchCue(vtt, c.start, c.fix, c.said)
          : patchCue(vtt, c.start, c.said, c.fix),
      );
      setApproved((s) => {
        const next = new Set(s);
        if (undo) next.delete(id);
        else next.add(id);
        return next;
      });
    } catch (err) {
      // The words were already changed by another fix in the same sentence; say so instead of crashing.
      setLines((l) => [
        ...l,
        {
          agent: "Desk",
          text: `${c.id}: fix not applied (${err instanceof Error ? err.message : err})`,
        },
      ]);
    }
  }

  const desk = {
    all: rows,
    progress: (id: string) => (
      <ul className="progress">
        {claimStatus(id).map((p) => (
          <li key={p.agent} className={p.state}>
            {p.state === "done" ? (
              <CircleCheck size={14} aria-label="done" />
            ) : p.state === "working" ? (
              <Loader size={14} className="spin" aria-label="working" />
            ) : (
              <Circle size={14} aria-label="waiting" />
            )}
            <b>{p.agent}</b> {p.text}
          </li>
        ))}
      </ul>
    ),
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
  const claimTotal = found.length;
  const linesFor = (agent: string, id?: string) =>
    lines.filter(
      (l) => l.agent === agent && (!id || l.text.startsWith(`${id}:`)),
    );
  const touched = (agent: string) =>
    new Set(
      linesFor(agent)
        .map((l) => l.text.match(/^c(\d+):/)?.[1])
        .filter(Boolean),
    ).size;
  // Trace hands each claim to the Editor, so a claim the Editor has started is one Trace has finished.
  const doneFor: Record<string, boolean> = {
    Ear: heard,
    Eye: finished || linesFor("Eye").length > 1,
    Claims: claimTotal > 0,
    Trace: finished || (claimTotal > 0 && touched("Editor") === claimTotal),
    Devil: finished || (claimTotal > 0 && touched("Devil") === claimTotal),
    Editor: finished,
    Architect: program !== "",
  };
  const agentState = (name: string) => {
    const mine = linesFor(name);
    const status = doneFor[name] ? "done" : mine.length ? "working" : "queued";
    const last = mine.at(-1)?.text;
    const perClaim = ["Trace", "Devil", "Editor"].includes(name) && claimTotal;
    const verb: Record<string, string> = {
      Trace: "Reading sources",
      Devil: "Looking for disagreement",
      Editor: "Ruling",
    };
    const note =
      status === "queued"
        ? "Waiting"
        : name === "Architect" && status === "working"
          ? "Planning sections for these claims"
          : name === "Architect" && !finished
            ? "Layout in place, fills in as verdicts land"
            : perClaim
              ? status === "done"
                ? `${claimTotal} of ${claimTotal} claims`
                : `${verb[name]} · ${touched(name)} of ${claimTotal}`
              : readable(last ?? "");
    return { status, note };
  };
  /** What is happening to one claim right now, from its agents' latest lines. */
  const claimStatus = (id: string) => {
    const said = (agent: string) =>
      linesFor(agent, id)
        .at(-1)
        ?.text.replace(/^c\d+:\s*/, "");
    // Devil reports once per claim; Trace is done once the Editor picks the claim up.
    const done = {
      Trace: !!said("Editor"),
      Devil: !!said("Devil"),
      Editor: /^(contradicted|supported|disputed)/.test(said("Editor") ?? ""),
    };
    return (["Trace", "Devil", "Editor"] as const).map((agent) => {
      const text = said(agent);
      const state = done[agent] ? "done" : text ? "working" : "waiting";
      return {
        agent,
        state,
        text:
          text ??
          (agent === "Editor" ? "Waits for Trace and Devil" : "Starting"),
      };
    });
  };

  // Only narration fixes can be approved into the subtitles.
  const fixes = claims.filter(
    (c) => c.fix && (c.source ?? "speech") === "speech",
  );
  const pending = fixes.filter((c) => !approved.has(c.id) && !kept.has(c.id));
  const count = (v: Claim["verdict"]) =>
    claims.filter((c) => c.verdict === v).length;
  const errors = lines.filter((l) => l.agent === "Desk");

  const topbar = (
    <header className="topbar">
      <div className="brand">
        <span className="mark" aria-hidden>
          <ShieldCheck size={16} strokeWidth={2.25} />
        </span>
        CUTPROOF
      </div>
      <span
        className="replay-pill"
        title="Visitors replay a real recorded run in the browser, so no new searches are paid for."
      >
        <span className="long">
          {own
            ? "Live check of your clip"
            : `Replay of a real run · ${recordedLabel}`}
        </span>
        <span className="short">
          {own ? "Live check" : `Replay · ${recordedDay}`}
        </span>
      </span>
    </header>
  );

  const player = (
    <figure className="player">
      <video
        ref={video}
        src={src}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
      >
        <track
          key={vttUrl}
          kind="subtitles"
          src={vttUrl}
          srcLang="en"
          label="English"
          default
        />
      </video>
      <figcaption>
        <span>
          {own
            ? "Your clip · plays on this device"
            : clip === "paris-tour"
              ? "Sample clip · paris-tour.mp4"
              : "Viral clip under test"}
        </span>
        <span>{duration ? timecode(duration) : ""}</span>
      </figcaption>
    </figure>
  );

  if (stage === "idle")
    return (
      <div className="app">
        {topbar}
        <main className="landing">
          <h1>Fact-check a video before it goes out.</h1>
          <p className="lede">
            Seven AI agents find every claim, spoken or shown, gather evidence
            from real sources and propose fixes. You approve each one.
          </p>
          {player}
          <div className="start">
            <button className="btn primary large" onClick={() => start(null)}>
              Check this video
            </button>
            <label className="btn ghost large upload">
              Check your own clip
              <input
                type="file"
                accept="video/*"
                className="visually-hidden"
                onChange={(e) => chooseClip(e.target.files?.[0])}
              />
            </label>
            <p className="helper">
              The sample replays a real run recorded {recordedLabel}; nothing
              new is paid for. Your own clip (up to {MAX_SECONDS} s) runs the
              agents live: it plays only on this device, and just 6 frames and
              its sound are sent to check it.
            </p>
            {ownError && (
              <p className="helper error" role="alert">
                {ownError}
              </p>
            )}
          </div>
          <section className="how" aria-label="The agents">
            <h2>The desk</h2>
            <ol className="roster">
              {AGENTS.map(({ name, job, by, Icon }) => (
                <li key={name}>
                  <Icon size={18} aria-hidden />
                  <div>
                    <b>{name}</b>
                    <span>{job}</span>
                    <small>{by}</small>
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
                  <h1>
                    {claims.length} {claims.length === 1 ? "claim" : "claims"}{" "}
                    checked
                  </h1>
                  <p>
                    {count("contradicted")} contradicted · {count("supported")}{" "}
                    supported
                    {count("disputed")
                      ? ` · ${count("disputed")} unresolved`
                      : ""}
                    {fixes.length
                      ? ` · ${approved.size} of ${fixes.length} fixes approved`
                      : ""}
                  </p>
                  {pending.length > 0 && (
                    <a className="pending" href={`#claim-${pending[0].id}`}>
                      {pending.length === 1
                        ? "1 fix needs your decision"
                        : `${pending.length} fixes need your decision`}{" "}
                      →
                    </a>
                  )}
                </div>
                <div className="summary-actions">
                  {/* Your own clip is a paid live check; choose a file again to re-check it. */}
                  {!own && (
                    <button className="btn ghost" onClick={() => start()}>
                      <RotateCcw size={14} aria-hidden /> Run again
                    </button>
                  )}
                  {/* No narration means no subtitles to hand over. */}
                  {vtt.includes("-->") && (
                    <a
                      className={`btn ${pending.length ? "ghost" : "primary"}`}
                      href={vttUrl}
                      download={`${own ? "your-clip" : clip}.corrected.vtt`}
                    >
                      <Download size={14} aria-hidden /> Download subtitles
                    </a>
                  )}
                </div>
              </>
            ) : (
              <div>
                <h1>
                  {stage === "error"
                    ? "The check stopped"
                    : "Checking the video…"}
                </h1>
                <p>
                  {stage === "error"
                    ? errors.at(-1)?.text
                    : claimTotal
                      ? `${claimTotal} claims found. The Editor rules once every source is in.`
                      : "The agents are reading the speech, captions and footage."}
                </p>
              </div>
            )}
          </div>

          {rows.length ? (
            <DeskContext.Provider value={desk}>
              {/* The standard desk draws as soon as claims are found; the Architect's own layout replaces it when ready. */}
              <Renderer
                key={`${run}-${program ? "architect" : "standard"}`}
                library={deskLibrary}
                response={program || FALLBACK_PROGRAM}
                toolProvider={tools}
              />
            </DeskContext.Provider>
          ) : finished ? (
            <p className="no-claims">
              No checkable claims in this clip: nothing it says or shows is a
              fact the agents can look up. Nothing to fix.
            </p>
          ) : (
            stage === "running" && (
              <ol className="claims">
                {Array.from({ length: 3 }, (_, i) => (
                  <li key={i} className="claim skeleton" aria-hidden>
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
              <span className="muted">
                {finished
                  ? "All seven finished"
                  : `${AGENTS.filter((a) => doneFor[a.name]).length} of ${AGENTS.length} done`}
              </span>
            </summary>
            <ol className="timeline">
              {[
                ["Ear", "Eye"],
                ["Claims"],
                ["Trace", "Devil"],
                ["Editor"],
                ["Architect"],
              ].map((step) => (
                <li
                  key={step.join()}
                  className={`step ${step.length > 1 ? "pair" : ""} ${step[0] === "Architect" ? "parallel" : ""}`}
                >
                  {step.map((name) => {
                    const { Icon } = AGENTS.find((a) => a.name === name)!;
                    const { status, note } = agentState(name);
                    return (
                      <div key={name} className={`agent-row ${status}`}>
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
                      </div>
                    );
                  })}
                  {step[0] === "Architect" && (
                    <p className="step-note">
                      Plans the desk from the claims found, while Trace and
                      Devil check them
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </details>
        </section>
      </main>
    </div>
  );
}

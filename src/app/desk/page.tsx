"use client";
import { Renderer } from "@openuidev/react-lang";
import { useMemo, useRef, useState } from "react";
import { DeskContext, deskLibrary } from "@/desk/library";
import { sampleClaims, sampleProgram, sampleVtt } from "@/desk/fixture";
import { patchCue } from "@/desk/vtt";

export default function DeskPage() {
  const video = useRef<HTMLVideoElement>(null);
  const [vtt, setVtt] = useState(sampleVtt);
  const [approved, setApproved] = useState<Set<string>>(new Set());
  // A data URL is identical on server and client, so hydration matches.
  const vttUrl = "data:text/vtt;charset=utf-8," + encodeURIComponent(vtt);
  const tools = useMemo(() => ({ list_claims: async () => ({ rows: sampleClaims }) }), []);

  const desk = {
    approved,
    seek: (t: number) => {
      if (!video.current) return;
      video.current.currentTime = t;
      void video.current.play();
    },
    approve: (id: string) => {
      const c = sampleClaims.find((x) => x.id === id)!;
      setVtt((v) => patchCue(v, c.start, c.fix));
      setApproved((s) => new Set(s).add(id));
    },
  };

  return (
    <main className="desk">
      <video ref={video} src="/demo/test.mp4" controls width={640}>
        <track key={vttUrl} kind="subtitles" src={vttUrl} srcLang="en" label="English" default />
      </video>
      <DeskContext.Provider value={desk}>
        <Renderer library={deskLibrary} response={sampleProgram} toolProvider={tools} />
      </DeskContext.Provider>
      <a href={vttUrl} download="corrected.vtt">Download corrected subtitles</a>
    </main>
  );
}

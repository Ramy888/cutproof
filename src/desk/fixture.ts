// Hand-written stand-ins until Nebius (program) and Monid (claims) keys exist.
export const sampleVtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
The Eiffel Tower opened in 1899.

00:00:05.000 --> 00:00:08.000
It is 330 metres tall.

00:00:09.000 --> 00:00:11.500
Gustave Eiffel designed every part of it himself.
`;

export type Claim = {
  id: string;
  start: number;
  said: string;
  verdict: "contradicted" | "supported" | "disputed";
  fix: string;
};

export const sampleClaims: Claim[] = [
  { id: "c1", start: 1, said: "The Eiffel Tower opened in 1899.", verdict: "contradicted", fix: "The Eiffel Tower opened in 1889." },
  { id: "c2", start: 5, said: "It is 330 metres tall.", verdict: "supported", fix: "" },
  { id: "c3", start: 9, said: "Gustave Eiffel designed every part of it himself.", verdict: "disputed", fix: "Engineers in Gustave Eiffel's company designed it." },
];

// What the Architect agent will write. Claims arrive through Query, so OpenUI provenance can trace them.
export const sampleProgram = `root = Desk("Fact check: eiffel.mp4", timeline)
claims = Query("list_claims", {}, {rows: []})
timeline = ClaimTimeline(claims.rows)`;

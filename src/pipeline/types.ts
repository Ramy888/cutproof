export type Sentence = { start: number; end: number; text: string };

export type Evidence = {
  agent: "Trace" | "Devil";
  provider: string;
  url: string;
  title: string;
  quote: string;
};

export type Receipt = {
  agent: string;
  provider: string;
  endpoint: string;
  cost: number;
  ms: number;
  cached: boolean;
};

export type Verdict = "contradicted" | "supported" | "disputed";

export type Claim = {
  id: string;
  start: number;
  end: number;
  said: string;
  kind: string;
  verdict: Verdict;
  reason: string;
  fix: string;
  evidence: Evidence[];
};

/** One line of the live agent log. */
export type AgentEvent =
  | { type: "log"; agent: string; text: string }
  | { type: "receipt"; receipt: Receipt }
  | { type: "transcript"; sentences: Sentence[] }
  | { type: "found"; claims: Pick<Claim, "id" | "start" | "said" | "kind">[] }
  | { type: "claims"; claims: Claim[] }
  | { type: "program"; program: string }
  | { type: "error"; text: string }
  | { type: "done"; cost: number };

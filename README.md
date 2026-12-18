# CUTPROOF

**A fact-check desk for video.** Seven agents check every factual claim in a clip, spoken, captioned or shown, against cited sources, and a person approves each fix before it reaches the subtitles.

Built for Burn The Chat (OpenUI Buildathon): the result is a working desk, not a chat.

## The agents

| Agent | Job | Runs on |
|---|---|---|
| Ear | turns the narration into timed sentences | AssemblyAI |
| Eye | reads captions burned into the picture (any language, with an English translation) and what the footage presents as real; these claims get a suggested correction for the edit, not a subtitle change | Nebius Token Factory (Kimi-K3 vision) |
| Claims | picks the checkable claims, word for word | Nebius Token Factory |
| Trace | searches, then reads the top pages | Monid (search1api, Tavily) |
| Devil | looks for disagreement from a different provider | Monid (Exa) |
| Editor | rules only from evidence it cites; uncited rulings stay "disputed" | Nebius Token Factory |
| Architect | writes the desk's layout in OpenUI Lang; claims and costs arrive only through `Query`, so every value traces to a tool call | Nebius Token Factory + OpenUI |

The Architect's program is parsed and checked on the server (root, references, both queries, no hand-written verdicts) before it is shown; a failing program falls back to the standard desk.

## Tested on real viral clips

Three short clips from social media with no narration at all, so every claim came from the Eye. Expected verdicts were written down before the first run.

| Clip | Claim the desk found | Verdict | Cited |
|---|---|---|---|
| Flooded airport captioned "Shamshabad, Hyderabad" | the footage shows Hyderabad's airport flooded | Contradicted | Factly and Alt News fact-checks: an older video from elsewhere |
| Eiffel Tower on fire at night (a VFX artist's clip) | flames and smoke pour from the tower | Contradicted | AFP and Reuters fact-checks of burning-tower fakes |
| Arabic caption "the kite bird that causes forest fires every year in Australia" | kites cause Australia's forest fires every year | Unresolved | the 2017 Journal of Ethnobiology study and Audubon: kites spread existing fires; "cause every year" is not established |

All three matched the expected outcome. The three runs cost $0.03 in Monid lookups together. The clips are not in this repository.

## Money

Every Monid call has a cap just above its measured price, and each run has a $0.10 budget that parallel calls reserve against before they start. A claim that cannot be checked shows as "not checked" instead of sinking the run. The receipts panel lists every paid call.

The public site replays a real recorded run (`src/generated/runs/`), labelled with its date, so visitors cannot drain the wallet. Live runs need `ALLOW_LIVE=1` on the server.

## Run it

```bash
npm install
npm run dev                       # the desk, replaying the recorded run
cp .env.example .env              # add keys for live runs and scripts
npm run pipeline -- paris-tour    # run all agents in the terminal (add --record to save a replay; FRESH=1 skips the cache)
npm run check:nebius              # does the Architect still write a valid desk?
npm test
```

The demo clip `public/demo/paris-tour.mp4` is synthetic: a computer voice reading four claims, two of them deliberately wrong.

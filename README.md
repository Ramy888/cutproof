# CUTPROOF

**A fact-check desk for video.** Seven agents check every factual claim in a clip, spoken, captioned or shown, against cited sources, and a person approves each fix before it reaches the subtitles.

Built for Burn The Chat (OpenUI Buildathon): the result is a working desk, not a chat. Try it at **https://cutproof-mu.vercel.app**: replay the sample, or check your own clip of up to 30 seconds live (the video file stays on your device; only 6 frames and its sound are sent).

**Why it matters:** a video of a flooded airport went viral as Hyderabad's Shamshabad airport. Fact-checkers at BOOM and Alt News later traced it to Mexico City's airport in 2017, after it had already spread. CUTPROOF's agents reached the same verdict on that clip, citing those fact-checks, in 29 seconds for less than one cent: anyone about to repost it could have checked first.

![The desk after a check: the Architect's sections, a contradicted claim with its quoted sources and the proposed subtitle fix](docs/desk.png)

```mermaid
flowchart LR
  V[Video] --> Ear[Ear: speech] & Eye[Eye: captions and footage]
  Ear & Eye --> Claims
  Claims --> Trace & Devil
  Trace -- Monid: Search1API, Tavily --> Editor
  Devil -- Monid: Exa --> Editor
  Editor --> You{You approve each fix}
  You --> VTT[Corrected subtitles]
  Architect[Architect: OpenUI Lang] -. lays out .-> Desk[The desk]
  Editor -. verdicts via Query .-> Desk
```

## The agents

| Agent | Job | Runs on |
|---|---|---|
| Ear | turns the narration into timed sentences | AssemblyAI |
| Eye | reads captions burned into the picture (any language, with an English translation) and what the footage presents as real; these claims get a suggested correction for the edit, not a subtitle change | Nebius Token Factory (Kimi-K3 vision) |
| Claims | picks the checkable claims, word for word | Nebius Token Factory |
| Trace | searches, then reads the top pages | Monid (search1api, Tavily) |
| Devil | looks for disagreement from a different provider | Monid (Exa) |
| Editor | rules only from evidence it cites; uncited rulings stay "disputed" | Nebius Token Factory |
| Architect | once the claims are found, plans this clip's desk in OpenUI Lang: sections built with `@Filter` and `@Sort` over `Query` results (for example "decide first", "fixed in the edit", "holds up"), each with a note on how that kind of claim gets fixed | Nebius Token Factory + OpenUI |

**How OpenUI draws the desk.** The page renders the standard desk with OpenUI's `Renderer` as soon as claims are found; each card reads "Checking" with its agents' live progress. Its `Query` calls refresh every second, so cards fill in as each ruling lands, and the Architect's own layout replaces the standard one when it is ready. Every value on the desk comes from a tool call (`list_claims`, `list_receipts`), never from the model's text.

The Architect's program is parsed and checked on the server before it is shown: root and references valid, claim cards and receipts present, both queries refreshing, no hand-written verdicts. A failing program falls back to the standard desk. Two safety nets hold in the browser whatever the layout: a claim two sections match shows once, in the first, and a claim no section matches is shown under "Other claims".

## Tested on real viral clips

Three short clips from social media with no narration at all, so every claim came from the Eye. Expected verdicts were written down before the first run. After those first runs, three prompt rules changed (source reliability, tolerance for approximate figures, footage stated without hedging), and all clips were run again on the final code.

| Clip | Claim the desk found | Verdict | Cited |
|---|---|---|---|
| Flooded airport captioned "Shamshabad, Hyderabad" | the footage shows Hyderabad's airport flooded | Contradicted | BOOM and Alt News fact-checks: a 2017 video from Mexico City's airport |
| Eiffel Tower on fire at night (a VFX artist's clip) | flames and smoke pour from the tower | Contradicted | Reuters and NDTV fact-checks: earlier "tower on fire" images were fake or smoke from a nearby fire |
| Arabic caption "the kite bird that causes forest fires every year in Australia" | kites cause Australia's forest fires every year | Unresolved | Audubon, BirdNote and National Geographic: kites spread existing fires; "cause every year" is not established. A second claim from the footage (a raptor spreading fire in grass) is supported by the 2017 Journal of Ethnobiology study |

All three matched the expected outcome. The three runs cost $0.03 in Monid lookups together. The clips are not in this repository.

## Money

Every Monid call has a cap just above its measured price, and each run has a $0.10 budget that parallel calls reserve against before they start. A claim that cannot be checked shows as "not checked" instead of sinking the run. The receipts panel lists every paid call.

The sample on the public site replays a real recorded run (`src/generated/runs/`), labelled with its date, so it costs nothing to watch. The recorded runs' layouts were made by re-running only the Architect on their recorded claims (`scripts/respin-architect.mts`); verdicts, sources and costs are as recorded.

Checking your own clip spends real money, so `/api/check` is capped: it is off unless `ALLOW_UPLOAD=1`, takes only JPEG frames and up to 30 s of 16 kHz mono WAV, and stops for good once the Monid wallet falls to `UPLOAD_WALLET_FLOOR`: on the public site that leaves about $2 of evidence lookups for visitors, roughly 50 checks, after which only the recorded sample works. One clip at a time and 3 a day per address are softer limits, kept per server instance. Speech and vision calls are paid from separate prepaid balances (AssemblyAI, Nebius) and are not counted by the floor. A check of the sample clip on the live site cost $0.039 in Monid lookups.

## Run it

```bash
npm install
npm run dev                       # the desk, replaying the recorded run
cp .env.example .env              # add keys for live runs and scripts
npm run pipeline -- paris-tour    # run all agents in the terminal (add --record to save a replay; FRESH=1 skips the cache)
npm run check:nebius              # does the Architect still write a valid desk?
npm test
```

The demo clip `public/demo/paris-tour.mp4` is staged: free Pexels stock footage of Paris, a computer voice reading four claims, and one caption burned into the picture. Three of the five claims are deliberately wrong (the 1899 opening, "Eiffel alone", and the caption's "repainted every 20 years"; it is every 7).

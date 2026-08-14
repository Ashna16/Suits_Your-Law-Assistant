# Sentinel

Tells an immigration case-holder whether a piece of news actually affects *their*
case — checked against live web sources, reasoned against their own case file.

## Run

```bash
npm install
cp .env.example .env   # add keys; blank keys fall back to an offline stub
npm run dev            # web on :5173, API on :8787
```

## What's built

| Layer | Capability |
| --- | --- |
| 1 | Claim → 5-stage pipeline → grounded verdict, with live node states |
| 2 | Two cases (Canada Express Entry, US I-485) through one pipeline, preloaded example claims |
| 3 | Server-side JSON store + lawyer dashboard |
| 4 | Proactive monitor run that alerts only when the case is actually affected |
| 5 | Enterprise view: data boundary, spec guardrails, dependency scan, metered usage |

## Architecture

```
web/                React UI — Broadsheet design system: the floor (left), the sandbox (right),
                    counsel desk and enterprise views
web/src/components/Floor.jsx     five CSS-box stations + execution log + usage ledger
web/src/components/Lawyer.jsx    the walking figure, positioned from real stage events
web/src/components/Sandbox.jsx   case file with per-field release tags + transcript
web/src/components/Desk.jsx      counsel / enterprise list view + trust panels
server/index.js     Express; /api/analyze and /api/simulate-event stream pipeline events as SSE
server/pipeline.js  The 5 stages; emits state as each step actually executes
server/reasoner.js  Prompt + verdict schema + deterministic local fallback reasoner
server/matchers.js  Per-country relevance rules (CA / US)
server/store.js     Case records, history, alerts — persisted to server/data/store.json
server/security.js  Dependency scan (Snyk with token, else npm audit)
server/spec.js      Serves the living spec that the enterprise view renders
sentinel.pipe       RocketRide pipeline (open in VS Code — renders on the visual canvas)
docs/forge/         Living spec + the intent brief to paste into Opsera Forge
```

**Pipeline:** Ingest Claim → Web Verify → Match to Case File → Risk Assess → Verdict.
Node states come from backend `stage` events, not timers. The character reads the
same event stream, so it stands at whichever stage is genuinely running.

**Data boundary:** each case declares a `released` whitelist. `redactedProjection()`
in `server/store.js` enforces it, so only 4 of 19 fields (CA) / 4 of 21 (US) ever
reach a model — never the name, employer, counsel, passport/UCI or receipt number.
The release tags beside each field in the sandbox are read from that same list, and
the RocketRide pipeline's HTTP tool fetches the identical projection from
`/api/cases/:id/redacted`.

**Design:** rebuilt to the Broadsheet handoff — newsprint ground, Source Serif 4,
process cyan as the live ink and magenta as the verdict spot. Every prop and the
lawyer are CSS boxes; there are no images or icon fonts. The handoff's prototype
faked the pipeline with 980ms timers; this build drives the same visuals from real
SSE stage events instead.

**Degradation:** any provider failure falls back to the offline stub and is
labelled "offline fallback in use". The demo never dies on a bad key, and never
pretends a stub result was live.

## Sponsor integrations

- **RocketRide** — `sentinel.pipe`, 7 components, validated against the rules
  shipped in the VS Code extension and confirmed to start on the real engine
  (`client.use()` returns a task token). `agent_rocketride` orchestrates
  `llm_openai`, `memory_internal`, `tool_daytona` (isolated risk arithmetic) and
  `tool_http_request`, which calls this repo's own API for both Web Verify
  (`/api/search`) and Match to Case File (`/api/cases/:id/redacted`) — so the
  pipeline needs no search key of its own and the redaction boundary is the same
  one the in-app path uses.

  **Run it from VS Code, not the cloud builder.** The pipeline calls
  `http://localhost:8787`, which a cloud engine cannot reach.
  `.vscode/settings.json` already pins the extension to its local engine.

  ```bash
  npm run dev                 # Sentinel API must be up first
  # then in VS Code: open sentinel.pipe, press ▶ on chat_1
  ```

  `scripts/run-pipe.js` executes the same pipeline headlessly against whatever
  engine `ROCKETRIDE_URI` points at.
- **Linkup / Tavily / Brave / Serper / Exa / Perplexity** — the fact-verification
  step. Linkup takes precedence when `LINKUP_API_KEY` is set: `POST /v1/search`,
  `outputType: searchResults`, results normalised from `{name, url, content}`.
- **Daytona** — live in two places. In-app, `server/providers/sandbox.js` runs the
  decisive comparison (CRS vs draw cut-off, priority date vs visa-bulletin date)
  inside a real Daytona sandbox during Risk Assess: the numbers come from
  third-party pages, so the evaluation is isolated from the API process. The
  sandbox is created lazily and reused warm (~1.2s cold, ~175ms warm) and torn
  down on shutdown. Also declared as `tool_daytona` in the RocketRide pipeline.
- **Snyk** — set `SNYK_TOKEN` and the enterprise view's scan switches from
  `npm audit` to Snyk Open Source automatically.
- **Usage metering (the Flexprice hook)** — one `sentinel.case_check` event per
  run, appended to `server/data/usage-log.jsonl`, summarised at `/api/usage` and
  rendered in the floor's usage ledger + the enterprise metering panel. Each
  event carries `search_calls`, `llm_calls`, `sandbox_calls`, `fields_released`
  and wall time — the shape a usage-based billing provider ingests. Pricing is
  computed client-side at $0.42/run; no billing provider is called, so nothing
  claims to be a live Flexprice integration.
- **Opsera Forge** — `docs/forge/INTENT.md` is the intent brief to paste into
  Forge; `docs/forge/sentinel.spec.yaml` is the living spec, served at
  `/api/spec` and rendered in the enterprise view.

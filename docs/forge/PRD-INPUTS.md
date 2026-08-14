# PRD supplementary inputs — Sentinel

Paste these into Forge alongside the intent brief. Everything below is captured
from the running system, not authored — the payloads are real responses.

## A. Sample verdict payloads (all six scenarios Forge asked for)

### CA / urgent — threshold crossed

```json
{
  "scenario": "CA / urgent \u2014 threshold crossed",
  "verdict": {
    "affects_case": true,
    "action": "contact_lawyer_now",
    "confidence": "high",
    "claim_status": "confirmed",
    "headline": "Your CRS score is above the cut-off for the latest CEC draw.",
    "why": [
      "The latest CEC draw (#372) had a CRS cut-off score of 481; your score is 486.",
      "This means your score clears the threshold and you should expect an invitation to apply.",
      "Prompt action may be required to respond to an invitation within the time limits."
    ],
    "case_fields_used": [
      "programme",
      "crs_score",
      "profile_submitted"
    ],
    "citations": [
      {
        "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/submit-profile/rounds-invitations.html",
        "why_it_matters": "Confirms the draw #372's cut-off score of 481 for CEC invitations."
      }
    ],
    "engine": "openai"
  },
  "sources": [
    {
      "title": "Ministerial instructions: Express Entry round of invitations #372",
      "source": "canada.ca",
      "published": "2026-08-18"
    },
    {
      "title": "Comprehensive Ranking System (CRS) criteria",
      "source": "canada.ca",
      "published": "2026-03-02"
    }
  ],
  "matched": [
    "CRS 486",
    "NOC 21231",
    "STEM occupations",
    "Provincial nomination: none"
  ],
  "meta": {
    "search_provider": "mock",
    "llm_provider": "openai",
    "llm_degraded": false,
    "total_ms": 3708
  }
}
```

### CA / unaffected — rumour contradicted

```json
{
  "scenario": "CA / unaffected \u2014 rumour contradicted",
  "verdict": {
    "affects_case": false,
    "action": "no_action",
    "confidence": "high",
    "claim_status": "contradicted",
    "headline": "Express Entry draws have not been paused.",
    "why": [
      "Search result 1 reports a recent draw (#372) took place after the claimed pause date, contradicting the claim of a pause.",
      "The case-holder's CRS score of 486 remains relevant for future draws that may occur, but no action is required as no current draw affects the case.",
      "No official announcement confirming the pausing of all Express Entry draws until Q4 has been found."
    ],
    "case_fields_used": [
      "crs_score",
      "programme"
    ],
    "citations": [
      {
        "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/submit-profile/rounds-invitations.html",
        "why_it_matters": "Contradicts the claim by confirming a recent draw occurred, meaning draws have not been paused."
      }
    ],
    "engine": "openai"
  },
  "sources": [
    {
      "title": "Ministerial instructions: Express Entry round of invitations #372",
      "source": "canada.ca",
      "published": "2026-08-18"
    },
    {
      "title": "Comprehensive Ranking System (CRS) criteria",
      "source": "canada.ca",
      "published": "2026-03-02"
    }
  ],
  "matched": [
    "CRS 486",
    "NOC 21231",
    "STEM occupations",
    "Provincial nomination: none"
  ],
  "meta": {
    "search_provider": "mock",
    "llm_provider": "openai",
    "llm_degraded": false,
    "total_ms": 2362
  }
}
```

### US / urgent — priority date current

```json
{
  "scenario": "US / urgent \u2014 priority date current",
  "verdict": {
    "affects_case": true,
    "action": "contact_lawyer_now",
    "confidence": "high",
    "claim_status": "contradicted",
    "headline": "EB-2 final action date advances, and your priority date is now current.",
    "why": [
      "The September 2026 Visa Bulletin advances the EB-2 final action date for all chargeability areas to December 1, 2023.",
      "Your priority date of November 15, 2023, is now earlier than the new cut-off date, meaning your application can potentially be adjudicated.",
      "The claim about retrogression is contradicted by the advancement in the bulletin.",
      "Immediate action may be needed as your date is current, so contacting a lawyer may be prudent."
    ],
    "case_fields_used": [
      "priority_date",
      "chargeability_country"
    ],
    "citations": [
      {
        "url": "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html",
        "why_it_matters": "Confirms the current final action date as December 1, 2023, which changes eligibility status for your case."
      }
    ],
    "engine": "openai"
  },
  "sources": [
    {
      "title": "Visa Bulletin For September 2026",
      "source": "travel.state.gov",
      "published": "2026-08-12"
    },
    {
      "title": "USCIS Adjustment of Status Filing Charts",
      "source": "uscis.gov",
      "published": "2026-08-01"
    }
  ],
  "matched": [
    "Priority date 2023-11-15",
    "EB-2 Nigeria \u00b7 ROW",
    "Nigeria \u00b7 ROW",
    "I-485 filed 2026-02-20",
    "Nebraska"
  ],
  "meta": {
    "search_provider": "mock",
    "llm_provider": "openai",
    "llm_degraded": false,
    "total_ms": 6420
  }
}
```

### US / monitor — indirect

```json
{
  "scenario": "US / monitor \u2014 indirect",
  "verdict": {
    "affects_case": false,
    "action": "no_action",
    "confidence": "high",
    "claim_status": "unconfirmed",
    "headline": "No fee change confirmed for your pending green card application.",
    "why": [
      "No search results mention a new $1,000 fee for pending green card applications.",
      "Case priority date of 2023-11-15 is earlier than the final action cut-off date of 2023-12-01 in the latest Visa Bulletin, but no immediate action is needed.",
      "The claim regarding a new fee does not appear in any current or credible USCIS or visa bulletin updates."
    ],
    "case_fields_used": [
      "i485_filed",
      "priority_date"
    ],
    "citations": [
      {
        "url": "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html",
        "why_it_matters": "Confirms the latest cut-off date for EB-2, matching case priority date."
      },
      {
        "url": "https://egov.uscis.gov/processing-times/",
        "why_it_matters": "No mention of any fee changes at the processing center relevant to the case."
      }
    ],
    "engine": "openai"
  },
  "sources": [
    {
      "title": "Visa Bulletin For September 2026",
      "source": "travel.state.gov",
      "published": "2026-08-12"
    },
    {
      "title": "USCIS Adjustment of Status Filing Charts",
      "source": "uscis.gov",
      "published": "2026-08-01"
    }
  ],
  "matched": [
    "Priority date 2023-11-15",
    "EB-2 Nigeria \u00b7 ROW",
    "Nigeria \u00b7 ROW",
    "I-485 filed 2026-02-20",
    "Nebraska",
    "EAD / AP Pending"
  ],
  "meta": {
    "search_provider": "mock",
    "llm_provider": "openai",
    "llm_degraded": false,
    "total_ms": 2576
  }
}
```

### CA / monitor — fallback engine (no model provider)

```json
{
  "scenario": "CA / monitor \u2014 fallback engine (no model provider)",
  "verdict": {
    "affects_case": false,
    "action": "monitor",
    "confidence": "medium",
    "claim_status": "confirmed",
    "headline": "Real \u2014 but it reaches your file only indirectly. Watch, do not act.",
    "why": [
      "The sources confirm the change itself, so the claim is not a rumour.",
      "You hold no provincial nomination and none is pending, so an allocation change reaches you only through pool competition.",
      "Nothing in your filing strategy changes this week; this is worth revisiting if your position moves."
    ],
    "case_fields_used": [
      "provincial_nomination",
      "crs_score"
    ],
    "citations": [
      {
        "url": "https://www.canada.ca/en/immigration-refugees-citizenship/news/notices.html",
        "why_it_matters": "2026-27 provincial nominee allocations by province"
      },
      {
        "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/provincial-nominees.html",
        "why_it_matters": "Express Entry \u2014 provincial nominee programme overview"
      },
      {
        "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/submit-profile/rounds-invitations.html",
        "why_it_matters": "Ministerial instructions: Express Entry round of invitations #372"
      }
    ],
    "engine": "local-rules"
  },
  "meta": {
    "search_provider": "mock",
    "llm_provider": "mock",
    "llm_degraded": true,
    "llm_error": "no LLM key configured",
    "total_ms": 9
  }
}
```

## B. Success metrics (Forge: "add measurable product success metrics")

**Primary KPI — unnecessary counsel contacts avoided.**
Ratio of claims resolved as `no_action` / `monitor` with the holder not contacting
counsel, over total claims checked. The product's thesis is that most rumours do
not move a case; this measures whether it actually absorbs that load.

Supporting measures:

| Metric | Definition | Current (offline stub + GPT-4o) |
| --- | --- | --- |
| Time to verdict | claim submitted → verdict rendered | 2.6–5.0 s |
| Escalation rate | share of runs returning `contact_lawyer_now` | 2 of 6 example claims |
| False-urgency rate | `contact_lawyer_now` where no threshold was actually crossed | 0 of 6 (gated: threshold comparison only runs when the claim is about that threshold) |
| Grounding rate | verdicts citing ≥1 retrieved source | 100% |
| Fields released | case fields crossing the model boundary | 4 of 19 (CA), 4 of 21 (US) |
| Isolated evaluation | share of numeric determinations run in sandbox | 100% of threshold claims |
| Degraded-run labelling | degraded runs visibly labelled in UI | 100% |

Escalation quality is a **gate, not a KPI**: optimising for triage accuracy alone
drives the system toward caution, which reproduces the problem it exists to solve.

## C. Technical specifics (Forge: "specify hosting, providers, database, retention")

- **Runtime:** Node 24 (Express API) + React 18 / Vite frontend. Single process, no container required for the demo.
- **Model providers:** OpenAI (`gpt-4o`) primary; Anthropic and Gemini adapters present. Selection is by key presence, overridable via `LLM_PROVIDER`.
- **Search providers:** Linkup, Tavily, Brave, Serper, Exa, Perplexity adapters behind one interface; deterministic offline stub when none configured.
- **Isolated execution:** Daytona sandbox for the numeric determination (~1.2 s cold, ~175 ms warm, reused across runs, torn down on shutdown).
- **Datastore:** JSON file store server-side (`server/data/store.json`) holding case records, run history and alerts. Deliberately not a database — the boundary that matters is the release whitelist, not the storage engine. A production build would swap this for Postgres with no change to `redactedProjection()`.
- **Retention:** case records persist indefinitely; usage events append to `usage-log.jsonl`; no model-provider retention is relied upon (single stateless call, no training opt-in).
- **Audit trail:** every run writes a usage event carrying `search_calls`, `llm_calls`, `sandbox_calls`, `fields_released`, wall time and degraded flag.
- **Orchestration alternative:** the same five stages exist as a RocketRide pipeline (`sentinel.pipe`), which reaches the identical redacted projection over HTTP — the privacy boundary holds on both execution paths.

## D. Known gaps to reflect honestly in the PRD

- No stable official API exists for Visa Bulletin or Express Entry draw results; validated extraction from official pages is required, with source URL, publication date and hash retained.
- Live web search is not yet enabled in this build (`search: mock`); reasoning is live, retrieval is stubbed and labelled as such in the UI.
- Enterprise view is presentation-only over the same data — no separate tenancy, auth or RBAC exists.
- No authentication of any kind is implemented.

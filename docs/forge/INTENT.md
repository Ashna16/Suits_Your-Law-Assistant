# Forge intent brief — Sentinel

Paste the block below into Forge's **Intent Analysis** step at
https://hackathon.softwareforge.ai (sign-in required — do that yourself; this
repo holds no credentials).

Forge then produces PRD → Architecture → User Stories. Save each output into
this folder as `PRD.md`, `ARCHITECTURE.md`, `USER-STORIES.md` so the generated
artifacts sit beside the hand-written living spec (`sentinel.spec.yaml`) and can
be diffed against what was actually built.

---

## Intent (paste this)

Build Sentinel, an AI system that tells a person with a pending immigration case
whether a piece of news or a policy rumour actually affects their specific case.

The problem: someone waiting on Canadian Express Entry or a US employment-based
green card sees a headline, a forum post, or a forwarded WhatsApp message. They
cannot tell whether it changes anything for them. Today they either panic-email
their lawyer over every rumour, or they ignore something that genuinely mattered.
Lawyers absorb the cost of the first; clients absorb the cost of the second.

Sentinel takes the claim, verifies it against live official sources (IRCC and
canada.ca for Canada; USCIS, travel.state.gov and the Visa Bulletin for the US),
compares the verified findings against that person's own case attributes, and
returns a structured verdict: does this affect your case, why in plain English,
and what to do — no action, monitor, or contact your lawyer now.

Three audiences share one engine:
- The case-holder, who asks questions about their own case.
- The immigration lawyer, who holds many cases and needs to see at a glance
  which ones moved today.
- The enterprise, which has immigration-dependent hires and cannot send case
  details to a public LLM.

Hard constraints that must survive into the architecture:
1. Applicant identity — name, employer, role, receipt numbers — must never be
   included in any payload sent to a model provider. Only a redacted case
   projection (programme, status, dates, scores, exposure) may cross that
   boundary. This is a structural requirement, not a policy note.
2. Case records are held server-side. Clients receive endpoint responses only.
3. Every factual statement in a verdict must be grounded in a retrieved source.
   The system must never invent a policy, date, draw, or cut-off score.
4. The system must not manufacture urgency. General programme news that does not
   move this person's position is explicitly "does not affect your case".
   Escalation is reserved for a real, time-sensitive change.
5. When a provider is unavailable the system degrades to a deterministic local
   reasoner and labels the result as a fallback. It must never present stub
   output as live.
6. Sentinel triages whether legal advice is needed. It does not give legal advice.

Processing runs as five observable stages — Ingest Claim, Web Verify, Match to
Case File, Risk Assess, Verdict — whose state is emitted by the backend as each
stage actually executes, so the user can watch the reasoning happen rather than
being shown a spinner.

Proactive mode runs the identical pipeline on a system trigger (a new draw, a new
Visa Bulletin) and raises an alert only when the verdict says the case is
affected.

---

## What Forge output should be checked against

`sentinel.spec.yaml` in this folder is the living spec written before/alongside
the implementation, and every guardrail in it names the file that enforces it.
It is served at `GET /api/spec` and rendered in the app's Enterprise view, so the
guardrails shown in the UI are read from the spec rather than retyped.

When Forge returns its PRD and architecture, the useful exercise is the diff:
where Forge's generated requirements exceed what was built, that gap is the
backlog.

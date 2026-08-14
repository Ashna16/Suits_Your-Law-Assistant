import { llmJson } from './providers/llm.js';
import { assertRedacted } from './privacy.js';

export const VERDICT_SCHEMA = {
  affects_case: 'boolean',
  confidence: 'high | medium | low',
  claim_status: 'confirmed | partially_confirmed | unconfirmed | contradicted',
  action: 'no_action | monitor | contact_lawyer_now',
  headline: 'one short sentence, plain English, addressed to the case-holder',
  why: 'array of 2-4 plain-English bullet strings tying the finding to specific case fields',
  case_fields_used: 'array of case field names the reasoning actually depended on',
  citations: 'array of {url, why_it_matters}',
};

const SYSTEM = `You are Sentinel, an immigration-case impact analyst.

You are given (a) a claim or news headline a case-holder encountered, and (b) verified
web search results from a live search, and (c) a REDACTED projection of one immigration
case file. You never see the person's identity — only case attributes.

Your job: decide whether this claim, as supported (or not) by the search results,
actually changes anything for THIS case.

Rules:
- Ground every factual statement in the supplied search results. If the results do not
  support the claim, say so and set claim_status accordingly. Never invent a policy,
  a date, a draw, or a cut-off score.
- Compare concrete numbers where they exist (e.g. a draw cut-off vs the case's CRS score)
  and show the comparison in plain language.
- "affects_case" means the case-holder's position, timeline, eligibility or required
  action changes. General news about the programme that does not move their position
  is NOT an effect — say so plainly. Do not manufacture urgency.
- The action must follow from affects_case. If affects_case is true, action MUST be
  "monitor" or "contact_lawyer_now" — never "no_action". "no_action" is only valid
  when affects_case is false.
- Use "contact_lawyer_now" when a published threshold has actually been crossed for
  this case — a draw cut-off at or below their score, a priority date becoming
  current, a filing window opening or closing. Those are time-sensitive by nature:
  the holder may need to act within days, and that is precisely when counsel is
  worth the call. Use "monitor" for a trend that could matter soon but requires
  nothing this week. Use "no_action" when nothing about their position moved.
- You are not giving legal advice; you are triaging whether legal advice is needed.
- Reply with a single JSON object and nothing else.`;

function buildUserPrompt({ claim, caseProjection, searchResults, computation, today }) {
  const sources = searchResults
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}\n    url: ${r.url}\n    published: ${r.published || 'unknown'}\n    excerpt: ${(r.snippet || '').slice(0, 700)}`,
    )
    .join('\n\n');

  return `TODAY: ${today}

CLAIM FROM THE CASE-HOLDER:
"""${claim}"""

LIVE SEARCH RESULTS:
${sources || '(no results returned)'}

REDACTED CASE FILE:
${JSON.stringify(caseProjection, null, 2)}
${
  computation
    ? `
VERIFIED COMPUTATION — this comparison was executed deterministically in an
${computation.isolated ? `isolated ${computation.provider} sandbox` : 'in-process fallback'}, not by a model. Treat it as
authoritative and do not recompute or contradict it:
${JSON.stringify(computation, null, 2)}
`
    : ''
}

Return JSON with exactly these keys:
${JSON.stringify(VERDICT_SCHEMA, null, 2)}`;
}

// ---------------------------------------------------------------------------
// Deterministic local reasoner. Used when no LLM key is configured or the LLM
// call fails. Rule-based, grounded in the same search snippets, so the demo
// still produces a defensible verdict instead of an error card.
// ---------------------------------------------------------------------------
function localReasoner({ claim, caseFile, searchResults, computation }) {
  const text = searchResults.map((r) => `${r.title} ${r.snippet}`).join(' ');
  const claimLc = claim.toLowerCase();
  const citations = searchResults.slice(0, 3).map((r) => ({
    url: r.url,
    why_it_matters: r.title,
  }));

  // A "the programme is being cancelled/suspended" claim is not answered by
  // date or score arithmetic — it's answered by whether official sources show
  // the change at all.
  // Stems, not whole words — "pausing", "suspended" and "freezes" must all hit.
  const isProgrammeChangeClaim =
    /(abolish|cancel|suspend|freez|scrap|halt|paus|shut ?down|discontinu|injunction|moratorium)/i.test(claimLc) ||
    /\bend(s|ed|ing)?\b/i.test(claimLc);

  // The sandbox already did the arithmetic — use its result rather than
  // recomputing it here, so the isolated evaluation is the one that decides.
  if (computation && !isProgrammeChangeClaim) {
    const where = computation.isolated ? `isolated ${computation.provider} sandbox` : 'in-process fallback';
    if (computation.kind === 'crs') {
      const { mine, cutoff, clears, gap } = computation;
      return {
        affects_case: clears,
        confidence: 'medium',
        claim_status: 'partially_confirmed',
        headline: clears
          ? `A draw cut-off of ${cutoff} is at or below your CRS of ${mine} — you may have been in range.`
          : `The cut-off reported (${cutoff}) is ${gap} points above your CRS of ${mine}, so this round did not reach you.`,
        why: [
          `Your profile scores CRS ${mine}; the sources report a cut-off of ${cutoff}.`,
          clears
            ? 'Being at or above the cut-off means an invitation may have issued or is imminent — confirm in your IRCC account today.'
            : `You are ${gap} points short for this round, so your pool position is unchanged by it.`,
          `The comparison was computed in an ${where}, not inferred by a model.`,
        ],
        case_fields_used: ['crs_score', 'noc_code', 'programme'],
        citations,
        _engine: 'local-rules',
      };
    }
    const { mine, cutoff, clears, gapDays } = computation;
    return {
      affects_case: clears,
      confidence: 'medium',
      claim_status: 'partially_confirmed',
      headline: clears
        ? `Your priority date of ${mine} is now ahead of the published cut-off (${cutoff}) — your case is current.`
        : `The published cut-off (${cutoff}) is still earlier than your priority date of ${mine}, so you remain in the queue.`,
      why: [
        `Your ${caseFile.facts.category ?? 'employment-based'} priority date is ${mine}; the sources show a cut-off of ${cutoff}.`,
        clears
          ? 'A visa number may now be available to you — this is the point at which timing actually matters.'
          : `You are ${Math.abs(gapDays)} days behind the cut-off; until it passes your date, your filing simply waits.`,
        `The date comparison was computed in an ${where}, not inferred by a model.`,
      ],
      case_fields_used: ['priority_date', 'category', 'i485_filed'],
      citations,
      _engine: 'local-rules',
    };
  }

  // Only reach for arithmetic when the claim is actually about the number.
  // A fee change or an allocation cut is not answered by a date comparison.
  const claimAboutDates = /bulletin|priority date|final action|dates for filing|retrogress|current|advance/i.test(
    claimLc,
  );
  const claimAboutDraw = /crs|draw|cut ?off|cutoff|score|round|ita\b|invitation/i.test(claimLc);

  // --- US: priority date vs published cut-off date ---
  const pd = caseFile.facts?.priority_date;
  if (!isProgrammeChangeClaim && claimAboutDates && caseFile.country === 'US' && pd) {
    // Visa Bulletin dates render as 15JAN2014 / 01SEP2014.
    const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
    const cut = [...text.matchAll(/(\d{2})([A-Z]{3})(\d{4})/g)]
      .map((m) => (MONTHS[m[2]] === undefined ? null : new Date(Date.UTC(+m[3], MONTHS[m[2]], +m[1]))))
      .filter(Boolean)
      .sort((a, b) => a - b);
    if (cut.length) {
      const mine = new Date(`${pd}T00:00:00Z`);
      const earliest = cut[0];
      const isCurrent = mine < earliest;
      const iso = (d) => d.toISOString().slice(0, 10);
      return {
        affects_case: isCurrent,
        confidence: 'medium',
        claim_status: 'partially_confirmed',
        headline: isCurrent
          ? `Your priority date of ${pd} is now ahead of the published cut-off (${iso(earliest)}) — your case is current.`
          : `The published cut-off (${iso(earliest)}) is still earlier than your priority date of ${pd}, so you remain in the queue.`,
        why: [
          `Your ${caseFile.facts.category} ${caseFile.facts.chargeability_country} priority date is ${pd}; the sources show a cut-off of ${iso(earliest)}.`,
          isCurrent
            ? 'A visa number may now be available to you — this is the point at which timing actually matters.'
            : 'Until the cut-off passes your priority date, your I-485 simply waits; nothing is required of you.',
          `Your I-485 filed ${caseFile.facts.i485_filed} stays pending at the ${caseFile.facts.service_center} regardless of this movement.`,
        ],
        case_fields_used: ['priority_date', 'category', 'chargeability_country', 'i485_filed'],
        citations,
        _engine: 'local-rules',
      };
    }
  }

  const crs = caseFile.facts?.crs_score;
  // Pull plausible cut-off scores out of the source text.
  const cutoffs = [...text.matchAll(/(?:cut[- ]?off|score of|CRS of)\D{0,12}(\d{3})/gi)]
    .map((m) => Number(m[1]))
    .filter((n) => n >= 300 && n <= 700);

  if (!isProgrammeChangeClaim && claimAboutDraw && typeof crs === 'number' && cutoffs.length) {
    const relevantStem =
      /stem/i.test(text) && (caseFile.facts?.category_eligibility || []).some((c) => /stem/i.test(c));
    const cutoff = Math.min(...cutoffs);
    const gap = cutoff - crs;
    const affected = gap <= 0;
    return {
      affects_case: affected,
      confidence: 'medium',
      claim_status: 'partially_confirmed',
      headline: affected
        ? `A draw cut-off of ${cutoff} is at or below your CRS of ${crs} — you may have been in range.`
        : `The cut-off reported (${cutoff}) is ${gap} points above your CRS of ${crs}, so this round did not reach you.`,
      why: [
        `Your profile scores CRS ${crs}; the sources report a cut-off of ${cutoff}.`,
        affected
          ? 'Being at or above the cut-off means an invitation may have issued or is imminent — confirm in your IRCC account.'
          : `You are ${gap} points short for this round, so your pool position is unchanged by it.`,
        relevantStem
          ? 'This was a STEM category draw and your NOC sits in your declared STEM eligibility, so this stream is the one to watch.'
          : 'Watch category-based STEM rounds separately — their cut-offs move independently of general draws.',
      ],
      case_fields_used: ['crs_score', 'noc_code', 'category_eligibility'],
      citations,
      _engine: 'local-rules',
    };
  }

  const soundsBig = isProgrammeChangeClaim;

  // Second-order news: the claim is real and on-topic, but the field it would
  // travel through shows this case isn't exposed to it. That is a "watch",
  // not a contradiction — and it is the most common honest answer.
  const indirect = [
    {
      when: /pnp|provincial|nomination|allocation/i.test(claimLc),
      held: caseFile.facts?.provincial_nomination,
      isClear: (v) => !v || /^none$/i.test(String(v)),
      line: 'You hold no provincial nomination and none is pending, so an allocation change reaches you only through pool competition.',
      fields: ['provincial_nomination', 'crs_score'],
    },
    {
      when: /fee|payment|cost|\$/i.test(claimLc),
      held: caseFile.facts?.ead_ap_status ?? caseFile.facts?.programme,
      isClear: () => true,
      line: 'Nothing is payable on your file today; a fee change would attach at your next filing or renewal, not retroactively.',
      fields: ['ead_ap_status', 'i485_filed'],
    },
  ].find((r) => r.when && r.isClear(r.held));

  if (!soundsBig && indirect && searchResults.length > 1) {
    return {
      affects_case: false,
      confidence: 'medium',
      claim_status: 'confirmed',
      headline: 'Real — but it reaches your file only indirectly. Watch, do not act.',
      why: [
        'The sources confirm the change itself, so the claim is not a rumour.',
        indirect.line,
        'Nothing in your filing strategy changes this week; this is worth revisiting if your position moves.',
      ],
      case_fields_used: indirect.fields.filter((f) => caseFile.facts?.[f] !== undefined),
      citations,
      _engine: 'local-rules',
    };
  }

  // Contradiction is a strong claim — reserve it for a programme-change rumour
  // the sources actively refute, or an explicit "no change" finding.
  const contradicted =
    /no published change matching/i.test(text) ||
    (soundsBig && /invitations issued|rounds of invitations|\d[\d,]* invitations|continue on their published schedule/i.test(text));
  return {
    affects_case: false,
    confidence: contradicted ? 'medium' : 'low',
    claim_status: contradicted ? 'contradicted' : 'unconfirmed',
    headline: contradicted
      ? 'Official sources do not show this change — your case is unaffected.'
      : 'No official source confirms this claim, so nothing changes for your case right now.',
    why: [
      contradicted
        ? 'The official sources retrieved show the programme still operating under its published rules.'
        : 'The live search returned no official confirmation of the claim.',
      soundsBig
        ? 'Claims of a programme being cancelled or frozen would appear in Ministerial Instructions before taking effect — none were found.'
        : 'Your eligibility inputs and pool position are untouched by anything in the retrieved sources.',
      'Keep your profile current; a real change would surface as a published instruction.',
    ],
    case_fields_used: ['program', 'status'],
    citations,
    _engine: 'local-rules',
  };
}

function normalise(v, fallback, computation) {
  if (!v || typeof v !== 'object') return fallback;
  const allowedAction = ['no_action', 'monitor', 'contact_lawyer_now'];

  const affects = Boolean(v.affects_case);
  let action = allowedAction.includes(v.action) ? v.action : 'monitor';

  const claimStatus = ['confirmed', 'partially_confirmed', 'unconfirmed', 'contradicted'].includes(v.claim_status)
    ? v.claim_status
    : 'unconfirmed';

  // PRD US-007 / insufficient-evidence rule: when official sources do not
  // support a conclusion, we report what was checked and recommend nothing.
  // "Monitor" is still a recommendation, and recommending anything on absent
  // evidence is how a triage tool starts manufacturing urgency.
  // A *contradicted* claim is different — the sources did answer it.
  const insufficientEvidence = claimStatus === 'unconfirmed' && !affects;
  if (insufficientEvidence) action = null;
  // A verdict that says the case is affected but asks for nothing is
  // incoherent, and under-escalating is the costlier direction for someone
  // with a filing window. Enforce the ladder regardless of what the model said.
  if (affects && action === 'no_action') action = 'monitor';
  if (affects && computation?.clears) action = 'contact_lawyer_now';

  return {
    affects_case: affects,
    action,
    insufficient_evidence: insufficientEvidence,
    confidence: ['high', 'medium', 'low'].includes(v.confidence) ? v.confidence : 'medium',
    claim_status: claimStatus,
    headline: insufficientEvidence
      ? 'Not enough verified information to say whether this affects your case.'
      : String(v.headline || fallback.headline),
    why: Array.isArray(v.why) && v.why.length ? v.why.map(String).slice(0, 4) : fallback.why,
    case_fields_used: Array.isArray(v.case_fields_used) ? v.case_fields_used.map(String) : [],
    citations: Array.isArray(v.citations)
      ? v.citations
          .filter((c) => c && (c.url || c.why_it_matters))
          .map((c) => ({ url: String(c.url || ''), why_it_matters: String(c.why_it_matters || '') }))
          .slice(0, 5)
      : fallback.citations,
  };
}

export async function assessImpact({ claim, caseFile, caseProjection, searchResults, computation, today }) {
  const fallbackRaw = localReasoner({ claim, caseFile, searchResults, computation });
  const fallback = {
    ...normalise(fallbackRaw, fallbackRaw),
    action: fallbackRaw.affects_case ? 'contact_lawyer_now' : 'monitor',
  };

  const userPrompt = buildUserPrompt({ claim, caseProjection, searchResults, computation, today });

  // Block-on-fail: nothing leaves for a provider until the payload is proven
  // clean of this case's identity and held fields.
  const scan = assertRedacted(`${SYSTEM}\n${userPrompt}`, caseFile);
  if (!scan.ok) {
    console.error(
      '[privacy] BLOCKED provider call — leakage detected:',
      scan.violations.map((v) => v.label).join(', '),
    );
    return {
      verdict: { ...fallback, engine: 'local-rules' },
      meta: {
        llm_provider: 'blocked',
        llm_degraded: true,
        llm_error: `privacy gateway blocked the call (${scan.violations.map((v) => v.label).join(', ')})`,
        privacy_blocked: true,
        privacy_checked: scan.checked,
        llm_ms: 0,
      },
    };
  }

  const { provider, degraded, json, error, ms } = await llmJson({
    system: SYSTEM,
    user: userPrompt,
  });

  if (!json) {
    return {
      verdict: { ...fallback, engine: 'local-rules' },
      meta: { llm_provider: provider, llm_degraded: true, llm_error: error || 'no LLM key configured', llm_ms: ms },
    };
  }
  return {
    verdict: { ...normalise(json, fallback, computation), engine: provider },
    meta: { llm_provider: provider, llm_degraded: degraded, llm_ms: ms },
  };
}

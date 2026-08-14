import { webSearch, activeSearchProvider } from './providers/search.js';
import { assessImpact } from './reasoner.js';
import { getCase, redactedProjection, recordRun } from './store.js';
import { matchToCase } from './matchers.js';
import { evaluateSignals, extractSignals, activeSandboxProvider } from './providers/sandbox.js';
import { recordUsage } from './usage.js';

export const STAGES = [
  { id: 'ingest', label: 'Ingest Claim', icon: 'news' },
  { id: 'verify', label: 'Web Verify', icon: 'globe' },
  { id: 'match', label: 'Match to Case File', icon: 'cabinet' },
  { id: 'risk', label: 'Risk Assess', icon: 'scale' },
  { id: 'verdict', label: 'Verdict', icon: 'stamp' },
];

const STOPWORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'to', 'of', 'for', 'in', 'on', 'and', 'or',
  'that', 'this', 'it', 'be', 'has', 'have', 'will', 'they', 'i', 'my', 'me', 'we', 'you',
  'just', 'now', 'new', 'heard', 'saying', 'says', 'said', 'about', 'with', 'from', 'all',
]);

// Deterministic claim parsing — no model needed, and it makes the "Ingest" node
// do visible real work (entities + the exact queries we're about to run).
function ingestClaim(claim, caseFile) {
  const words = claim.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const keywords = [...new Set(words.filter((w) => w.length > 3 && !STOPWORDS.has(w)))].slice(0, 8);

  const topicMap = [
    { re: /\bcrs\b|score|cut ?off|cutoff|points?/i, topic: 'CRS / cut-off' },
    { re: /draw|round|ita|invitation/i, topic: 'Draw results' },
    { re: /stem|category|healthcare|trades|french/i, topic: 'Category-based selection' },
    { re: /fsw|federal skilled|cec|canadian experience/i, topic: 'Programme eligibility' },
    { re: /pnp|provincial|nomination/i, topic: 'Provincial nomination' },
    { re: /spouse|dependent|family/i, topic: 'Family / spouse factors' },
    { re: /i-?485|green card|priority date|visa bulletin|uscis/i, topic: 'US adjustment of status' },
    { re: /fee|cost|payment/i, topic: 'Fees' },
    { re: /pause|freeze|suspend|cancel|abolish|halt|scrap/i, topic: 'Programme suspension claim' },
  ];
  const topics = topicMap.filter((t) => t.re.test(claim)).map((t) => t.topic);

  const scope = caseFile.country === 'CA' ? 'Canada IRCC Express Entry' : 'USCIS green card I-485 visa bulletin';
  const queries = [
    `${scope} ${keywords.slice(0, 6).join(' ')}`.trim(),
    caseFile.country === 'CA'
      ? 'IRCC Express Entry latest rounds of invitations CRS cut-off'
      : 'Visa Bulletin latest EB-2 India final action dates USCIS adjustment of status',
  ];

  return { keywords, topics, queries };
}

/**
 * Runs the 5-stage pipeline. `emit(event)` is called synchronously as real
 * work starts and finishes — the UI's node states are this execution, not a timer.
 */
export async function runPipeline({ caseId, claim, trigger = 'chat', emit }) {
  const caseFile = getCase(caseId);
  if (!caseFile) throw new Error(`unknown case: ${caseId}`);
  const runStarted = Date.now();
  const send = (e) => emit && emit({ ...e, t: Date.now() });

  const stage = async (id, fn) => {
    send({ type: 'stage', id, state: 'active' });
    const s = Date.now();
    try {
      const out = await fn();
      send({ type: 'stage', id, state: 'done', ms: Date.now() - s, detail: out?.detail });
      return out?.value ?? out;
    } catch (err) {
      send({ type: 'stage', id, state: 'error', ms: Date.now() - s, detail: String(err.message || err) });
      throw err;
    }
  };

  // 1 — Ingest
  const ingest = await stage('ingest', () => {
    const out = ingestClaim(claim, caseFile);
    return {
      value: out,
      detail: `${out.keywords.length} keywords · ${out.topics.length || 'no'} topic${out.topics.length === 1 ? '' : 's'}`,
    };
  });
  send({ type: 'trace', stage: 'ingest', payload: ingest });

  // 2 — Web verify (live)
  let searchCalls = 0;
  const search = await stage('verify', async () => {
    searchCalls += 1;
    const primary = await webSearch(ingest.queries[0], { maxResults: 5 });
    let results = primary.results;
    if (results.length < 3) {
      searchCalls += 1;
      const secondary = await webSearch(ingest.queries[1], { maxResults: 4 });
      results = [...results, ...secondary.results];
    }
    const seen = new Set();
    results = results.filter((r) => (r.url && !seen.has(r.url) ? (seen.add(r.url), true) : !r.url));
    return {
      value: { ...primary, results },
      detail: `${results.length} sources via ${primary.provider}${primary.degraded ? ' (fallback)' : ''}`,
    };
  });
  send({
    type: 'trace',
    stage: 'verify',
    payload: {
      provider: search.provider,
      degraded: search.degraded,
      error: search.error,
      sources: search.results.map((r) => ({ title: r.title, url: r.url, source: r.source, published: r.published })),
    },
  });

  // 3 — Match to case file (server-side, on the full record)
  const match = await stage('match', () => {
    const out = matchToCase(caseFile, ingest, search.results);
    return { value: out, detail: `${out.matched_fields.length} case fields touched` };
  });
  send({ type: 'trace', stage: 'match', payload: match });

  // 4 — Risk assess (the only step that talks to an LLM, and only with the
  //     redacted projection — never the raw case record).
  const projection = redactedProjection(caseFile);
  let computation = null;
  const assessment = await stage('risk', async () => {
    // The decisive comparison runs in an isolated sandbox before any model sees it.
    computation = await evaluateSignals(extractSignals(caseFile, search.results, claim));
    const out = await assessImpact({
      claim,
      caseFile,
      caseProjection: projection,
      searchResults: search.results,
      computation,
      today: new Date().toISOString().slice(0, 10),
    });
    const iso = computation?.isolated ? ` · sandboxed (${computation.provider})` : '';
    return {
      value: out,
      detail: `${out.meta.llm_provider}${out.meta.llm_degraded ? ' (local fallback)' : ''}${iso}`,
    };
  });
  send({
    type: 'trace',
    stage: 'risk',
    payload: {
      ...assessment.meta,
      // The exact fact keys that crossed the boundary, so the trace is a
      // readout of the whitelist rather than a summary of it.
      sent_to_llm: Object.keys(projection.facts),
      fields_released: projection.fields_released,
      fields_total: projection.fields_total,
      identity_withheld: true,
      computation,
    },
  });

  // 5 — Verdict
  const verdict = await stage('verdict', () => ({
    value: assessment.verdict,
    detail: assessment.verdict.insufficient_evidence
      ? 'no recommendation — evidence insufficient'
      : String(assessment.verdict.action || 'monitor').replace(/_/g, ' '),
  }));

  recordRun(caseId, verdict);

  const usage = recordUsage({
    caseId,
    trigger,
    search_provider: search.provider,
    llm_provider: assessment.meta.llm_provider,
    search_calls: searchCalls,
    llm_calls: 1,
    sandbox_calls: computation?.isolated ? 1 : 0,
    sandbox_provider: computation?.provider ?? 'none',
    fields_released: projection.fields_released,
    degraded: Boolean(search.degraded || assessment.meta.llm_degraded),
    ms: Date.now() - runStarted,
  });

  const result = {
    verdict,
    sources: search.results,
    match,
    ingest,
    meta: {
      ...assessment.meta,
      search_provider: search.provider,
      search_degraded: search.degraded,
      search_error: search.error,
      total_ms: Date.now() - runStarted,
      usage_event: usage,
    },
  };
  send({ type: 'result', payload: result });
  return result;
}

export { activeSearchProvider };

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { listCases, getCase, redactedProjection, addAlert, listAlerts, dismissAlert } from './store.js';
import { securityReport } from './security.js';
import { readSpec, readPipeline } from './spec.js';
import { runPipeline, STAGES } from './pipeline.js';
import { activeSearchProvider, webSearch } from './providers/search.js';
import { activeLlmProvider } from './providers/llm.js';
import { activeSandboxProvider, shutdownSandbox } from './providers/sandbox.js';
import { usageSummary } from './usage.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    stages: STAGES,
    providers: {
      search: activeSearchProvider(),
      llm: activeLlmProvider(),
      sandbox: activeSandboxProvider(),
    },
  });
});

app.get('/api/cases', (_req, res) => res.json({ cases: listCases() }));

app.get('/api/cases/:id', (req, res) => {
  const c = getCase(req.params.id);
  if (!c) return res.status(404).json({ error: 'not found' });
  res.json({ case: c });
});

// Consumed by the RocketRide pipeline's HTTP Request tool (sentinel.pipe).
// Returns the SAME redacted projection the in-app LLM call gets — identity
// fields never cross this boundary, whichever engine is driving.
app.get('/api/cases/:id/redacted', (req, res) => {
  const c = getCase(req.params.id);
  if (!c) return res.status(404).json({ error: 'not found' });
  res.json(redactedProjection(c));
});

// Web Verify, exposed as a plain endpoint so the RocketRide agent can reach it
// with the HTTP tool. Routes through the same provider stack as the in-app
// pipeline, so the pipeline needs no search key of its own.
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'q is required' });
  const out = await webSearch(q, { maxResults: Number(req.query.n) || 5 });
  res.json({
    provider: out.provider,
    degraded: out.degraded,
    results: out.results.map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.snippet,
      source: r.source,
      published: r.published,
    })),
  });
});

app.get('/api/usage', (_req, res) => res.json(usageSummary()));

// Streams real pipeline execution as SSE. Node states in the UI are these events.
app.post('/api/analyze', async (req, res) => {
  const { caseId, claim, trigger } = req.body || {};
  if (!claim || !String(claim).trim()) return res.status(400).json({ error: 'claim is required' });
  if (!getCase(caseId)) return res.status(400).json({ error: 'valid caseId is required' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  send({ type: 'start', stages: STAGES });

  try {
    await runPipeline({ caseId, claim: String(claim).slice(0, 4000), trigger, emit: send });
  } catch (err) {
    send({ type: 'error', message: String(err.message || err) });
  } finally {
    send({ type: 'done' });
    res.end();
  }
});

// Deliberately NOT `PORT` — dev launchers inject that for the web server and
// the two would fight over the same socket.
app.get('/api/alerts', (_req, res) => res.json({ alerts: listAlerts() }));

app.post('/api/alerts/:id/dismiss', (req, res) => {
  const a = dismissAlert(req.params.id);
  if (!a) return res.status(404).json({ error: 'not found' });
  res.json({ alert: a });
});

// Layer 4: proactive monitoring. Runs the SAME pipeline as the chat path, but
// system-initiated — and raises an alert only when the verdict says the case
// is actually affected.
app.post('/api/simulate-event', async (req, res) => {
  const { caseId } = req.body || {};
  const c = getCase(caseId);
  if (!c) return res.status(400).json({ error: 'valid caseId is required' });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  send({ type: 'start', stages: STAGES, claim: c.alertClaim });

  try {
    const result = await runPipeline({ caseId, claim: c.alertClaim, trigger: 'monitor', emit: send });
    if (result.verdict.affects_case || result.verdict.action === 'contact_lawyer_now') {
      const alert = addAlert({
        caseId,
        claim: c.alertClaim,
        verdict: result.verdict,
        sources: result.sources,
      });
      send({ type: 'alert', payload: alert });
    } else {
      send({ type: 'no_alert', reason: result.verdict.headline });
    }
  } catch (err) {
    send({ type: 'error', message: String(err.message || err) });
  } finally {
    send({ type: 'done' });
    res.end();
  }
});

app.get('/api/security', async (_req, res) => res.json(await securityReport()));

app.get('/api/spec', (_req, res) => res.json(readSpec()));

// The RocketRide pipeline definition, read from sentinel.pipe at request time.
app.get('/api/pipeline', (_req, res) => res.json(readPipeline()));

const port = Number(process.env.SENTINEL_API_PORT) || 8787;
app.listen(port, () => {
  console.log(`[sentinel] server on http://localhost:${port}`);
  console.log(
    `[sentinel] search=${activeSearchProvider()} llm=${activeLlmProvider()} sandbox=${activeSandboxProvider()}`,
  );
});

// Don't leave a paid sandbox running after a reload.
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    await shutdownSandbox();
    process.exit(0);
  });
}

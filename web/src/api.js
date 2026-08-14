const json = async (url, opts) => {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(await r.text().catch(() => `request failed (${r.status})`));
  return r.json();
};

export const getHealth = () => json('/api/health');
export const getCases = () => json('/api/cases');
export const getCase = (id) => json(`/api/cases/${id}`).then((d) => d.case);
export const getAlerts = () => json('/api/alerts');
export const getSecurity = () => json('/api/security');
export const getUsage = () => json('/api/usage');
export const getSpec = () => json('/api/spec');
export const getPipeline = () => json('/api/pipeline');
export const dismissAlert = (id) => json(`/api/alerts/${id}/dismiss`, { method: 'POST' });

/** Shared SSE-over-fetch reader — same transport for chat runs and alert runs. */
async function stream(url, body, onEvent) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    throw new Error((await res.text().catch(() => '')) || 'request failed');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';
    for (const chunk of chunks) {
      const line = chunk.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      try {
        onEvent(JSON.parse(line.slice(6)));
      } catch {
        /* ignore malformed frame */
      }
    }
  }
}

export const analyze = ({ caseId, claim, trigger = 'chat' }, onEvent) =>
  stream('/api/analyze', { caseId, claim, trigger }, onEvent);

export const simulateEvent = ({ caseId }, onEvent) => stream('/api/simulate-event', { caseId }, onEvent);

import { useEffect, useState } from 'react';
import { getPipeline } from '../api.js';

const ROLE = {
  chat: 'source',
  agent_rocketride: 'orchestrator',
  llm_openai: 'model',
  llm_anthropic: 'model',
  memory_internal: 'memory',
  tool_http_request: 'tool',
  tool_daytona: 'tool',
  tool_tavily: 'tool',
  response_answers: 'sink',
};

/**
 * Renders the RocketRide pipeline graph from sentinel.pipe, read server-side at
 * request time. This is the pipeline *definition* — the five stations on the
 * floor mirror it. It is deliberately not labelled as the executor of the run
 * shown above it, because it isn't: the in-app run executes locally.
 */
export default function PipelineDef() {
  const [p, setP] = useState(null);

  useEffect(() => {
    getPipeline().then(setP).catch(() => setP({ ok: false }));
  }, []);

  if (!p?.ok) return null;

  const orchestrator = p.components.find((c) => c.provider === 'agent_rocketride');
  const attached = p.components.filter((c) => c.control?.length);

  return (
    <div className="pipedef">
      <div className="section-head">
        <span className="kicker-sm">Pipeline definition · RocketRide</span>
        <span className="pipedef-file">{p.file}</span>
      </div>

      <div className="pipedef-flow">
        <span className="node-chip is-source">{p.source}</span>
        <span className="flow-arrow">→</span>
        <span className="node-chip is-agent">{orchestrator?.id ?? 'agent'}</span>
        <span className="flow-arrow">→</span>
        <span className="node-chip is-sink">
          {p.components.find((c) => c.provider === 'response_answers')?.id ?? 'response'}
        </span>
      </div>

      <div className="pipedef-attached">
        {attached.map((c) => (
          <span className={`node-chip is-${ROLE[c.provider] || 'tool'}`} key={c.id} title={c.description || c.provider}>
            {c.provider}
          </span>
        ))}
      </div>

      <p className="pipedef-note">
        {p.component_count} nodes, engine-validated. The five stations above mirror this definition;
        this build executes them in-process, with the pipeline as the portable equivalent.
      </p>
    </div>
  );
}

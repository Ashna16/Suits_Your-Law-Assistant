import { useCallback, useEffect, useRef, useState } from 'react';
import Floor from './components/Floor.jsx';
import Sandbox, { STAMP_WORD, toneOf } from './components/Sandbox.jsx';
import Desk from './components/Desk.jsx';
import { analyze, dismissAlert, getAlerts, getCase, getCases, getHealth, getUsage, simulateEvent } from './api.js';

const STAGE_IDS = ['ingest', 'verify', 'match', 'risk', 'verdict'];

const VIEWS = [
  { id: 'console', label: 'Sandbox' },
  { id: 'lawyer', label: 'Counsel desk' },
  { id: 'enterprise', label: 'Enterprise' },
];

const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function App() {
  const [health, setHealth] = useState(null);
  const [view, setView] = useState('console');
  const [cases, setCases] = useState([]);
  const [caseId, setCaseId] = useState(null);
  const [caseFile, setCaseFile] = useState(null);

  const [stage, setStage] = useState(-1); // -1 idle · 0-4 executing · 5 complete
  const [states, setStates] = useState({});
  const [stamp, setStamp] = useState('');
  const [running, setRunning] = useState(false);

  const [messagesByCase, setMessagesByCase] = useState({});
  const [log, setLog] = useState([]);
  const [usage, setUsage] = useState([]);
  const [runs, setRuns] = useState(0);
  const [alert, setAlert] = useState(null);

  const runToken = useRef(0);

  const refreshCases = useCallback(() => getCases().then((d) => setCases(d.cases)).catch(() => {}), []);
  const refreshUsage = useCallback(
    () =>
      getUsage()
        .then((d) => {
          setRuns(d.total_events);
          setUsage(
            d.events.slice(0, 4).map((e) => ({
              event_id: e.event_id,
              ts: new Date(e.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              event: `${e.event_name} · ${e.trigger}`,
              calls: `${(e.search_calls || 0) + (e.llm_calls || 0)} calls`,
            })),
          );
        })
        .catch(() => {}),
    [],
  );

  useEffect(() => {
    getHealth().then(setHealth).catch(() => setHealth({ ok: false }));
    getCases()
      .then((d) => {
        setCases(d.cases);
        setCaseId((cur) => cur ?? d.cases?.[0]?.id ?? null);
      })
      .catch(() => {});
    getAlerts()
      .then((d) => setAlert(d.alerts.find((a) => !a.dismissed) || null))
      .catch(() => {});
    refreshUsage();
  }, [refreshUsage]);

  useEffect(() => {
    if (!caseId) return;
    getCase(caseId).then(setCaseFile).catch(() => setCaseFile(null));
  }, [caseId]);

  const messages = messagesByCase[caseId] || [];
  const pushMessage = useCallback(
    (id, msg) => setMessagesByCase((m) => ({ ...m, [id]: [...(m[id] || []), msg] })),
    [],
  );
  const logLine = useCallback(
    (text) => setLog((l) => [{ ts: clock(), text }, ...l].slice(0, 12)),
    [],
  );

  /** One driver for both entry points — the sandbox composer and the monitor. */
  const drive = useCallback(
    async (targetCaseId, starter, { claimForLog, who = 'You' } = {}) => {
      if (!targetCaseId || running) return;
      const token = ++runToken.current;
      const file = await getCase(targetCaseId).catch(() => null);

      setRunning(true);
      setStage(-1);
      setStates({});
      setStamp('');
      if (claimForLog) {
        pushMessage(targetCaseId, { role: 'user', who, ts: clock(), text: claimForLog, id: `u${token}` });
        logLine(`claim received · ${claimForLog.slice(0, 68)}${claimForLog.length > 68 ? '…' : ''}`);
      }

      try {
        await starter((e) => {
          if (runToken.current !== token) return;

          if (e.type === 'start' && e.claim) {
            pushMessage(targetCaseId, {
              role: 'user',
              who: 'Automated trigger',
              ts: clock(),
              text: e.claim,
              id: `s${token}`,
            });
            logLine(`trigger · ${e.claim.slice(0, 68)}`);
          } else if (e.type === 'stage') {
            const i = STAGE_IDS.indexOf(e.id);
            setStates((s) => ({ ...s, [i]: e.state }));
            if (e.state === 'active') setStage(i);
            if (e.state === 'error') logLine(`stage ${e.id} failed · ${e.detail}`);
          } else if (e.type === 'trace') {
            logLine(traceLine(e, file));
          } else if (e.type === 'result') {
            const tone = toneOf(e.payload.verdict);
            setStage(5);
            setStamp(STAMP_WORD[tone]);
            logLine(`verdict stamped · ${(e.payload.verdict.action || '').replace(/_/g, ' ')}`);
            pushMessage(targetCaseId, {
              role: 'verdict',
              who: 'Sentinel verdict',
              ts: clock(),
              payload: e.payload,
              id: `v${token}`,
            });
          } else if (e.type === 'alert') {
            setAlert(e.payload);
          } else if (e.type === 'no_alert') {
            logLine(`no alert raised · ${e.reason.slice(0, 72)}`);
          } else if (e.type === 'error') {
            pushMessage(targetCaseId, { role: 'error', who: 'Error', ts: clock(), text: e.message, id: `e${token}` });
          }
        });
        refreshCases();
        refreshUsage();
      } catch (err) {
        pushMessage(targetCaseId, {
          role: 'error',
          who: 'Error',
          ts: clock(),
          text: String(err.message || err),
          id: `e${token}`,
        });
      } finally {
        if (runToken.current === token) setRunning(false);
      }
    },
    [running, pushMessage, logLine, refreshCases, refreshUsage],
  );

  const run = useCallback(
    (claim) => {
      if (!claim.trim()) return undefined;
      return drive(caseId, (onEvent) => analyze({ caseId, claim, trigger: 'chat' }, onEvent), {
        claimForLog: claim,
      });
    },
    [caseId, drive],
  );

  const simulate = useCallback(
    (targetCaseId = caseId) => {
      setCaseId(targetCaseId);
      setView('console');
      return drive(targetCaseId, (onEvent) => simulateEvent({ caseId: targetCaseId }, onEvent));
    },
    [caseId, drive],
  );

  const selectCase = useCallback((id) => {
    setCaseId(id);
    setStage(-1);
    setStates({});
    setStamp('');
    setLog([]);
  }, []);

  const stubbed = health?.providers && (health.providers.search === 'mock' || health.providers.llm === 'mock');

  return (
    <div className="page">
      <header className="masthead">
        <div className="rule-heavy" />
        <div className="masthead-row">
          <div className="wordmark">
            <b>Sentinel</b>
            <span className="kicker">Counsel-grade policy exposure</span>
          </div>

          <nav>
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={view === v.id ? 'active' : ''}
                onClick={() => setView(v.id)}
              >
                {v.label}
              </button>
            ))}
          </nav>

          <div className="dateline">
            <span>
              {new Date().toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
            <span className="metered">{runs} runs metered</span>
            {health?.providers?.sandbox === 'daytona' && (
              <span className="metered">daytona · isolated</span>
            )}
            {stubbed && (
              <span className="provider-note">
                {health.providers.search}/{health.providers.llm} · offline stub
              </span>
            )}
          </div>
        </div>
        <div className="rule-hair" />
      </header>

      {alert && (
        <div className="alert-banner">
          <div className="body">
            <span className="kicker-alert">Proactive alert · the floor ran unattended</span>
            <h2>{alert.verdict.headline}</h2>
            <p>
              {alert.claim}. The floor ran on release without being asked, checked {alert.sourceCount} sources
              and escalated the verdict to the counsel queue.
            </p>
            <span className="sent">Email sent to {alert.recipient} · simulated for demo</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: 14 }}
            onClick={async () => {
              try {
                await dismissAlert(alert.id);
              } catch {
                /* dismiss is best-effort */
              }
              setAlert(null);
              refreshCases();
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {view === 'console' ? (
        <main className="console">
          <Floor
            stage={stage}
            running={running}
            stamp={stamp}
            states={states}
            log={log}
            usage={usage}
            usageBilling={`$${(runs * 0.42).toFixed(2)} accrued`}
          />
          <Sandbox
            caseFile={caseFile}
            cases={cases}
            caseId={caseId}
            onSelect={selectCase}
            onSend={run}
            onSimulate={() => simulate(caseId)}
            running={running}
            messages={messages}
          />
        </main>
      ) : (
        <Desk
          mode={view}
          cases={cases}
          onOpen={(id) => {
            selectCase(id);
            setView('console');
          }}
        />
      )}
    </div>
  );
}

/** Turns a real stage trace into the execution-log line the design specifies. */
function traceLine(e, file) {
  const p = e.payload || {};
  if (e.stage === 'ingest') {
    return `claim parsed · ${p.keywords?.length ?? 0} keywords, ${p.topics?.length ?? 0} topics, 1 jurisdiction`;
  }
  if (e.stage === 'verify') {
    const domains = [...new Set((p.sources || []).map((s) => s.source))].slice(0, 3).join(', ');
    return `${p.sources?.length ?? 0} sources read${domains ? ` · ${domains}` : ''}${p.degraded ? ' · fallback' : ''}`;
  }
  if (e.stage === 'match') {
    const n = file?.released?.length ?? 4;
    const total = file?.totalFields ?? 19;
    return `${n} of ${total} fields released to the model · ${file?.releasedShort ?? ''}`;
  }
  if (e.stage === 'risk') {
    const c = p.computation;
    const box = c?.isolated ? ` · compared in ${c.provider} sandbox ${String(c.sandbox_id).slice(0, 8)} (${c.ms}ms)` : '';
    return `weighed on ${p.fields_released ?? p.sent_to_llm?.length ?? 0} released fields · ${p.llm_provider}${p.llm_degraded ? ' (local fallback)' : ''}${box}`;
  }
  return `${e.stage} complete`;
}

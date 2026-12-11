import type { Source } from '../data/useExecutionSpace';
import type { Scenario } from '../domain/fixture';
import { ago, clock } from '../domain/format';
import type { ExecutionSpaceModel } from '../domain/types';
import { ENGINE_WORD } from './words';

interface Props {
  model: ExecutionSpaceModel;
  source: Source;
  receivedAt: number;
  now: number;
  clockOffset: number;
  scenario: Scenario;
  onScenario: (s: Scenario) => void;
}

/**
 * Title, what the system is doing right now (a 5-stage progress), and one
 * honest line about data freshness — replacing the live page's row of pills,
 * which could say OFFLINE and CONNECTED at the same time.
 */
export function Header({ model, source, receivedAt, now, clockOffset, scenario, onScenario }: Props) {
  const engine = ENGINE_WORD[model.engine.state];
  const open = model.episodes.find((e) => e.open);
  const current = model.stages.find((s) => s.status === 'now');
  const doing = current?.label === 'Tracing a change' ? 'Studying the change' : current ? 'Watching the plant' : null;

  return (
    <header className="hdr">
      <div>
        <div className="hdr-title">
          <h1>Execution space</h1>
          {doing && (
            <span className="studying" role="status">
              <span className="spinner" aria-hidden />
              {doing}
            </span>
          )}
          <span className={`pill ${engine.cls}`} title={`Engine state: ${model.engine.state} · ${model.engine.trajectory}`}>
            {model.mode === 'quiet' && model.engine.state === 'STABLE' ? 'Operating normally' : engine.word}
          </span>
        </div>
        <div className="sub">{model.plantLabel}</div>

        <ol className="progress" aria-label="What the system has done">
          {model.stages.map((s) => (
            <li key={s.label} className={`stage ${s.status}`} aria-current={s.status === 'now' ? 'step' : undefined}>
              <div className="bar" />
              <div className="lbl">{s.label}</div>
            </li>
          ))}
        </ol>
      </div>

      <div className="hdr-right">
        {source === 'sample' ? (
          <div className="seg small-seg" role="group" aria-label="Sample">
            <button aria-pressed={scenario === 'quiet'} onClick={() => onScenario('quiet')} title="Values captured from the live API at 18:56 on 11 Dec">
              Quiet · captured
            </button>
            <button aria-pressed={scenario === 'change'} onClick={() => onScenario('change')} title="An illustrative change on the real structure">
              During a change
            </button>
          </div>
        ) : (
          <span className={`live ${source}`}>
            <span className="dot" aria-hidden />
            {source === 'live' &&
              (model.live.streaming
                ? `Receiving data · last reading ${model.live.ingestAgeS.toFixed(1)} s old`
                : `Live · updated ${ago(receivedAt - clockOffset, now)}`)}
            {source === 'stale' && `Reconnecting · last ${ago(receivedAt - clockOffset, now)}`}
          </span>
        )}
        <span className={`decision ${model.decisionPending ? 'waiting' : ''}`}>
          {model.decisionPending ? 'A decision is waiting' : 'No decision waiting'}
        </span>
        {open && (
          <span className="episode">
            Open episode since <b>{clock(open.startTs)}</b>
          </span>
        )}
      </div>
    </header>
  );
}

import type { Source } from '../data/useExecutionSpace';
import { ago, clock } from '../domain/format';
import type { ExecutionSpaceModel } from '../domain/types';
import { ENGINE_WORD } from './words';

interface Props {
  model: ExecutionSpaceModel;
  source: Source;
  receivedAt: number;
  now: number;
  clockOffset: number;
}

/**
 * Title, what the system is doing right now (a 5-stage progress), and freshness.
 * Replaces the live page's row of status pills with one sentence of state.
 */
export function Header({ model, source, receivedAt, now, clockOffset }: Props) {
  const engine = ENGINE_WORD[model.engine.state];
  const open = model.episodes.find((e) => e.open);
  const current = model.stages.find((s) => s.status === 'now');

  return (
    <header className="hdr">
      <div>
        <div className="hdr-title">
          <h1>Execution space</h1>
          {current && (
            <span className="studying" role="status">
              <span className="spinner" aria-hidden />
              {current.label === 'Tracing a change' ? 'Studying the plant' : current.label}
            </span>
          )}
          <span className={`pill ${engine.cls}`} title={`Engine state: ${model.engine.state} · ${model.engine.trajectory}`}>
            {engine.word}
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
        <span className={`live ${source}`}>
          <span className="dot" aria-hidden />
          {source === 'sample' && 'Sample data'}
          {source === 'live' && `Live · updated ${ago(receivedAt - clockOffset, now)}`}
          {source === 'stale' && `Reconnecting · last ${ago(receivedAt - clockOffset, now)}`}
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

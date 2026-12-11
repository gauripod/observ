import { ago, clock, clockShort, inTime, pct } from '../domain/format';
import { nodeName } from '../domain/graph';
import { episodesFor, memoryStrip, relatedEpisodes } from '../domain/memory';
import { LEVEL_NAMES, type Episode, type ExecutionSpaceModel, type NodeState } from '../domain/types';
import { STATE_WORD, stateClass } from './words';

interface Props {
  model: ExecutionSpaceModel;
  now: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  replayAt: number | null;
}

/**
 * The right-hand column. With nothing selected it tells the story of the
 * plant right now; with a node selected it explains that one part.
 */
export function SidePanel(props: Props) {
  return (
    <aside className="side" aria-label="Details">
      {props.selected && props.model.nodes[props.selected] ? (
        <NodeDetail {...props} id={props.selected} />
      ) : props.model.mode === 'quiet' ? (
        <QuietOverview {...props} />
      ) : (
        <ChangeOverview {...props} />
      )}
    </aside>
  );
}

/* ------------------------------------------------------------------ *
 * Quiet: say it is normal, and explain the engine's small signals instead
 * of presenting them as a change.
 * ------------------------------------------------------------------ */

function QuietOverview({ model, now, onSelect }: Props) {
  const { counts, flickers } = model;
  const lastFlicker = flickers[0];

  return (
    <>
      <section className="sect" aria-labelledby="h-now">
        <h2 id="h-now">Right now</h2>
        <p className="headline">Every part of the plant is operating normally.</p>
        <p className="lede">
          No tag, subgroup or group is off normal.
          {lastFlicker && (
            <>
              {' '}
              The engine briefly flagged <b>{lastFlicker.tag}</b> {ago(lastFlicker.startTs, now)}; it recovered before the map
              confirmed a change.
            </>
          )}
        </p>
        <div className="nums">
          <div className="num">
            <b>
              {counts.changedTags} <small>/ {counts.tags}</small>
            </b>
            <span>tags changed</span>
          </div>
          <div className="num">
            <b>
              {counts.heldUnits} <small>/ {counts.units}</small>
            </b>
            <span>groups holding</span>
          </div>
          <div className="num">
            <b>{flickers.length}</b>
            <span>brief flickers</span>
          </div>
        </div>
      </section>

      <Flickers model={model} now={now} onSelect={onSelect} />

      {model.drivers.length > 0 && (
        <section className="sect" aria-labelledby="h-watch">
          <h2 id="h-watch">
            What the engine is watching <small>not a change</small>
          </h2>
          <p className="note">
            The engine always ranks which tags move it most. While nothing is off normal, this is a watch list, not a cause.
          </p>
          <Drivers model={model} onSelect={onSelect} />
        </section>
      )}

      <SeenBefore model={model} now={now} onSelect={onSelect} />
      <EngineSection model={model} now={now} />
      <Key />
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Change: what started it, how it spread, what drives it, what to do.
 * ------------------------------------------------------------------ */

function ChangeOverview({ model, now, onSelect, replayAt }: Props) {
  const origin = model.origin ? model.nodes[model.origin] : null;
  const { counts, timing, spread } = model;
  const t0 = spread[0]?.at ?? timing.changeBegan ?? now;
  const currentStep = replayAt == null ? -1 : spread.filter((s) => s.at <= replayAt).length - 1;
  const more = counts.changedTags - 1;

  return (
    <>
      <section className="sect" aria-labelledby="h-now">
        <h2 id="h-now">Right now</h2>
        {origin ? (
          <p className="headline">
            A change started at <span className="tag">{origin.label}</span>
            {more > 0 ? ` and reached ${more} more tag${more === 1 ? '' : 's'}` : ''}.{' '}
            {counts.heldUnits > 0 &&
              `${counts.heldUnits} group${counts.heldUnits === 1 ? ' is' : 's are'} holding it${
                model.nodes.plant.state !== 'normal' ? ', and so is the plant' : ''
              }.`}
          </p>
        ) : (
          <p className="headline">Part of the plant is off normal.</p>
        )}
        <div className="nums">
          <div className="num">
            <b>
              {counts.changedTags} <small>/ {counts.tags}</small>
            </b>
            <span>tags changed</span>
          </div>
          <div className="num">
            <b>
              {counts.heldUnits} <small>/ {counts.units}</small>
            </b>
            <span>groups holding</span>
          </div>
          <div className="num">
            <b>{timing.changeBegan ? ago(timing.changeBegan, now).replace(' ago', '') : '—'}</b>
            <span>since it began</span>
          </div>
        </div>
      </section>

      {spread.length > 0 && (
        <section className="sect" aria-labelledby="h-spread">
          <h2 id="h-spread">
            How it spread <small>first → last</small>
          </h2>
          <ol className="steps">
            {spread.map((s, i) => {
              const n = model.nodes[s.id];
              const later = replayAt != null && i > currentStep;
              return (
                <li
                  key={s.id}
                  className={`step ${stateClass(s.state)} ${s.state} ${later ? 'later' : ''} ${i === currentStep ? 'current' : ''}`}
                  onClick={() => onSelect(s.id)}
                >
                  <span className="n">{i + 1}</span>
                  <span>
                    <span className="what">{nodeName(model, s.id)}</span>
                    <span className="why">
                      {LEVEL_NAMES[n.level]} · {s.why}
                    </span>
                  </span>
                  <span className="t">+{offset(s.at - t0)}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {model.drivers.length > 0 && (
        <section className="sect" aria-labelledby="h-drivers">
          <h2 id="h-drivers">
            What's driving it <small>share · suggested lever</small>
          </h2>
          <Drivers model={model} onSelect={onSelect} />
        </section>
      )}

      <SeenBefore model={model} now={now} onSelect={onSelect} />
      <Flickers model={model} now={now} onSelect={onSelect} compact />
      <EngineSection model={model} now={now} />
      <Key />
    </>
  );
}

/* ------------------------------------------------------------------ */

function Drivers({ model, onSelect }: Pick<Props, 'model' | 'onSelect'>) {
  const quiet = model.mode === 'quiet';
  return (
    <div className="drivers">
      {model.drivers.map((d) => {
        const n = model.nodes[`t:${d.tag}`];
        const loop = n?.parent ? model.nodes[n.parent] : null;
        return (
          <div
            key={d.tag}
            className={`driver ${quiet ? 'watch' : stateClass(n?.state ?? 'changed')}`}
            onClick={() => onSelect(`t:${d.tag}`)}
          >
            <span className="name">
              {d.tag}
              {loop && <span>{loop.label}</span>}
            </span>
            <span className="v">
              {pct(d.share)}
              {d.action && !quiet && <span className="lever">{d.action.toLowerCase()}</span>}
            </span>
            <span className="track">
              <span className="fill" style={{ width: `${Math.max(2, d.share)}%`, display: 'block' }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Flickers({ model, now, onSelect, compact }: Pick<Props, 'model' | 'now' | 'onSelect'> & { compact?: boolean }) {
  const list = model.flickers;
  if (!list.length) return null;
  return (
    <section className="sect" aria-labelledby="h-flick">
      <h2 id="h-flick">
        Brief flickers <small>engine only · {list.length}</small>
      </h2>
      {!compact && (
        <p className="note">
          The engine reacts within a reading or two; the map confirms over several. These recovered before any tag, subgroup or
          group was confirmed off normal, so they are not changes.
        </p>
      )}
      <div className="cards">
        {list.slice(0, compact ? 3 : 6).map((e) => (
          <EpisodeCard key={e.id} e={e} reason="" now={now} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}

function SeenBefore({ model, now, onSelect }: Pick<Props, 'model' | 'now' | 'onSelect'>) {
  const from = now - 30 * 60_000;
  const cells = memoryStrip(model.episodes, from, now, 15);
  const inWindow = cells.reduce((s, c) => s + c.count, 0);
  const related = model.mode === 'change' ? relatedEpisodes(model).slice(0, 4) : [];

  return (
    <section className="sect" aria-labelledby="h-memory">
      <h2 id="h-memory">
        Seen before <small>{inWindow ? `${inWindow} confirmed changes · last 30 min` : 'last 30 min'}</small>
      </h2>
      <div className="strip" role="img" aria-label={`${inWindow} confirmed changes in the last 30 minutes`}>
        {cells.map((c, i) => (
          <span
            key={i}
            className={`cell ${c.worst ? `has ${stateClass(c.worst)}` : ''} ${i === cells.length - 1 ? 'now' : ''}`}
            title={`${clockShort(c.from)}–${clockShort(c.to)} · ${c.count} change${c.count === 1 ? '' : 's'}`}
          />
        ))}
      </div>
      <div className="strip-axis">
        <span>30 min ago</span>
        <span>15 min</span>
        <span>now</span>
      </div>
      {inWindow === 0 && <p className="empty" style={{ marginTop: 10 }}>No confirmed changes in the last 30 minutes.</p>}

      {related.length > 0 && (
        <div className="cards">
          {related.map(({ episode, reason }) => (
            <EpisodeCard key={episode.id} e={episode} reason={reason} now={now} onSelect={onSelect} />
          ))}
        </div>
      )}
    </section>
  );
}

function EngineSection({ model, now }: Pick<Props, 'model' | 'now'>) {
  const { timing, engine } = model;
  return (
    <section className="sect" aria-labelledby="h-engine">
      <h2 id="h-engine">
        Engine <small>reacts first · the map confirms</small>
      </h2>
      <dl className="rows">
        <dt>State</dt>
        <dd>
          {cap(engine.state)} <small>{engine.trajectory.toLowerCase()}</small>
        </dd>
        <dt>Early warning</dt>
        <dd>
          {engine.earlyWarning.active ? 'active' : 'not active'} <small>score {engine.earlyWarning.score.toFixed(2)}</small>
        </dd>
        <dt>Next state change</dt>
        <dd>
          {timing.nextStateAt && timing.nextStateAt > now ? (
            <>
              {clock(timing.nextStateAt)} <small>{inTime(timing.nextStateAt, now)}</small>
            </>
          ) : (
            <span className="muted">none predicted</span>
          )}
        </dd>
        {model.mode === 'change' && (
          <>
            <dt>Change began</dt>
            <dd>
              {clock(timing.changeBegan)}
              {timing.changeBegan && <small>{ago(timing.changeBegan, now)}</small>}
            </dd>
            <dt>Last normal</dt>
            <dd>{clock(timing.lastNormal)}</dd>
          </>
        )}
        <dt>Decision</dt>
        <dd>{model.decisionPending ? 'adopt or keep · waiting' : <span className="muted">none waiting</span>}</dd>
      </dl>
    </section>
  );
}

function EpisodeCard({ e, reason, now, onSelect }: { e: Episode; reason: string; now: number; onSelect: Props['onSelect'] }) {
  const flicker = !e.confirmed;
  return (
    <button className={`card ${flicker ? 'flicker' : stateClass(e.state)}`} onClick={() => onSelect(`t:${e.tag}`)}>
      <span className="sw" />
      <span>
        <span className="title">{e.title}</span>
        <span className="meta">
          {e.tag}
          {reason && (
            <>
              {' · '}
              <em>{reason}</em>
            </>
          )}
          {e.durationS != null && ` · lasted ${Math.max(1, Math.round(e.durationS))} s`}
          {e.outcome && ` · ${e.outcome.toLowerCase()}`}
        </span>
      </span>
      <span className="when">{ago(e.startTs, now)}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ */

function NodeDetail({ model, now, onSelect, id }: Props & { id: string }) {
  const n = model.nodes[id];
  const pushedBy = model.pushes.filter((p) => p.to === id);
  const pushes = model.pushes.filter((p) => p.from === id);
  const kids = [...n.children].sort((a, b) => rank(model.nodes[b].state) - rank(model.nodes[a].state));
  const chain: string[] = [];
  for (let p = n.parent; p; p = model.nodes[p].parent) chain.push(p);
  const past = episodesFor(model, id, true).filter((e) => !e.open);
  const step = model.spread.findIndex((s) => s.id === id);
  const driver = model.drivers.find((d) => `t:${d.tag}` === id);

  return (
    <>
      <section className="sect">
        <button className="back" onClick={() => onSelect(null)}>
          ← Overview
        </button>
        <div className="node-head">
          <h3>{nodeName(model, id)}</h3>
          <span className={`pill ${stateClass(n.state)}`}>{STATE_WORD[n.state]}</span>
        </div>
        <div className="lvl" style={{ marginTop: 6 }}>
          {LEVEL_NAMES[n.level]}
          {id === model.origin && ' · where the change started'}
          {step >= 0 && ` · step ${step + 1} of ${model.spread.length}`}
        </div>
        {driver && (
          <p className="small" style={{ margin: '12px 0 0' }}>
            <b>{pct(driver.share)}</b>{' '}
            <span className="muted">
              {model.mode === 'change' ? 'of the change is explained by this tag.' : "of the engine's attention right now — not a change."}
            </span>
            {driver.action && model.mode === 'change' && (
              <>
                <br />
                <span className="muted">Suggested lever:</span> <b>{driver.action.toLowerCase()}</b>
              </>
            )}
          </p>
        )}
      </section>

      {n.level === 3 && model.mode === 'change' && (
        <section className="sect">
          <h2>Pushed by</h2>
          {pushedBy.length ? (
            <NodeList model={model} onSelect={onSelect} items={pushedBy.map((p) => [p.from, p.band.toLowerCase()])} />
          ) : (
            <p className="empty">{id === model.origin ? 'Nothing — it started here.' : 'No other changed tag explains it.'}</p>
          )}
          <h2 style={{ marginTop: 16 }}>Pushes</h2>
          {pushes.length ? (
            <NodeList model={model} onSelect={onSelect} items={pushes.map((p) => [p.to, p.band.toLowerCase()])} />
          ) : (
            <p className="empty">No other changed tag.</p>
          )}
        </section>
      )}

      {kids.length > 0 && (
        <section className="sect">
          <h2>
            Inside it <small>{kids.filter((k) => model.nodes[k].state !== 'normal').length} of {kids.length} off normal</small>
          </h2>
          <NodeList model={model} onSelect={onSelect} items={kids.map((k) => [k, STATE_WORD[model.nodes[k].state]])} />
        </section>
      )}

      {chain.length > 0 && (
        <section className="sect">
          <h2>Rolls up into</h2>
          <NodeList model={model} onSelect={onSelect} items={chain.map((c) => [c, LEVEL_NAMES[model.nodes[c].level].toLowerCase()])} />
        </section>
      )}

      <section className="sect">
        <h2>
          Seen before here <small>changes and flickers</small>
        </h2>
        {past.length ? (
          <div className="cards" style={{ marginTop: 0 }}>
            {past.slice(0, 6).map((e) => (
              <EpisodeCard key={e.id} e={e} reason={e.confirmed ? '' : 'brief flicker'} now={now} onSelect={onSelect} />
            ))}
          </div>
        ) : (
          <p className="empty">Nothing recorded on this part in the window.</p>
        )}
      </section>
    </>
  );
}

function NodeList({
  model,
  items,
  onSelect,
}: {
  model: ExecutionSpaceModel;
  items: [id: string, aside: string][];
  onSelect: Props['onSelect'];
}) {
  return (
    <ul className="list">
      {items.map(([id, aside]) => (
        <li key={id} className={stateClass(model.nodes[id].state)}>
          <button onClick={() => onSelect(id)}>
            <span className="sw" />
            <span className="grow">{nodeName(model, id)}</span>
            <span className="aside">{aside}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */

function Key() {
  const dot = (fill: string, stroke = fill, dash?: string) => (
    <svg width="14" height="14" aria-hidden>
      <circle cx="7" cy="7" r="5" fill={fill} stroke={stroke} strokeWidth="1.5" strokeDasharray={dash} />
    </svg>
  );
  return (
    <section className="sect" aria-labelledby="h-key">
      <h2 id="h-key">Key</h2>
      <div className="key">
        <span>{dot('var(--panel2)', 'var(--s-off)')} Operating normally</span>
        <span>{dot('var(--s-changing)')} Changing</span>
        <span>{dot('var(--s-changed)')} Changed</span>
        <span>{dot('var(--main)', 'var(--s-held)')} Held by what's inside</span>
        <span>{dot('none', 'var(--red)')} Where it started</span>
        <span>{dot('none', 'var(--gray-2)', '2 3')} Has recent history</span>
        <span>
          <svg width="22" height="14" aria-hidden>
            <path d="M1 7 H21" stroke="var(--s-changed)" strokeWidth="1.4" strokeDasharray="4 4" />
          </svg>
          Tag pushes tag
        </span>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

const rank = (s: NodeState) => ({ normal: 0, held: 1, changing: 2, changed: 3 })[s];
const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
function offset(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

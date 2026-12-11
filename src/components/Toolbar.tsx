import type { Direction, View } from '../domain/graph';

interface Props {
  view: View;
  dir: Direction;
  pathCount: number;
  /** "Change path" during a change, "Overview" when nothing is off normal. */
  pathLabel: string;
  allCount: number;
  canReplay: boolean;
  replaying: boolean;
  onView: (v: View) => void;
  onDir: (d: Direction) => void;
  onReplay: () => void;
}

/** Two questions only: how much to show, and which way to read it. */
export function Toolbar(p: Props) {
  return (
    <div className="toolbar" role="toolbar" aria-label="Map controls">
      <div className="ctl">
        <span className="name">Show</span>
        <div className="seg">
          <button aria-pressed={p.view === 'path'} onClick={() => p.onView('path')} title="Only the parts the change touched">
            {p.pathLabel} <em>{p.pathCount}</em>
          </button>
          <button aria-pressed={p.view === 'all'} onClick={() => p.onView('all')} title="Every part of the plant">
            Everything <em>{p.allCount}</em>
          </button>
        </div>
      </div>

      <div className="ctl">
        <span className="name">Read as</span>
        <div className="seg">
          <button aria-pressed={p.dir === 'spread'} onClick={() => p.onDir('spread')} title="Right to left: from the first tag to the plant">
            ← How it spread
          </button>
          <button aria-pressed={p.dir === 'built'} onClick={() => p.onDir('built')} title="Left to right: what contains what">
            How it's built →
          </button>
        </div>
      </div>

      <span className="spacer" />

      {p.dir === 'spread' && p.canReplay && (
        <button className={`btn ${p.replaying ? 'on' : ''}`} onClick={p.onReplay} disabled={!p.canReplay}>
          {p.replaying ? '■ Stop replay' : '▶ Replay the spread'}
        </button>
      )}
    </div>
  );
}

interface ExplainProps {
  view: View;
  dir: Direction;
  shown: number;
  quiet: boolean;
}

/** One sentence that says how to read what is on screen right now. */
export function Explain({ view, dir, shown, quiet }: ExplainProps) {
  if (quiet) {
    return (
      <p className="explain">
        <b>Nothing is spreading.</b> No tag is off normal, so nothing is held above it.{' '}
        {view === 'path' ? (
          <>Showing the plant and its groups; choose Everything to see all subgroups and tags.</>
        ) : (
          <>Showing all <b>{shown} parts</b>; a dashed ring marks a tag with recent history.</>
        )}
      </p>
    );
  }
  const scope =
    view === 'path' ? (
      <>Showing only the <b>{shown} parts</b> the change touched.</>
    ) : (
      <>Showing all <b>{shown} parts</b>; the change path is in colour.</>
    );
  if (dir === 'built') {
    return (
      <p className="explain">
        <b>Read left to right.</b> The plant contains groups, groups contain subgroups, subgroups contain tags. {scope}
      </p>
    );
  }
  return (
    <p className="explain">
      <b>Read right to left.</b> ① A tag changes and pushes nearby tags (dashed), ② its subgroup holds, ③ then its group, ④
      then the plant. {scope}
    </p>
  );
}

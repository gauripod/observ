import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlowMap } from './components/FlowMap';
import { Header } from './components/Header';
import { SidePanel } from './components/SidePanel';
import { Explain, Toolbar } from './components/Toolbar';
import { useExecutionSpace } from './data/useExecutionSpace';
import { visibleLevels, type Direction, type View } from './domain/graph';
import { reachedIndex } from './domain/spread';
import { useNow } from './hooks/useNow';
import { useReplay } from './hooks/useReplay';

/** View and reading direction live in the URL so a view can be shared. */
function useUrlState() {
  const read = () => {
    const q = new URLSearchParams(window.location.search);
    return {
      view: (q.get('show') === 'all' ? 'all' : 'path') as View,
      dir: (q.get('read') === 'built' ? 'built' : 'spread') as Direction,
    };
  };
  const [state, setState] = useState(read);
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('show', state.view);
      url.searchParams.set('read', state.dir);
      window.history.replaceState(null, '', url);
    } catch {
      // Sandboxed frames may refuse history changes; the view still works.
    }
  }, [state]);
  return [state, setState] as const;
}

export function App() {
  const { model, source, receivedAt, clockOffset, scenario, setScenario } = useExecutionSpace();
  const now = useNow(clockOffset);
  const [{ view, dir }, setUrl] = useUrlState();
  const [selected, setSelected] = useState<string | null>(null);
  const replay = useReplay(model.spread);
  const reached = useMemo(() => reachedIndex(model.spread), [model.spread]);

  const pathCount = useMemo(() => visibleLevels(model, 'path').flat().length, [model]);
  const allCount = useMemo(() => visibleLevels(model, 'all').flat().length, [model]);

  // A selection that disappears with new data is dropped.
  useEffect(() => {
    if (selected && !model.nodes[selected]) setSelected(null);
  }, [model, selected]);

  // Esc clears the selection or stops a replay.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (replay.playing) replay.stop();
      else setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [replay]);

  const onDir = useCallback(
    (d: Direction) => {
      if (d === 'built') replay.stop();
      setUrl((s) => ({ ...s, dir: d }));
    },
    [replay, setUrl],
  );

  // Selecting a node that is hidden in "Change path" widens the view.
  const onSelect = useCallback(
    (id: string | null) => {
      if (id && view === 'path' && model.nodes[id]?.state === 'normal') setUrl((s) => ({ ...s, view: 'all' }));
      setSelected(id);
    },
    [view, model, setUrl],
  );

  return (
    <div className="app">
      <Header
        model={model}
        source={source}
        receivedAt={receivedAt}
        now={now}
        clockOffset={clockOffset}
        scenario={scenario}
        onScenario={(s) => {
          replay.stop();
          setSelected(null);
          setScenario(s);
        }}
      />

      <main className="mapcol">
        <Toolbar
          view={view}
          dir={dir}
          pathCount={pathCount}
          pathLabel={model.mode === 'quiet' ? 'Overview' : 'Change path'}
          allCount={allCount}
          canReplay={model.spread.length > 1}
          replaying={replay.playing}
          onView={(v) => setUrl((s) => ({ ...s, view: v }))}
          onDir={onDir}
          onReplay={replay.playing ? replay.stop : replay.start}
        />
        <Explain view={view} dir={dir} shown={view === 'path' ? pathCount : allCount} quiet={model.mode === 'quiet'} />
        <FlowMap
          model={model}
          view={view}
          dir={dir}
          selected={selected}
          onSelect={onSelect}
          replayAt={replay.at}
          reached={reached}
          spread={model.spread}
        />
      </main>

      <SidePanel model={model} now={now} selected={selected} onSelect={onSelect} replayAt={replay.at} />
    </div>
  );
}

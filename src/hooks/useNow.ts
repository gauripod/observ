import { useEffect, useState } from 'react';

/** Wall clock that ticks every `everyMs`, shifted back by `offset`. */
export function useNow(offset = 0, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now() - offset);
  useEffect(() => {
    setNow(Date.now() - offset);
    const t = window.setInterval(() => setNow(Date.now() - offset), everyMs);
    return () => window.clearInterval(t);
  }, [offset, everyMs]);
  return now;
}

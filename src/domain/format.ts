const two = (n: number) => String(n).padStart(2, '0');

/** 24-hour clock time in the viewer's zone, e.g. "17:34:13". */
export function clock(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

/** Short clock, e.g. "17:34". */
export function clockShort(ms: number): string {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** "7 min ago", "40 s ago", "just now". */
export function ago(ms: number | null | undefined, now: number): string {
  if (ms == null) return '—';
  const s = Math.round((now - ms) / 1000);
  if (s < 5) return 'just now';
  if (s < 90) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

/** "in 37 s", "in 2 min". */
export function inTime(ms: number | null | undefined, now: number): string {
  if (ms == null) return '—';
  const s = Math.max(0, Math.round((ms - now) / 1000));
  return s < 90 ? `in ${s} s` : `in ${Math.round(s / 60)} min`;
}

/** Share shown on the map: "<1%" for tiny contributions. */
export function pct(share: number | undefined): string {
  if (share == null) return '';
  return share < 1 ? '<1%' : `${Math.round(share)}%`;
}

/** Die fünf Prozesse mit der meisten Last und die fünf mit dem meisten Speicher, aus `ps -Ao pid=,pcpu=,rss=,comm=`. `ours` gibt Prozessen einen Namen; sie stehen immer dabei. */
export function busiest(list: string, ours: Record<number, string> = {}): string {
  const all = list.split('\n').flatMap((line) => {
    const [, pid, load, kb, command] = /^\s*(\d+)\s+([\d.,]+)\s+(\d+)\s+(.+)$/.exec(line) ?? [];
    return pid ? [{ name: ours[Number(pid)] ?? command!.split('/').at(-1)!.trim(), ours: Number(pid) in ours, load: Math.round(Number(load!.replace(',', '.'))), mb: Math.round(Number(kb) / 1024) }] : [];
  });
  const top = (by: 'load' | 'mb') => all.toSorted((a, b) => b[by] - a[by]).slice(0, 5);
  const named = [...new Set([...top('load'), ...top('mb'), ...all.filter((one) => one.ours)])];
  return named.map(({ name, load, mb }) => `${name} ${load} % ${mb} MB`).join(', ') || 'nicht zu ermitteln';
}

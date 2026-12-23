type Line = {text:string; start:number; end:number};
export function songSegments(input:Line[] | undefined, duration:number) {
  const lines: Line[] = [];
  for (const row of Array.isArray(input) ? input : []) {
    const text = typeof row?.text === 'string' ? row.text.trim() : '';
    const start = Math.max(0,Number(row?.start));
    const end = Math.min(duration,Number(row?.end));
    if (!text || !(end>start)) continue;
    const previous = lines[lines.length-1];
    if (previous && previous.start>=start) continue;
    if (previous && previous.end>start) previous.end=start;
    lines.push({text,start,end});
  }
  return lines;
}

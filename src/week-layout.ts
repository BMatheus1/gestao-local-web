import { minutes, scheduleFor, type Hours } from "./opening-hours";

export function clockLabel(value: number) {
  return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
}

export function dayPeriods(hours: Hours | undefined, date: string, blocked: boolean) {
  if (blocked) return [];
  return hours ? scheduleFor(hours, date).periods : [{from: "08:00", to: "18:30"}];
}

type Timed = { start: string; duration: number };
type Segment<T> = { item: T; start: number; end: number; lane: number; count: number };

/** Times are stored as establishment-local wall times. UTC arithmetic here counts calendar days only. */
export function daySegments<T extends Timed>(events: readonly T[], date: string): Segment<T>[] {
  const midnight = Date.parse(date + "T00:00Z");
  const segments: Segment<T>[] = [];
  for (const item of events) {
    const delta = (Date.parse(item.start.slice(0, 10) + "T00:00Z") - midnight) / 60000;
    const start = delta + minutes(item.start.slice(11,16));
    const end = start + item.duration;
    if (start < 1440 && end > 0 && end > start)
      segments.push({ item, start: Math.max(0, start), end: Math.min(1440, end), lane: 0, count: 1 });
  }
  segments.sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Segment<T>[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;
  function finishGroup() {
    for (const event of group) event.count = laneEnds.length;
    group = [];
    laneEnds = [];
  }
  for (const segment of segments) {
    if (segment.start >= groupEnd) finishGroup();
    const free = laneEnds.findIndex(end => end <= segment.start);
    segment.lane = free < 0 ? laneEnds.length : free;
    laneEnds[segment.lane] = segment.end;
    group.push(segment);
    groupEnd = Math.max(...laneEnds);
  }
  finishGroup();
  return segments;
}

export function weekBounds(days: {periods: {from: string; to: string}[]; events: {start: number; end: number}[]}[]) {
  const starts = days.flatMap(d => [...d.periods.map(p => minutes(p.from)), ...d.events.map(e => e.start)]);
  const ends = days.flatMap(d => [...d.periods.map(p => minutes(p.to)), ...d.events.map(e => e.end)]);
  return starts.length
    ? { start: Math.floor(Math.min(...starts)/60)*60, end: Math.ceil(Math.max(...ends)/60)*60 }
    : { start: 480, end: 1080 };
}

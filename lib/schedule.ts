import { event } from "./event";

// Memo sessions, filled in live: pinned sessions (event.sessions) keep their slot, and every
// other published memo takes the next open slot: numbered memos in publish order, then
// mirrors, then the rest, newest first (the sidebar's order). Used by the Schedule memo's
// widget, the homepage, memo bylines, and the Markdown copies.

export type ScheduleMemo = {
  slug: string;
  title: string;
  home?: boolean;
  page?: string;
  draft?: boolean;
  number?: number;
  sourceUrl?: string;
  updatedAt: number;
};

export type Slot<M extends ScheduleMemo> = { time: string; room: string; memo: M | null };
export type Row<M extends ScheduleMemo> = { time: string; slots: Slot<M>[] };

const rank = (m: ScheduleMemo) => (m.number !== undefined ? 0 : m.sourceUrl ? 1 : 2);

export function slotMemos<M extends ScheduleMemo>(memos: M[]) {
  const candidates = memos
    .filter((m) => !m.draft && !m.home && !m.page)
    .sort(
      (a, b) => rank(a) - rank(b) || (a.number ?? 0) - (b.number ?? 0) || b.updatedAt - a.updatedAt,
    );
  const bySlug = new Map(candidates.map((m) => [m.slug, m]));
  const pinned = new Map<string, M>();
  for (const s of event.sessions) {
    const m = bySlug.get(s.memo);
    if (m) pinned.set(`${s.time}|${s.room}`, m);
  }
  const placed = new Set(pinned.values());
  const queue = candidates.filter((m) => !placed.has(m));

  const rows: Row<M>[] = event.sessionTimes.map((time) => ({
    time,
    slots: event.rooms.map((room) => ({
      time,
      room,
      memo: pinned.get(`${time}|${room}`) ?? null,
    })),
  }));
  for (const slot of rows.flatMap((r) => r.slots))
    if (!slot.memo && queue.length) slot.memo = queue.shift()!;
  return { rows, waiting: queue };
}

export function slotOf<M extends ScheduleMemo>(memos: M[], slug: string) {
  return slotMemos(memos)
    .rows.flatMap((r) => r.slots)
    .find((s) => s.memo?.slug === slug);
}

// The widget as Markdown, for /md, llms.txt and agents.
export function scheduleMarkdown(memos: ScheduleMemo[], site: string) {
  const { rows, waiting } = slotMemos(memos);
  const lines = [
    `| Time | ${event.rooms.join(" | ")} |`,
    `|---|${event.rooms.map(() => "---").join("|")}|`,
  ];
  for (const r of rows)
    lines.push(
      `| ${r.time} | ${r.slots
        .map((s) => (s.memo ? `[${s.memo.title}](${site}/memos/${s.memo.slug})` : "open slot"))
        .join(" | ")} |`,
    );
  if (waiting.length)
    lines.push(
      "",
      "**Waiting for a slot**",
      "",
      ...waiting.map((m) => `- [${m.title}](${site}/memos/${m.slug})`),
    );
  return lines.join("\n");
}

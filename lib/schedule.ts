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

const rank = (m: ScheduleMemo) => (m.number !== undefined ? 0 : m.sourceUrl ? 1 : 2);

export type Slot<M extends ScheduleMemo> = { time: string; room: string; memo: M | null };
export type Round<M extends ScheduleMemo> = { name: string; slots: Slot<M>[] };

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

  const rounds: Round<M>[] = event.rounds.map((r) => ({
    name: r.name,
    slots: r.slots.flatMap((time) =>
      event.rooms.map((room) => ({
        time,
        room,
        memo: pinned.get(`${time}|${room}`) ?? null,
      })),
    ),
  }));
  for (const slot of rounds.flatMap((r) => r.slots))
    if (!slot.memo && queue.length) slot.memo = queue.shift()!;
  return { rounds, waiting: queue };
}

export function slotOf<M extends ScheduleMemo>(memos: M[], slug: string) {
  return slotMemos(memos)
    .rounds.flatMap((r) => r.slots)
    .find((s) => s.memo?.slug === slug);
}

// The widget as Markdown, for /md, llms.txt and agents.
export function scheduleMarkdown(memos: ScheduleMemo[], site: string) {
  const { rounds, waiting } = slotMemos(memos);
  const lines: string[] = [];
  for (const r of rounds) {
    lines.push(`**${r.name}**`, "");
    for (const s of r.slots)
      lines.push(
        `- ${s.time} ${s.room}: ${s.memo ? `[${s.memo.title}](${site}/memos/${s.memo.slug})` : "open slot"}`,
      );
    lines.push("");
  }
  if (waiting.length)
    lines.push(
      "**Waiting for a slot**",
      "",
      ...waiting.map((m) => `- [${m.title}](${site}/memos/${m.slug})`),
    );
  return lines.join("\n").trim();
}

import { event, type PinnedSession } from "./event";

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
  sourceAuthor?: string;
  // Credited people (the bot is left out upstream).
  authors?: { name: string }[];
  updatedAt: number;
};

export type Slot<M extends ScheduleMemo> = {
  time: string;
  room: string;
  memo: M | null;
  // Who runs it: the pinned session's leaders, else the memo's authors (or a mirror's author).
  leaders: string[];
  // A video call link for remote sessions.
  remote?: string;
};
// whole: one session for everyone (outside memo-session hours), across every room.
export type Row<M extends ScheduleMemo> = { time: string; slots: Slot<M>[]; whole?: boolean };

// "2:00" -> "2pm", "2:30" -> "2:30pm". Every session time is in the afternoon or evening.
export const displayTime = (t: string) => `${t.replace(/:00$/, "")}pm`;

const isWhole = (s: PinnedSession) => !(event.sessionTimes as readonly string[]).includes(s.time);
const hour = (t: string) => parseInt(t, 10) + parseInt(t.split(":")[1] ?? "0", 10) / 60;

const roomOf = (s: PinnedSession) => (s.remote ? event.remoteRoom : (s.room ?? event.rooms[0]));

function leadersOf(m: ScheduleMemo) {
  if (m.authors?.length) return m.authors.map((a) => a.name);
  return m.sourceAuthor ? [m.sourceAuthor] : [];
}

const rank = (m: ScheduleMemo) => (m.number !== undefined ? 0 : m.sourceUrl ? 1 : 2);

export function slotMemos<M extends ScheduleMemo>(memos: M[]) {
  const candidates = memos
    .filter((m) => !m.draft && !m.home && !m.page)
    .sort(
      (a, b) => rank(a) - rank(b) || (a.number ?? 0) - (b.number ?? 0) || b.updatedAt - a.updatedAt,
    );
  const bySlug = new Map(candidates.map((m) => [m.slug, m]));
  const pinned = new Map<string, { memo: M; session: PinnedSession }>();
  for (const s of event.sessions) {
    const m = bySlug.get(s.memo);
    if (m && !isWhole(s)) pinned.set(`${s.time}|${roomOf(s)}`, { memo: m, session: s });
  }
  const placed = new Set([
    ...[...pinned.values()].map((p) => p.memo),
    ...event.sessions.filter(isWhole).flatMap((s) => bySlug.get(s.memo) ?? []),
  ]);
  const queue = candidates.filter((m) => !placed.has(m));

  const rows: Row<M>[] = event.sessionTimes.map((time) => ({
    time,
    slots: event.rooms.map((room): Slot<M> => {
      const p = pinned.get(`${time}|${room}`);
      return {
        time,
        room,
        memo: p?.memo ?? null,
        leaders: p?.session.leaders ?? (p ? leadersOf(p.memo) : []),
        remote: p?.session.remote,
      };
    }),
  }));
  for (const slot of rows.flatMap((r) => r.slots))
    if (!slot.memo && queue.length) {
      slot.memo = queue.shift()!;
      slot.leaders = leadersOf(slot.memo);
    }
  for (const s of event.sessions.filter(isWhole)) {
    const memo = bySlug.get(s.memo);
    if (!memo) continue;
    rows.push({
      time: s.time,
      whole: true,
      slots: [
        {
          time: s.time,
          room: s.room ?? "Everyone",
          memo,
          leaders: s.leaders ?? leadersOf(memo),
          remote: s.remote,
        },
      ],
    });
  }
  rows.sort((a, b) => hour(a.time) - hour(b.time));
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
      `| ${displayTime(r.time)} | ${r.slots
        .map((s) => {
          if (!s.memo) return "open slot";
          const extra = [
            s.leaders.length && `led by ${s.leaders.join(", ")}`,
            s.remote && `remote: ${s.remote}`,
          ].filter(Boolean);
          const link = `[${s.memo.title}](${site}/memos/${s.memo.slug})`;
          return extra.length ? `${link} (${extra.join("; ")})` : link;
        })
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

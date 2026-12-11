"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { externalUrl } from "@/lib/external-url";

// The People tab of /admin: the invite whitelist and RSVPs in one table (convex/invites.ts#crm).
// A funnel bar filters by stage; click a row to open its record on the right and edit it there.
// Keys: / search, j/k move between people, Esc closes. Shift-click selects a range.

type Row = NonNullable<FunctionReturnType<typeof api.invites.crm>>[number];
type Update = ReturnType<typeof useMutation<typeof api.invites.updateCrm>>;
type Patch = Parameters<Update>[0]["patch"];

const STAGES = [
  "not invited",
  "invited",
  "re-pinged",
  "yes",
  "maybe",
  "no",
  "requested",
  "accepted",
  "declined",
] as const;
type Stage = (typeof STAGES)[number];

// Where someone is. An answer beats outreach; people who came in without an invite are
// "requested" (waiting on us), "accepted" or "declined".
function stageOf(r: Row): Stage {
  if (r.attending) return r.attending;
  if (!r.inviteId) return r.status ?? "requested";
  if (r.repingedAt) return "re-pinged";
  if (r.invitedAt) return "invited";
  return "not invited";
}

const CHIP: Record<Stage, string> = {
  "not invited": "bg-surface text-muted",
  invited: "bg-agent-tint text-agent-text",
  "re-pinged": "bg-agent-tint-2 text-agent-text",
  yes: "bg-accept-tint text-accept",
  maybe: "bg-human-tint text-ink",
  no: "bg-reject-tint text-reject",
  requested: "bg-human-tint-2 text-ink",
  accepted: "bg-accept-tint text-accept",
  declined: "bg-surface text-reject",
};

// Solid fills for the funnel bar, in the same hue families as the chips.
const BAR: Record<Stage, string> = {
  "not invited": "bg-line text-ink",
  invited: "bg-agent-tint-2 text-agent-text",
  "re-pinged": "bg-agent text-white",
  yes: "bg-accept text-white",
  maybe: "bg-human-tint-2 text-ink",
  no: "bg-reject text-white",
  requested: "bg-human text-white",
  accepted: "bg-accept-tint text-accept",
  declined: "bg-reject-tint text-reject",
};

const DAY = 24 * 60 * 60 * 1000;
const FOLLOW_UP_AFTER = 2 * DAY;

// Invited a while ago, no answer, not nudged since.
function needsFollowUp(r: Row, now: number) {
  const last = r.repingedAt ?? r.invitedAt;
  return !r.attending && !!r.inviteId && !!last && now - last > FOLLOW_UP_AFTER;
}

type SortKey = "name" | "stage" | "invitedAt" | "repingedAt" | "affiliation" | "location";

const short = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function ago(t: number, now: number) {
  const d = Math.floor((now - t) / DAY);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

function isTyping(el: EventTarget | null) {
  return el instanceof HTMLElement && !!el.closest("input, textarea, select, [contenteditable]");
}

export function People() {
  const rows = useQuery(api.invites.crm);
  const update = useMutation(api.invites.updateCrm);
  const remove = useMutation(api.invites.remove);
  const [now] = useState(() => Date.now());
  const [q, setQ] = useState("");
  const [stages, setStages] = useState<Set<Stage>>(new Set());
  const [followUp, setFollowUp] = useState(false);
  const [vis, setVis] = useState<"all" | "public" | "private">("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "stage", dir: 1 });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [lastPicked, setLastPicked] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const search = useRef<HTMLInputElement>(null);

  const view = useMemo(() => {
    if (!rows) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out = rows.filter((r) => {
      if (stages.size && !stages.has(stageOf(r))) return false;
      if (followUp && !needsFollowUp(r, now)) return false;
      if (vis === "public" && !r.public) return false;
      if (vis === "private" && r.public) return false;
      const hay = [r.name, r.email, r.affiliation, r.relevance, r.location, r.notes, r.rsvpNote]
        .join(" ")
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const val = (r: Row) =>
      sort.key === "stage" ? STAGES.indexOf(stageOf(r)) : (r[sort.key] ?? null);
    return out.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x === y) return a.name.localeCompare(b.name);
      if (x === null) return 1; // blanks last either way
      if (y === null) return -1;
      return (String(x).localeCompare(String(y), undefined, { numeric: true }) || 0) * sort.dir;
    });
  }, [rows, q, stages, followUp, vis, sort, now]);

  const openRow = view.find((r) => r.key === open) ?? rows?.find((r) => r.key === open);

  // Keyboard: / to search, j/k (or arrows) to step through the open record, Esc to close.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (isTyping(e.target)) (e.target as HTMLElement).blur();
        else if (open) setOpen(null);
        else setPicked(new Set());
        return;
      }
      if (isTyping(e.target)) return;
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      }
      const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
      if (step && view.length) {
        e.preventDefault();
        const i = view.findIndex((r) => r.key === open);
        const next = view[Math.min(view.length - 1, Math.max(0, i + step))];
        setOpen(next.key);
        document.getElementById(`row-${next.key}`)?.scrollIntoView({ block: "nearest" });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, view]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!rows) return null;

  const counts = new Map<Stage, number>();
  for (const r of rows) counts.set(stageOf(r), (counts.get(stageOf(r)) ?? 0) + 1);
  const followUps = rows.filter((r) => needsFollowUp(r, now)).length;
  const waiting = rows.filter((r) => !r.inviteId && r.status === "requested");
  const pickedRows = view.filter((r) => picked.has(r.key));
  const pickedInvites = pickedRows.filter((r) => r.inviteId);
  const allPicked = view.length > 0 && view.every((r) => picked.has(r.key));
  const filtered = !!(q || stages.size || vis !== "all" || followUp);

  function toggleStage(s: Stage) {
    const next = new Set(stages);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    setStages(next);
  }

  function pick(key: string, shift: boolean) {
    const next = new Set(picked);
    const on = !picked.has(key);
    if (shift && lastPicked) {
      const a = view.findIndex((r) => r.key === lastPicked);
      const b = view.findIndex((r) => r.key === key);
      if (a >= 0 && b >= 0)
        for (const r of view.slice(Math.min(a, b), Math.max(a, b) + 1))
          if (on) next.add(r.key);
          else next.delete(r.key);
    } else if (on) next.add(key);
    else next.delete(key);
    setPicked(next);
    setLastPicked(key);
  }

  // Applies one patch to many rows, with an undo that puts each row's old values back.
  async function patchMany(targets: Row[], patch: Patch, text: string) {
    const ids = targets.map((r) => r.inviteId as Id<"invites">);
    const before = targets.map((r) => {
      const old: Record<string, unknown> = {};
      for (const k of Object.keys(patch)) old[k] = r[k as keyof Row] ?? null;
      return { id: r.inviteId as Id<"invites">, patch: old as Patch };
    });
    await update({ ids, patch });
    setToast({
      text,
      undo: () => void Promise.all(before.map((b) => update({ ids: [b.id], patch: b.patch }))),
    });
  }

  async function copyEmails() {
    await navigator.clipboard.writeText(pickedRows.map((r) => r.email).join(", "));
    setToast({ text: `Copied ${pickedRows.length} emails. Paste them into Bcc.` });
  }

  function sortBy(key: SortKey, label: string, className = "") {
    const on = sort.key === key;
    return (
      <th
        className={className}
        aria-sort={on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      >
        <button
          onClick={() => setSort({ key, dir: on ? (-sort.dir as 1 | -1) : 1 })}
          className={`hover:text-ink ${on ? "text-ink" : ""}`}
        >
          {label}
          <span className="ml-1 inline-block w-2">{on ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
        </button>
      </th>
    );
  }

  return (
    <section className="mt-8">
      <Funnel counts={counts} stages={stages} toggle={toggleStage} />

      {waiting.length > 0 && <Waiting rows={waiting} />}

      <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="relative">
          <input
            ref={search}
            type="search"
            placeholder="Search people"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="border-line focus:border-ink w-72 rounded-lg border bg-white py-1.5 pr-8 pl-3 outline-none"
          />
          {!q && (
            <kbd className="border-line text-muted pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border px-1.5 text-xs">
              /
            </kbd>
          )}
        </div>
        {followUps > 0 && (
          <button
            onClick={() => setFollowUp(!followUp)}
            aria-pressed={followUp}
            className={`rounded-full border px-3 py-1 text-sm ${
              followUp
                ? "bg-ink border-ink text-white"
                : "border-agent-tint-2 text-agent-text hover:border-agent"
            }`}
          >
            Needs a nudge ({followUps})
          </button>
        )}
        <select
          value={vis}
          onChange={(e) => setVis(e.target.value as typeof vis)}
          className="border-line rounded-lg border bg-white px-2 py-1.5 text-sm"
        >
          <option value="all">Listed or not</option>
          <option value="public">Listed on /people</option>
          <option value="private">Not listed</option>
        </select>
        <span className="text-muted text-sm">
          {filtered ? `${view.length} of ${rows.length}` : `${rows.length} people`}
        </span>
        {filtered && (
          <button
            onClick={() => {
              setQ("");
              setStages(new Set());
              setVis("all");
              setFollowUp(false);
            }}
            className="text-agent-text text-sm hover:underline"
          >
            Clear filters
          </button>
        )}
        <div className="ml-auto flex gap-2">
          <button
            onClick={() => downloadCsv(view)}
            className="border-line hover:border-ink rounded-full border px-3 py-1 text-sm"
          >
            Export CSV
          </button>
          <button
            onClick={() => setAdding(!adding)}
            className="bg-ink rounded-full px-3 py-1 text-sm text-white"
          >
            {adding ? "Cancel" : "Add person"}
          </button>
        </div>
      </div>

      {adding && (
        <AddPerson
          done={(name) => {
            setAdding(false);
            setToast({ text: `Added ${name} to the invite list.` });
          }}
        />
      )}

      <div className={`mt-4 ${openRow ? "lg:mr-[460px]" : ""}`}>
        <div className="border-line overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-surface-2 text-muted sticky top-0 z-[1]">
              <tr className="[&>th]:px-3 [&>th]:py-2.5 [&>th]:font-semibold [&>th]:whitespace-nowrap">
                <th className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all shown"
                    checked={allPicked}
                    onChange={() =>
                      setPicked(allPicked ? new Set() : new Set(view.map((r) => r.key)))
                    }
                  />
                </th>
                {sortBy("name", "Name")}
                {sortBy("stage", "Stage")}
                {sortBy("invitedAt", "Invited")}
                {sortBy("repingedAt", "Nudged")}
                {sortBy("affiliation", "Affiliation")}
                <th>Notes</th>
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              {view.map((r) => {
                const stage = stageOf(r);
                return (
                  <tr
                    key={r.key}
                    id={`row-${r.key}`}
                    onClick={() => setOpen(r.key === open ? null : r.key)}
                    className={`group cursor-pointer align-top [&>td]:px-3 [&>td]:py-2 ${
                      r.key === open
                        ? "bg-agent-tint"
                        : picked.has(r.key)
                          ? "bg-surface-2"
                          : "hover:bg-surface-2"
                    }`}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.name}`}
                        checked={picked.has(r.key)}
                        onClick={(e) => pick(r.key, e.shiftKey)}
                        readOnly
                      />
                    </td>
                    <td className="min-w-52">
                      <span className="font-semibold">{r.name}</span>
                      {r.public && (
                        <span title="Listed on /people" className="text-muted ml-1.5 text-xs">
                          listed
                        </span>
                      )}
                      <span className="text-muted block text-xs">{r.email}</span>
                    </td>
                    <td>
                      <span className={`rounded-full px-2 py-0.5 whitespace-nowrap ${CHIP[stage]}`}>
                        {stage}
                      </span>
                      {needsFollowUp(r, now) && (
                        <span
                          className="bg-agent ml-1.5 inline-block size-1.5 rounded-full align-middle"
                          title="Needs a nudge"
                        />
                      )}
                    </td>
                    <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <Stamp r={r} field="invitedAt" update={update} now={now} />
                    </td>
                    <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <Stamp r={r} field="repingedAt" update={update} now={now} />
                    </td>
                    <td className="text-muted min-w-32">{r.affiliation}</td>
                    <td className="max-w-md min-w-60">
                      <p className="line-clamp-2 font-serif text-[13.5px]">
                        {r.notes ??
                          (r.rsvpNote && <span className="text-human">{r.rsvpNote}</span>)}
                      </p>
                    </td>
                  </tr>
                );
              })}
              {view.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-muted px-3 py-10 text-center">
                    No one matches. Try fewer filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {openRow && (
        <Record
          key={openRow.key}
          r={openRow}
          now={now}
          update={update}
          close={() => setOpen(null)}
          removed={(name) => {
            setOpen(null);
            setToast({ text: `Took ${name} off the invite list.` });
          }}
        />
      )}

      {(pickedRows.length > 0 || toast) && (
        <div className="fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
          {pickedRows.length > 0 ? (
            <div className="bg-ink flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 text-sm text-white shadow-lg">
              <span className="px-1 font-semibold">{pickedRows.length} selected</span>
              <Bulk onClick={() => void copyEmails()}>Copy emails</Bulk>
              {pickedInvites.length > 0 && (
                <>
                  <Bulk
                    onClick={() =>
                      void patchMany(
                        pickedInvites,
                        { invitedAt: Date.now() },
                        `Marked ${pickedInvites.length} invited.`,
                      )
                    }
                  >
                    Mark invited
                  </Bulk>
                  <Bulk
                    onClick={() =>
                      void patchMany(
                        pickedInvites,
                        { repingedAt: Date.now() },
                        `Marked ${pickedInvites.length} nudged.`,
                      )
                    }
                  >
                    Mark nudged
                  </Bulk>
                  <Bulk
                    onClick={() =>
                      void patchMany(
                        pickedInvites,
                        { public: true },
                        `Listed ${pickedInvites.length} on /people.`,
                      )
                    }
                  >
                    List
                  </Bulk>
                  <Bulk
                    onClick={() =>
                      void patchMany(
                        pickedInvites,
                        { public: false },
                        `Unlisted ${pickedInvites.length}.`,
                      )
                    }
                  >
                    Unlist
                  </Bulk>
                  <Bulk
                    onClick={() => {
                      if (!confirm(`Take ${pickedInvites.length} people off the invite list?`))
                        return;
                      void Promise.all(
                        pickedInvites.map((r) => remove({ id: r.inviteId as Id<"invites"> })),
                      ).then(() => {
                        setPicked(new Set());
                        setToast({ text: `Took ${pickedInvites.length} off the invite list.` });
                      });
                    }}
                  >
                    Remove
                  </Bulk>
                </>
              )}
              <button
                onClick={() => setPicked(new Set())}
                className="px-2 text-white/60 hover:text-white"
              >
                Done
              </button>
            </div>
          ) : (
            toast && (
              <div
                role="status"
                className="bg-ink flex items-center gap-4 rounded-2xl px-4 py-2.5 text-sm text-white shadow-lg"
              >
                {toast.text}
                {toast.undo && (
                  <button
                    onClick={() => {
                      toast.undo!();
                      setToast({ text: "Undone." });
                    }}
                    className="font-semibold underline"
                  >
                    Undo
                  </button>
                )}
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}

function Bulk({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="rounded-full bg-white/15 px-3 py-1 hover:bg-white/25">
      {children}
    </button>
  );
}

// Where everyone is, as one bar: each stage's width is its share of people. Click stages to
// filter the table to them.
function Funnel({
  counts,
  stages,
  toggle,
}: {
  counts: Map<Stage, number>;
  stages: Set<Stage>;
  toggle: (s: Stage) => void;
}) {
  const shown = STAGES.filter((s) => counts.get(s));
  return (
    <div className="flex h-16 overflow-hidden rounded-xl" role="group" aria-label="Filter by stage">
      {shown.map((s) => {
        const n = counts.get(s)!;
        const dim = stages.size > 0 && !stages.has(s);
        return (
          <button
            key={s}
            onClick={() => toggle(s)}
            aria-pressed={stages.has(s)}
            title={`Show only ${s}`}
            style={{ flexGrow: n, flexBasis: 0, minWidth: "3.25rem" }}
            className={`${BAR[s]} flex flex-col items-start justify-center overflow-hidden border-r-2 border-white px-3 text-left transition-opacity last:border-r-0 ${
              dim ? "opacity-25 hover:opacity-50" : "hover:brightness-95"
            }`}
          >
            <span className="text-2xl leading-none font-black tracking-tight tabular-nums">
              {n}
            </span>
            <span className="mt-1 truncate text-xs font-medium">{s}</span>
          </button>
        );
      })}
    </div>
  );
}

// People who RSVP'd without an invite, waiting on an organizer.
function Waiting({ rows }: { rows: Row[] }) {
  const setStatus = useMutation(api.profiles.setStatus);
  return (
    <div className="bg-human-tint border-human-tint-2 mt-6 rounded-xl border p-4">
      <h2 className="font-bold">
        {rows.length === 1 ? "1 person asked" : `${rows.length} people asked`} to come
      </h2>
      <ul className="mt-2 space-y-3">
        {rows.map((r) => (
          <li key={r.key} className="flex flex-wrap items-start gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1">
              <p>
                <span className="font-semibold">{r.name}</span>{" "}
                <span className="text-muted">{r.email}</span>
                {r.affiliation && <span className="text-muted">, {r.affiliation}</span>}
              </p>
              {r.rsvpNote && <p className="mt-0.5 font-serif text-[15px]">{r.rsvpNote}</p>}
              {r.memoIdea && (
                <p className="text-muted mt-0.5 font-serif text-[15px]">Memo idea: {r.memoIdea}</p>
              )}
            </div>
            <Decide id={r.profileId!} setStatus={setStatus} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Decide({
  id,
  setStatus,
}: {
  id: Id<"profiles">;
  setStatus: ReturnType<typeof useMutation<typeof api.profiles.setStatus>>;
}) {
  return (
    <div className="flex gap-2">
      <button
        onClick={() => void setStatus({ id, status: "accepted" })}
        className="bg-accept rounded-full px-3 py-1 text-sm text-white"
      >
        Accept
      </button>
      <button
        onClick={() => void setStatus({ id, status: "declined" })}
        className="border-line hover:border-reject hover:text-reject rounded-full border bg-white px-3 py-1 text-sm"
      >
        Decline
      </button>
    </div>
  );
}

// A date cell in the table: empty stamps today, set shows when (hover for the full time).
function Stamp({
  r,
  field,
  update,
  now,
}: {
  r: Row;
  field: "invitedAt" | "repingedAt";
  update: Update;
  now: number;
}) {
  if (!r.inviteId) return null;
  if (field === "repingedAt" && !r.invitedAt) return null; // nothing to nudge yet
  const at = r[field];
  if (at)
    return <span title={`${new Date(at).toLocaleString()} (${ago(at, now)})`}>{short(at)}</span>;
  return (
    <button
      onClick={() => void update({ ids: [r.inviteId!], patch: { [field]: Date.now() } })}
      className="text-muted hover:text-ink hover:bg-surface rounded px-1.5 opacity-0 group-hover:opacity-100 focus:opacity-100"
      title={field === "invitedAt" ? "Mark invited today" : "Mark nudged today"}
    >
      + today
    </button>
  );
}

// One person's whole record, docked on the right. Text fields save when you leave them.
function Record({
  r,
  now,
  update,
  close,
  removed,
}: {
  r: Row;
  now: number;
  update: Update;
  close: () => void;
  removed: (name: string) => void;
}) {
  const remove = useMutation(api.invites.remove);
  const add = useMutation(api.invites.add);
  const setStatus = useMutation(api.profiles.setStatus);
  const stage = stageOf(r);
  const id = r.inviteId;
  const save = (patch: Patch) => id && void update({ ids: [id], patch });

  return (
    <aside
      aria-label={`${r.name}'s record`}
      className="border-line fixed inset-y-0 right-0 z-30 flex w-full flex-col border-l bg-white shadow-2xl sm:w-[440px]"
    >
      <header className="border-line flex items-start gap-3 border-b px-5 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          {id ? (
            <Field
              value={r.name}
              onSave={(name) => name.trim() && save({ name })}
              className="-mx-1.5 text-2xl font-black tracking-[-0.02em]"
              label="Name"
            />
          ) : (
            <h2 className="text-2xl font-black tracking-[-0.02em]">{r.name}</h2>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span className={`rounded-full px-2 py-0.5 ${CHIP[stage]}`}>{stage}</span>
            <a href={`mailto:${r.email}`} className="text-muted">
              {r.email}
            </a>
            <button
              onClick={() => void navigator.clipboard.writeText(r.email)}
              className="text-muted hover:text-ink text-xs"
            >
              Copy
            </button>
          </div>
        </div>
        <button
          onClick={close}
          aria-label="Close"
          className="text-muted hover:text-ink -mr-1 rounded p-1 text-2xl leading-none"
        >
          ×
        </button>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        {id ? (
          <section>
            <h3 className="text-muted mb-2 text-sm font-semibold">Outreach</h3>
            <div className="grid grid-cols-2 gap-2">
              <Outreach
                label="Invited"
                at={r.invitedAt}
                now={now}
                set={(v) => save({ invitedAt: v })}
              />
              <Outreach
                label="Nudged"
                at={r.repingedAt}
                now={now}
                set={(v) => save({ repingedAt: v })}
              />
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <span className="text-muted">Told us</span>
              <select
                value={r.toldUs ?? ""}
                onChange={(e) =>
                  save({ attending: (e.target.value || null) as Patch["attending"] })
                }
                className="border-line rounded-lg border bg-white px-2 py-1"
              >
                <option value="">nothing yet</option>
                <option value="yes">yes</option>
                <option value="maybe">maybe</option>
                <option value="no">no</option>
              </select>
              <span className="text-muted text-xs">for answers by email or DM</span>
            </label>
          </section>
        ) : (
          <section className="bg-surface-2 rounded-xl p-3 text-sm">
            <p>
              Not on the invite list. They{" "}
              {r.status === "requested" ? "asked to come" : "signed up"} on their own.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {r.status === "requested" && <Decide id={r.profileId!} setStatus={setStatus} />}
              <button
                onClick={() =>
                  void add({
                    email: r.email,
                    name: r.name,
                    affiliation: r.affiliation,
                    public: false,
                  })
                }
                className="border-line hover:border-ink rounded-full border bg-white px-3 py-1"
              >
                Add to invite list
              </button>
            </div>
          </section>
        )}

        {r.profileId && (
          <section>
            <h3 className="text-muted mb-2 text-sm font-semibold">Their RSVP</h3>
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted">Coming</dt>
              <dd>{r.attending ?? "hasn't answered"}</dd>
              {r.aiAlong && r.aiAlong !== "no" && (
                <>
                  <dt className="text-muted">Bringing an AI</dt>
                  <dd>{r.aiAlong}</dd>
                </>
              )}
              {r.url && (
                <>
                  <dt className="text-muted">Site</dt>
                  <dd className="truncate">
                    <a href={externalUrl(r.url)} target="_blank" rel="noreferrer">
                      {r.url}
                    </a>
                  </dd>
                </>
              )}
            </dl>
            {r.bio && <p className="mt-2 font-serif text-[15px]">{r.bio}</p>}
            {r.memoIdea && (
              <p className="bg-surface-2 mt-2 rounded-lg px-3 py-2 font-serif text-[15px]">
                Memo idea: {r.memoIdea}
              </p>
            )}
            {r.rsvpNote && (
              <p className="bg-human-tint mt-2 rounded-lg px-3 py-2 font-serif text-[15px]">
                {r.rsvpNote}
              </p>
            )}
          </section>
        )}
        {id && !r.profileId && <p className="text-muted text-sm">Hasn&apos;t signed in yet.</p>}

        {id && (
          <section className="space-y-4">
            <Field
              label="Notes (organizers only)"
              value={r.notes}
              onSave={(notes) => save({ notes })}
              multiline
              serif
            />
            <Field
              label="Affiliation"
              value={r.affiliation}
              onSave={(v) => save({ affiliation: v })}
            />
            <Field label="Location" value={r.location} onSave={(v) => save({ location: v })} />
            <Field
              label="Relevance (shown on /people when listed)"
              value={r.relevance}
              onSave={(v) => save({ relevance: v })}
              multiline
              serif
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={r.public}
                onChange={(e) => save({ public: e.target.checked })}
              />
              List on /people until they answer
            </label>
          </section>
        )}
      </div>

      <footer className="border-line text-muted flex items-center gap-3 border-t px-5 py-3 text-xs">
        <span>
          <kbd className="border-line rounded border px-1">j</kbd>{" "}
          <kbd className="border-line rounded border px-1">k</kbd> next and previous,{" "}
          <kbd className="border-line rounded border px-1">esc</kbd> close
        </span>
        {id && (
          <button
            onClick={() => {
              if (!confirm(`Take ${r.name} off the invite list?`)) return;
              void remove({ id }).then(() => removed(r.name));
            }}
            className="hover:text-reject ml-auto"
          >
            Remove from invite list
          </button>
        )}
      </footer>
    </aside>
  );
}

function Outreach({
  label,
  at,
  now,
  set,
}: {
  label: string;
  at?: number;
  now: number;
  set: (v: number | null) => void;
}) {
  if (!at)
    return (
      <button
        onClick={() => set(Date.now())}
        className="border-line hover:border-ink text-muted hover:text-ink rounded-xl border border-dashed px-3 py-2.5 text-left text-sm"
      >
        Mark {label.toLowerCase()} today
      </button>
    );
  return (
    <div className="bg-agent-tint text-agent-text rounded-xl px-3 py-2.5 text-sm">
      <p className="font-semibold">
        {label} {short(at)}
      </p>
      <p className="flex justify-between">
        {ago(at, now)}
        <button onClick={() => set(null)} className="hover:text-reject text-xs opacity-70">
          Clear
        </button>
      </p>
    </div>
  );
}

// A text field that saves when it loses focus (or on Enter, for one-liners).
function Field({
  label,
  value,
  onSave,
  multiline,
  serif,
  className = "",
}: {
  label: string;
  value?: string;
  onSave: (v: string) => void;
  multiline?: boolean;
  serif?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const [saved, setSaved] = useState(false);
  const commit = () => {
    if (draft === (value ?? "")) return;
    onSave(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };
  const base = `border-line focus:border-ink w-full rounded-lg border bg-white px-2.5 py-1.5 outline-none ${serif ? "font-serif text-[15px]" : "text-sm"}`;
  const titleStyle =
    "w-full rounded-lg border border-transparent px-1.5 py-0.5 outline-none hover:border-line focus:border-ink";
  const props = {
    value: draft,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: commit,
    "aria-label": label,
  };
  if (className)
    return (
      <input
        {...props}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className={`${titleStyle} ${className}`}
      />
    );
  return (
    <label className="block">
      <span className="text-muted mb-1 flex justify-between text-sm font-semibold">
        {label}
        {saved && <span className="text-accept font-normal">Saved</span>}
      </span>
      {multiline ? (
        <textarea {...props} rows={4} className={`${base} resize-y leading-relaxed`} />
      ) : (
        <input
          {...props}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className={base}
        />
      )}
    </label>
  );
}

// Adds someone to the invite list. Signing in with this email will accept them.
function AddPerson({ done }: { done: (name: string) => void }) {
  const add = useMutation(api.invites.add);
  const [f, setF] = useState({
    name: "",
    email: "",
    affiliation: "",
    relevance: "",
    public: false,
  });
  const [error, setError] = useState("");
  const input = "border-line focus:border-ink rounded-lg border bg-white px-3 py-1.5 outline-none";
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await add(f);
      done(f.name);
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn't add them. Try again.");
    }
  }
  return (
    <form
      onSubmit={submit}
      className="bg-surface-2 border-line mt-4 flex flex-wrap items-center gap-2 rounded-xl border p-3"
    >
      <input
        required
        autoFocus
        placeholder="Name"
        value={f.name}
        onChange={(e) => setF({ ...f, name: e.target.value })}
        className={input}
      />
      <input
        required
        type="email"
        placeholder="Email"
        value={f.email}
        onChange={(e) => setF({ ...f, email: e.target.value })}
        className={input}
      />
      <input
        placeholder="Affiliation"
        value={f.affiliation}
        onChange={(e) => setF({ ...f, affiliation: e.target.value })}
        className={input}
      />
      <input
        placeholder="Why they're relevant (public if listed)"
        value={f.relevance}
        onChange={(e) => setF({ ...f, relevance: e.target.value })}
        className={`${input} min-w-64 flex-1`}
      />
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          checked={f.public}
          onChange={(e) => setF({ ...f, public: e.target.checked })}
        />
        List on /people
      </label>
      <button className="bg-ink rounded-full px-4 py-1.5 text-sm text-white">
        Add to invite list
      </button>
      {error && <p className="text-reject w-full text-sm">{error}</p>}
    </form>
  );
}

function downloadCsv(rows: Row[]) {
  const cols = [
    "name",
    "email",
    "stage",
    "invited",
    "nudged",
    "affiliation",
    "relevance",
    "location",
    "notes",
    "listed",
  ];
  const esc = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const iso = (t?: number) => (t ? new Date(t).toISOString().slice(0, 10) : "");
  const lines = rows.map((r) =>
    [
      r.name,
      r.email,
      stageOf(r),
      iso(r.invitedAt),
      iso(r.repingedAt),
      r.affiliation,
      r.relevance,
      r.location,
      r.notes,
      r.public,
    ]
      .map(esc)
      .join(","),
  );
  const blob = new Blob([[cols.join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "cooperate-people.csv";
  a.click();
}

"use client";

import { useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@/convex/_generated/dataModel";

// Organizers' CRM over the invite whitelist and RSVPs (convex/invites.ts#crm).
// Airtable-ish: search, stage chips, filters, sortable columns, inline edits, bulk actions.

type Row = NonNullable<FunctionReturnType<typeof api.invites.crm>>[number];

const STAGES = [
  "not invited",
  "invited",
  "re-pinged",
  "yes",
  "maybe",
  "no",
  "requested",
  "accepted",
] as const;
type Stage = (typeof STAGES)[number];

// Where someone is in the funnel. An answer beats outreach; people who came in without an
// invite are "requested" (waiting on us) or "accepted".
function stageOf(r: Row): Stage {
  if (r.attending) return r.attending;
  if (!r.inviteId) return r.status === "accepted" ? "accepted" : "requested";
  if (r.repingedAt) return "re-pinged";
  if (r.invitedAt) return "invited";
  return "not invited";
}

const STAGE_STYLE: Record<Stage, string> = {
  "not invited": "bg-surface text-muted",
  invited: "bg-agent-tint text-agent-text",
  "re-pinged": "bg-agent-tint-2 text-agent-text",
  yes: "bg-accept-tint text-accept",
  maybe: "bg-human-tint text-ink",
  no: "bg-reject-tint text-reject",
  requested: "bg-human-tint-2 text-ink",
  accepted: "bg-accept-tint text-accept",
};

type SortKey =
  "name" | "stage" | "invitedAt" | "repingedAt" | "affiliation" | "location" | "addedAt";

const fmt = (t?: number) =>
  t ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

export default function Crm() {
  const rows = useQuery(api.invites.crm);
  const update = useMutation(api.invites.updateCrm);
  const [q, setQ] = useState("");
  const [stages, setStages] = useState<Set<Stage>>(new Set());
  const [vis, setVis] = useState<"all" | "public" | "private">("all");
  const [hasNotes, setHasNotes] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const view = useMemo(() => {
    if (!rows) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out = rows.filter((r) => {
      if (stages.size && !stages.has(stageOf(r))) return false;
      if (vis === "public" && !r.public) return false;
      if (vis === "private" && r.public) return false;
      if (hasNotes && !r.notes) return false;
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
  }, [rows, q, stages, vis, hasNotes, sort]);

  if (rows === undefined) return null;
  if (rows === null)
    return (
      <main className="mx-auto max-w-4xl px-5 py-12">
        <p>Organizers only.</p>
      </main>
    );

  const counts = new Map<Stage, number>();
  for (const r of rows) counts.set(stageOf(r), (counts.get(stageOf(r)) ?? 0) + 1);
  const pickedInvites = view
    .filter((r) => picked.has(r.key) && r.inviteId)
    .map((r) => r.inviteId as Id<"invites">);
  const allPicked = view.length > 0 && view.every((r) => picked.has(r.key));

  function toggleStage(s: Stage) {
    const next = new Set(stages);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    setStages(next);
  }
  function header(key: SortKey, label: string) {
    const on = sort.key === key;
    return (
      <button
        onClick={() => setSort({ key, dir: on ? (-sort.dir as 1 | -1) : 1 })}
        className="hover:text-ink font-semibold"
      >
        {label}
        {on ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
      </button>
    );
  }
  async function bulk(patch: Parameters<typeof update>[0]["patch"]) {
    await update({ ids: pickedInvites, patch });
    setPicked(new Set());
  }

  return (
    <main className="px-5 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-5xl font-black tracking-[-0.04em]">CRM</h1>
          <p className="text-muted mt-2">
            {rows.length} people · showing {view.length}. Click a cell to edit; dates toggle.
          </p>
        </div>
        <button
          onClick={() => downloadCsv(view)}
          className="border-line hover:bg-surface rounded-full border px-3 py-1 text-sm"
        >
          Export CSV
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <input
          autoFocus
          placeholder="Search name, email, org, notes…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="border-line w-72 rounded-lg border bg-white px-3 py-1.5"
        />
        {STAGES.filter((s) => counts.get(s)).map((s) => (
          <button
            key={s}
            onClick={() => toggleStage(s)}
            className={`rounded-full px-3 py-1 text-sm ${
              stages.has(s) ? "bg-ink text-white" : `${STAGE_STYLE[s]} hover:opacity-80`
            }`}
          >
            {s} <span className="opacity-60">{counts.get(s)}</span>
          </button>
        ))}
        <select
          value={vis}
          onChange={(e) => setVis(e.target.value as typeof vis)}
          className="border-line rounded-lg border bg-white px-2 py-1.5 text-sm"
        >
          <option value="all">Public + private</option>
          <option value="public">Public only</option>
          <option value="private">Private only</option>
        </select>
        <label className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={hasNotes}
            onChange={(e) => setHasNotes(e.target.checked)}
          />
          Has notes
        </label>
        {(q || stages.size || vis !== "all" || hasNotes) && (
          <button
            onClick={() => {
              setQ("");
              setStages(new Set());
              setVis("all");
              setHasNotes(false);
            }}
            className="text-muted hover:text-ink text-sm"
          >
            Clear filters
          </button>
        )}
      </div>

      {pickedInvites.length > 0 && (
        <div className="bg-ink sticky top-0 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm text-white">
          <span className="mr-2">{pickedInvites.length} selected</span>
          <Bulk onClick={() => bulk({ invitedAt: Date.now() })}>Mark invited</Bulk>
          <Bulk onClick={() => bulk({ repingedAt: Date.now() })}>Mark re-pinged</Bulk>
          <Bulk onClick={() => bulk({ invitedAt: null, repingedAt: null })}>Clear outreach</Bulk>
          <Bulk onClick={() => bulk({ public: true })}>Make public</Bulk>
          <Bulk onClick={() => bulk({ public: false })}>Make private</Bulk>
          <button onClick={() => setPicked(new Set())} className="ml-auto opacity-70">
            Deselect
          </button>
        </div>
      )}

      <div className="border-line mt-4 overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="bg-surface-2 text-muted">
            <tr className="[&>th]:px-2 [&>th]:py-2 [&>th]:whitespace-nowrap">
              <th className="w-8">
                <input
                  type="checkbox"
                  checked={allPicked}
                  onChange={() =>
                    setPicked(allPicked ? new Set() : new Set(view.map((r) => r.key)))
                  }
                />
              </th>
              <th>{header("name", "Name")}</th>
              <th>{header("stage", "Stage")}</th>
              <th>{header("invitedAt", "Invited")}</th>
              <th>{header("repingedAt", "Re-pinged")}</th>
              <th>{header("affiliation", "Affiliation")}</th>
              <th>Relevance</th>
              <th>{header("location", "Location")}</th>
              <th>Notes</th>
              <th>Public</th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {view.map((r) => (
              <tr key={r.key} className="hover:bg-surface-2 align-top [&>td]:px-2 [&>td]:py-1.5">
                <td>
                  <input
                    type="checkbox"
                    checked={picked.has(r.key)}
                    onChange={() => {
                      const next = new Set(picked);
                      if (next.has(r.key)) next.delete(r.key);
                      else next.add(r.key);
                      setPicked(next);
                    }}
                  />
                </td>
                <td className="min-w-48">
                  <Cell r={r} field="name" update={update} className="font-semibold" />
                  <a href={`mailto:${r.email}`} className="text-muted block text-xs no-underline">
                    {r.email}
                  </a>
                  {r.rsvpNote && (
                    <p className="bg-human-tint mt-1 rounded px-1.5 text-xs">{r.rsvpNote}</p>
                  )}
                  {r.memoIdea && (
                    <p className="bg-surface mt-1 rounded px-1.5 text-xs">Memo: {r.memoIdea}</p>
                  )}
                </td>
                <td>
                  <span
                    className={`rounded-full px-2 py-0.5 whitespace-nowrap ${STAGE_STYLE[stageOf(r)]}`}
                  >
                    {stageOf(r)}
                  </span>
                </td>
                <td>
                  <DateToggle r={r} field="invitedAt" update={update} />
                </td>
                <td>
                  <DateToggle r={r} field="repingedAt" update={update} />
                </td>
                <td className="min-w-32">
                  <Cell r={r} field="affiliation" update={update} />
                </td>
                <td className="min-w-64">
                  <Cell r={r} field="relevance" update={update} multiline />
                </td>
                <td className="min-w-24">
                  <Cell r={r} field="location" update={update} />
                </td>
                <td className="min-w-64">
                  <Cell r={r} field="notes" update={update} multiline />
                </td>
                <td>
                  {r.inviteId && (
                    <input
                      type="checkbox"
                      checked={r.public}
                      onChange={(e) =>
                        void update({ ids: [r.inviteId!], patch: { public: e.target.checked } })
                      }
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

type Update = ReturnType<typeof useMutation<typeof api.invites.updateCrm>>;

function Bulk({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="rounded-full bg-white/15 px-3 py-0.5 hover:bg-white/25">
      {children}
    </button>
  );
}

// Click to edit; Enter or blur saves, Escape cancels. Profile-only rows are read-only.
function Cell({
  r,
  field,
  update,
  multiline,
  className = "",
}: {
  r: Row;
  field: "name" | "affiliation" | "relevance" | "location" | "notes";
  update: Update;
  multiline?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = r[field] ?? "";
  if (!r.inviteId) return <span className={className}>{value}</span>;
  if (draft === null)
    return (
      <button
        onClick={() => setDraft(value)}
        className={`hover:bg-surface block min-h-6 w-full rounded px-1 text-left ${className}`}
      >
        {value || <span className="text-line">—</span>}
      </button>
    );
  const save = () => {
    if (draft !== value) void update({ ids: [r.inviteId!], patch: { [field]: draft } });
    setDraft(null);
  };
  const props = {
    autoFocus: true,
    value: draft,
    onBlur: save,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Escape") setDraft(null);
      if (e.key === "Enter" && !(multiline && e.shiftKey)) {
        e.preventDefault();
        save();
      }
    },
    className: "border-agent w-full rounded border bg-white px-1",
  };
  return multiline ? <textarea rows={3} {...props} /> : <input {...props} />;
}

// Empty: click to stamp today. Set: shows the date; click to clear.
function DateToggle({
  r,
  field,
  update,
}: {
  r: Row;
  field: "invitedAt" | "repingedAt";
  update: Update;
}) {
  if (!r.inviteId) return null;
  const at = r[field];
  return (
    <button
      title={at ? `${new Date(at).toLocaleString()} · click to clear` : "Mark today"}
      onClick={() =>
        void update({ ids: [r.inviteId!], patch: { [field]: at ? null : Date.now() } })
      }
      className={`rounded px-1.5 whitespace-nowrap ${at ? "hover:line-through" : "text-line hover:text-ink"}`}
    >
      {at ? `✓ ${fmt(at)}` : "＋"}
    </button>
  );
}

function downloadCsv(rows: Row[]) {
  const cols = [
    "name",
    "email",
    "stage",
    "invited",
    "repinged",
    "affiliation",
    "relevance",
    "location",
    "notes",
    "public",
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
  a.download = "cooperate-crm.csv";
  a.click();
}

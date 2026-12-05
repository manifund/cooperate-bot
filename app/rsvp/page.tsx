"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AskAi } from "@/components/ask-ai";
import { SignIn } from "@/app/sign-in/sign-in";
import { api } from "@/convex/_generated/api";
import { calendarUrl, event } from "@/lib/event";
import { parseFill, type Fill } from "@/lib/rsvp-prompt";

type AiAlong = "no" | "claude" | "chatgpt" | "other";

const FILL_STORE = "cooperate.rsvp-fill";

// Answers an AI drafted, from a /rsvp#fill&... link. Kept in localStorage so
// they survive signing in (OAuth and magic links drop the hash).
function useAiFill() {
  const [fill, setFill] = useState<Fill | null>(null);
  useEffect(() => {
    const load = () => {
      const fromHash = parseFill(window.location.hash);
      if (fromHash) {
        localStorage.setItem(FILL_STORE, JSON.stringify(fromHash));
        history.replaceState(null, "", window.location.pathname + window.location.search);
        return setFill(fromHash);
      }
      try {
        setFill(JSON.parse(localStorage.getItem(FILL_STORE) ?? "null"));
      } catch {}
    };
    load();
    // Pasting the link into a tab already on /rsvp only changes the hash.
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);
  const clear = () => {
    localStorage.removeItem(FILL_STORE);
    setFill(null);
  };
  return { fill, clear };
}

export default function Rsvp() {
  const me = useQuery(api.profiles.me);
  const [editing, setEditing] = useState(false);
  const { fill, clear } = useAiFill();
  const p = me?.profile;
  const showForm = !p || editing || !!fill;

  return (
    <main className="mx-auto max-w-xl px-5 py-14 sm:px-8">
      <p className="text-muted font-mono text-[13px]">
        {event.date} · {event.time} · {event.venue}, {event.address}
      </p>
      <h1 className="mt-3 text-5xl font-black tracking-[-0.04em]">
        {p?.status === "accepted" ? "You’re going" : "Request an invite"}
      </h1>
      <p className="text-muted mt-3">
        {event.size}. Organizers review every request. Once you’re in, you can comment, react, chat
        and write memos.
      </p>

      {fill ? (
        <div className="bg-agent-tint text-agent-text mt-8 rounded-xl p-4">
          <p>
            <span className="font-bold">Your AI filled this in.</span>{" "}
            {me === null
              ? "Sign in, then check its answers and send. You can change anything."
              : "Check the answers in blue, change anything, then send."}
          </p>
          {me === null && <FillPreview fill={fill} />}
        </div>
      ) : (
        me !== undefined && showForm && <AskAi />
      )}

      {me === undefined ? null : me === null ? (
        <div className="mt-8">
          <p className="font-medium">
            {fill
              ? "Sign in so we know who’s asking."
              : "Or do it yourself. First, sign in so we know who’s asking."}
          </p>
          <Suspense>
            <SignIn next="/rsvp" />
          </Suspense>
        </div>
      ) : !showForm && p ? (
        <Status status={p.status} onEdit={() => setEditing(true)} />
      ) : (
        <RsvpForm
          key={fill ? "ai" : "you"}
          initial={{
            name: fill?.name ?? p?.name ?? me.name ?? "",
            affiliation: fill?.affiliation ?? p?.affiliation ?? "",
            url: fill?.url ?? p?.url ?? "",
            bio: fill?.bio ?? p?.bio ?? "",
            memoIdea: fill?.memoIdea ?? p?.memoIdea ?? "",
            aiAlong: ((fill?.ai as AiAlong | undefined) ?? p?.aiAlong ?? "claude") as AiAlong,
          }}
          fromAi={new Set(Object.keys(fill ?? {}).map((k) => (k === "ai" ? "aiAlong" : k)))}
          email={me.email}
          isUpdate={!!p}
          onDone={() => {
            clear();
            setEditing(false);
          }}
        />
      )}
    </main>
  );
}

const FILL_LABELS: [keyof Fill, string][] = [
  ["name", "Name"],
  ["ai", "Bringing an AI"],
  ["memoIdea", "Memo idea"],
  ["affiliation", "Works on"],
  ["url", "Website"],
  ["bio", "Bio"],
];
const AI_NAMES: Record<string, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  other: "Another AI",
  no: "Just me",
};

// The AI's answers, read-only, so signed-out visitors see what they'll be sending.
function FillPreview({ fill }: { fill: Fill }) {
  const rows = FILL_LABELS.filter(([k]) => fill[k]);
  return (
    <dl className="border-agent-tint-2 text-ink mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t pt-4">
      {rows.map(([k, label]) => (
        <div key={k} className="contents">
          <dt className="text-agent-text font-medium">{label}</dt>
          <dd className="break-words whitespace-pre-line">
            {k === "ai" ? (AI_NAMES[fill.ai!] ?? fill.ai) : fill[k]}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Status({ status, onEdit }: { status: string; onEdit: () => void }) {
  return (
    <div className="mt-8 flex flex-col gap-5">
      {status === "accepted" ? (
        <>
          <p className="text-lg">Next steps:</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>
              <Link href="/memos" className="underline">
                Comment on a memo
              </Link>
              , or{" "}
              <Link href="/memos/new" className="underline">
                write one
              </Link>
              .
            </li>
            <li>
              <Link href="/people" className="underline">
                See who’s coming
              </Link>
              .
            </li>
            <li>
              <a
                href={calendarUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                Add it to your calendar
              </a>
              .
            </li>
          </ul>
        </>
      ) : status === "requested" ? (
        <p className="bg-agent-tint rounded-xl p-4">
          Request received. An organizer will confirm by email. You can read everything meanwhile.
        </p>
      ) : (
        <p className="bg-surface rounded-xl p-4">
          We couldn’t fit you in this time. We’ll let you know about future memo sessions.
        </p>
      )}
      <button
        onClick={onEdit}
        className="border-ink self-start rounded-lg border-[1.5px] px-4 py-2 font-medium"
      >
        Edit your profile
      </button>
    </div>
  );
}

type Fields = {
  name: string;
  affiliation: string;
  url: string;
  bio: string;
  memoIdea: string;
  aiAlong: AiAlong;
};

function RsvpForm({
  initial,
  email,
  isUpdate,
  onDone,
  fromAi,
}: {
  initial: Fields;
  fromAi: Set<string>;
  email: string;
  isUpdate: boolean;
  onDone: () => void;
}) {
  const rsvp = useMutation(api.profiles.rsvp);
  const [f, setF] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Fields) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  // Untouched AI answers show in blue, like everything else an AI does here.
  const ai = (k: keyof Fields) => fromAi.has(k) && f[k] === initial[k];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await rsvp(f);
      onDone();
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const base =
    "mt-1.5 w-full rounded-lg border-[1.5px] px-3 py-2.5 font-normal focus:border-agent focus:outline-none";
  const input = (k: keyof Fields) =>
    `${base} ${ai(k) ? "border-agent bg-agent-tint text-agent-text" : "border-ink"}`;
  const label = "block font-medium";
  return (
    <form onSubmit={submit} className="mt-8 flex flex-col gap-5">
      <p className="text-muted text-sm">Signed in as {email}</p>
      <label className={label}>
        Name
        <input required value={f.name} onChange={set("name")} className={input("name")} />
      </label>
      <fieldset>
        <legend className="font-medium">Bringing an AI along?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(
            [
              ["claude", "Claude"],
              ["chatgpt", "ChatGPT"],
              ["other", "Another AI"],
              ["no", "Just me"],
            ] as const
          ).map(([v, l]) => (
            <label
              key={v}
              className={`cursor-pointer rounded-full border-[1.5px] px-4 py-1.5 ${
                f.aiAlong === v ? "border-agent bg-agent text-white" : "border-ink"
              }`}
            >
              <input
                type="radio"
                name="aiAlong"
                value={v}
                checked={f.aiAlong === v}
                onChange={() => setF({ ...f, aiAlong: v })}
                className="sr-only"
              />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>
        What would you write a memo about?{" "}
        <span className="text-muted font-normal">(optional)</span>
        <textarea
          rows={3}
          value={f.memoIdea}
          onChange={set("memoIdea")}
          className={input("memoIdea")}
        />
      </label>
      <label className={label}>
        Where you work, or what on <span className="text-muted font-normal">(public)</span>
        <input
          value={f.affiliation}
          onChange={set("affiliation")}
          className={input("affiliation")}
        />
      </label>
      <label className={label}>
        Website <span className="text-muted font-normal">(public)</span>
        <input
          value={f.url}
          onChange={set("url")}
          placeholder="https://"
          className={input("url")}
        />
      </label>
      <label className={label}>
        Short bio <span className="text-muted font-normal">(public)</span>
        <textarea rows={2} value={f.bio} onChange={set("bio")} className={input("bio")} />
      </label>
      {error && <p className="text-reject">{error}</p>}
      <button
        disabled={busy}
        className="bg-ink hover:bg-agent self-start rounded-lg px-5 py-2.5 font-bold text-white disabled:opacity-50"
      >
        {isUpdate ? "Save" : "Request invite"}
      </button>
    </form>
  );
}

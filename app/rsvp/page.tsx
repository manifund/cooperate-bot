"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AskAi } from "@/components/ask-ai";
import { SignIn } from "@/app/sign-in/sign-in";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";
import { calendarUrl, event } from "@/lib/event";
import { parseFill, type Fill } from "@/lib/rsvp-prompt";

type AiAlong = "no" | "claude" | "chatgpt" | "other";
type Attending = "yes" | "maybe" | "no";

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

type Me = NonNullable<FunctionReturnType<typeof api.profiles.me>>;

// The viewer's yes / maybe / no. Accepted people from before invites existed count as yes.
function answerOf(me: Me | null | undefined): Attending | undefined {
  const p = me?.profile;
  if (!p) return undefined;
  return p.attending ?? (p.status === "accepted" && !p.invited ? "yes" : undefined);
}

export default function Rsvp() {
  const me = useQuery(api.profiles.me);
  const [editing, setEditing] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const { fill, clear } = useAiFill();
  const p = me?.profile;
  const invited = !!me?.invite || p?.status === "accepted";
  const answer = answerOf(me);
  const first = (me?.invite?.name ?? p?.name ?? "").split(" ")[0];

  const title =
    me === undefined
      ? ""
      : me === null
        ? "You’re invited"
        : invited
          ? answer === "yes"
            ? "You’re going"
            : answer === "maybe"
              ? "You’re a maybe"
              : answer === "no"
                ? "Sorry you can’t make it"
                : first
                  ? `You’re invited, ${first}`
                  : "You’re invited"
          : p?.status === "requested"
            ? "Request received"
            : "Request an invite";

  return (
    <main className="mx-auto max-w-xl px-5 py-14 sm:px-8">
      <p className="text-muted font-mono text-[13px]">
        {event.dateLong} · {event.time} · {event.venue}, {event.address}
      </p>
      <h1 className="mt-3 min-h-[1.1em] text-5xl font-black tracking-[-0.04em]">{title}</h1>
      <p className="text-muted mt-3">{event.tagline}</p>

      {me === undefined ? null : me === null ? (
        fill || requesting ? (
          <RequestSignedOut fill={fill} />
        ) : (
          <>
            <InvitedBox />
            <button
              onClick={() => setRequesting(true)}
              className="text-muted hover:text-agent mt-10 underline"
            >
              Not invited? Request an invite.
            </button>
          </>
        )
      ) : invited ? (
        <>
          <Answer current={answer} />
          {answer && answer !== "no" && <NextSteps />}
          {editing || fill ? (
            <ProfileForm me={me} fill={fill} onDone={() => (clear(), setEditing(false))} />
          ) : (
            answer && (
              <>
                {answer !== "no" && !(p?.memoIdea && p?.bio) && <AskAi mode="profile" />}
                <button
                  onClick={() => setEditing(true)}
                  className="border-ink mt-8 rounded-lg border-[1.5px] px-4 py-2 font-medium"
                >
                  {answer === "no"
                    ? "Edit your profile"
                    : "Or add a memo idea and edit it yourself"}
                </button>
              </>
            )
          )}
        </>
      ) : p && !editing && !fill ? (
        <Status status={p.status} onEdit={() => setEditing(true)} />
      ) : (
        <>
          {!p && (
            <p className="bg-surface mt-8 rounded-xl p-4">
              {me.email} isn’t on the invite list. Invited at another address?{" "}
              <button onClick={() => authClient.signOut()} className="underline">
                Sign out
              </button>{" "}
              and use that one. Otherwise, ask for an invite below.
            </p>
          )}
          {fill ? <AiFilled signedIn /> : <AskAi />}
          <ProfileForm me={me} fill={fill} onDone={() => (clear(), setEditing(false))} />
        </>
      )}
    </main>
  );
}

// "Invited? Enter your email": greets invitees by name and signs them in with one click.
function InvitedBox() {
  const [email, setEmail] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const found = useQuery(api.invites.lookup, checked ? { email: checked } : "skip");

  async function sendLink() {
    setError(null);
    const { error } = await authClient.signIn.magicLink({ email: checked!, callbackURL: "/rsvp" });
    if (error) setError(error.message ?? "Couldn’t send the link. Try again.");
    else setSent(true);
  }

  const reset = () => {
    setChecked(null);
    setSent(false);
  };

  if (checked && found)
    return (
      <section className="bg-agent-tint mt-8 rounded-2xl p-6">
        <p className="text-2xl font-bold">
          Welcome, {found.name.split(" ")[0]}! You’re on the list.
        </p>
        {sent ? (
          <p className="mt-3">
            We sent a sign-in link to <span className="font-medium">{checked}</span>. Click it and
            you’re in: just tell us yes, maybe or no.
          </p>
        ) : (
          <>
            <p className="mt-2">Sign in to RSVP. No forms to fill in.</p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                onClick={sendLink}
                className="bg-ink hover:bg-agent rounded-lg px-5 py-2.5 font-bold text-white"
              >
                Email me a sign-in link
              </button>
              <button
                onClick={() =>
                  authClient.signIn.social({ provider: "google", callbackURL: "/rsvp" })
                }
                className="border-ink hover:border-agent hover:text-agent rounded-lg border-[1.5px] bg-white px-5 py-2.5 font-bold"
              >
                Continue with Google
              </button>
            </div>
            {error && <p className="text-reject mt-3">{error}</p>}
          </>
        )}
        <button onClick={reset} className="text-muted mt-4 text-sm underline">
          Not you? Use another email
        </button>
      </section>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setChecked(email.trim().toLowerCase());
      }}
      className="border-ink mt-8 rounded-2xl border-[1.5px] bg-white p-6"
    >
      <label className="block text-2xl font-bold" htmlFor="invite-email">
        Invited? Enter your email.
      </label>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          id="invite-email"
          type="email"
          required
          autoFocus
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (checked) setChecked(null);
          }}
          placeholder="you@example.com"
          className="border-ink focus:border-agent min-w-0 flex-1 rounded-lg border-[1.5px] px-3 py-2.5 focus:outline-none"
        />
        <button className="bg-ink hover:bg-agent rounded-lg px-5 py-2.5 font-bold text-white">
          {checked && found === undefined ? "Checking…" : "Continue"}
        </button>
      </div>
      {checked && found === null && (
        <p className="mt-3">
          We don’t have <span className="font-medium">{checked}</span> on the invite list. Try the
          address the invite went to, or request an invite below.
        </p>
      )}
    </form>
  );
}

function RequestSignedOut({ fill }: { fill: Fill | null }) {
  return (
    <>
      {fill ? <AiFilled fill={fill} /> : <AskAi />}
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
    </>
  );
}

function AiFilled({ signedIn, fill }: { signedIn?: boolean; fill?: Fill }) {
  return (
    <div className="bg-agent-tint text-agent-text mt-8 rounded-xl p-4">
      <p>
        <span className="font-bold">Your AI filled this in.</span>{" "}
        {signedIn
          ? "Check the answers in blue, change anything, then send."
          : "Sign in, then check its answers and send. You can change anything."}
      </p>
      {fill && <FillPreview fill={fill} />}
    </div>
  );
}

const ANSWERS: [Attending, string, string][] = [
  ["yes", "Yes, I’ll be there", "See you Friday! Come for whatever part of the day you can."],
  ["maybe", "Maybe", "Thanks for letting us know. Drop by if you can, even for an hour."],
  ["no", "Can’t make it", "Sorry to miss you. The memos and chat stay open to read."],
];

function Answer({ current }: { current?: Attending }) {
  const setAttending = useMutation(api.profiles.setAttending);
  const [busy, setBusy] = useState<Attending | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function pick(a: Attending) {
    setBusy(a);
    setError(null);
    try {
      await setAttending({ attending: a });
    } catch (err) {
      setError(err instanceof ConvexError ? String(err.data) : "Couldn’t save. Try again.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="mt-8">
      <p className="text-lg font-medium">Can you come?</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {ANSWERS.map(([a, label]) => (
          <button
            key={a}
            disabled={busy !== null}
            onClick={() => pick(a)}
            aria-pressed={current === a}
            className={`rounded-xl border-[1.5px] px-4 py-3 text-lg font-bold transition-colors disabled:opacity-60 ${
              current === a
                ? "border-agent bg-agent text-white"
                : "border-ink hover:border-agent hover:text-agent bg-white"
            }`}
          >
            {busy === a ? "Saving…" : label}
          </button>
        ))}
      </div>
      {current && <p className="mt-4">{ANSWERS.find(([a]) => a === current)![2]}</p>}
      {error && <p className="text-reject mt-3">{error}</p>}
    </section>
  );
}

function NextSteps() {
  return (
    <ul className="mt-6 flex list-disc flex-col gap-1.5 pl-5">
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
        <a href={calendarUrl()} target="_blank" rel="noopener noreferrer" className="underline">
          Add it to your calendar
        </a>
        .
      </li>
    </ul>
  );
}

function ProfileForm({ me, fill, onDone }: { me: Me; fill: Fill | null; onDone: () => void }) {
  const p = me.profile;
  return (
    <RsvpForm
      key={fill ? "ai" : "you"}
      initial={{
        name: fill?.name ?? p?.name ?? me.invite?.name ?? me.name ?? "",
        affiliation: fill?.affiliation ?? p?.affiliation ?? "",
        url: fill?.url ?? p?.url ?? "",
        bio: fill?.bio ?? p?.bio ?? "",
        memoIdea: fill?.memoIdea ?? p?.memoIdea ?? "",
        aiAlong: ((fill?.ai as AiAlong | undefined) ?? p?.aiAlong ?? "claude") as AiAlong,
      }}
      fromAi={new Set(Object.keys(fill ?? {}).map((k) => (k === "ai" ? "aiAlong" : k)))}
      email={me.email}
      isUpdate={!!p || !!me.invite}
      onDone={onDone}
    />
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
      {status === "requested" ? (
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
        Edit your request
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

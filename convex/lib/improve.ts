// Settings for @bot site improvements, shared by Convex, the Next.js routes, and the runner
// that works inside a Vercel Sandbox (scripts/improve-runner.ts). The runner imports this file
// on its own, so keep it free of imports.

// review: always open a PR for an organizer to merge.
// automerge: merge whenever typecheck and lint pass.
// classify: a second model call (MERGE_REVIEW_MODEL) answers a fixed checklist about the
// change (lib/improve-finish.ts#CHECKLIST); any yes means a PR for an organizer, else it merges.
export const MERGE_POLICY: "review" | "automerge" | "classify" = "classify";

// Production builds push convex/ before building (vercel.json), so merged backend changes
// deploy themselves. There's no test backend, so at most this many changes under convex/
// merge without an organizer in 24 hours.
export const BACKEND_AUTOMERGES_PER_DAY = 5;

export const REPO = "manifund/cooperate-bot";
// Where Vercel Sandbox clones a git source: /vercel/<repo name>, not the default cwd
// (/vercel/sandbox), which doesn't exist then. just-write uses /vercel/just-write the same way.
export const SANDBOX_ROOT = "/vercel/cooperate-bot";
export const AGENT_MODEL = "anthropic/claude-opus-5.5"; // OpenRouter slug, for code runs
export const ANSWER_MODEL = "anthropic/claude-opus-5.5"; // answers questions in chat
export const MERGE_REVIEW_MODEL = "anthropic/claude-opus-5.5";
// Decides whether a message without @bot is still meant for the bot (AUTO_REPLY_CHANNELS).
export const ADDRESSED_MODEL = "anthropic/claude-haiku-5.5";

// The word that calls the bot in chat. Any channel, top-level or in a thread.
export const MENTION = /(^|[^\w@])@bot\b/i;
export function mentionsBot(text: string) {
  return MENTION.test(text);
}
// Channels (by slug) where the bot also answers messages that seem meant for it without the
// mention: a small model reads each one (improvements.checkAddressed).
export const AUTO_REPLY_CHANNELS = ["site"];

// The bot's profile, seeded by convex/seed.ts (it also authors the starter memos).
export const BOT_EMAIL = "bot@cooperate.bot";
export const BOT_NAME = "bot"; // how chat shows it

// Runs per person per 24 hours, and for everyone combined. Organizers aren't limited.
export const PERSON_DAILY_LIMIT = 20;
export const GLOBAL_DAILY_LIMIT = 100;

// "@bot !code make the header blue". `!` words right after the mention steer a request; a `!`
// word later in the message is just text.
//   !chat  answer in chat, don't change code
//   !code  change the site (skip the check for whether it's a question)
//   !new   change the site in a new PR, not the thread's open one
//   !help  what the bot understands
export type Directions = {
  help: boolean;
  kind: "answer" | "code" | null; // null: the answer model decides
  newPr: boolean;
  problem: string | null; // a `!` word it doesn't know
};

export function readRequest(text: string): Directions {
  const out: Directions = { help: false, kind: null, newPr: false, problem: null };
  let rest = text.replace(/@\S+/g, " ").trim();
  for (let m; (m = /^!([a-z]+)\b/i.exec(rest));) {
    const word = m[1].toLowerCase();
    rest = rest.slice(m[0].length).replace(/^[\s:.,;-]+/, "");
    if (word === "help") out.help = true;
    else if (word === "chat") out.kind = "answer";
    else if (word === "code") out.kind = "code";
    else if (word === "new") {
      out.kind = "code";
      out.newPr = true;
    } else {
      out.problem = `I don’t know “!${word}”.`;
      return out;
    }
  }
  return out;
}

export const HELP = [
  ["@bot <question>", "Answers questions about the event or the site."],
  ["@bot <change>", "Changes the site: opens a PR, and merges it if it looks safe."],
  ["!chat", "Only answer, don’t change code."],
  ["!code", "Change the site, even if it sounds like a question."],
  ["!new", "Start a new PR instead of continuing this thread’s open one."],
  ["!help", "This list."],
] as const;

// Paths a change can't touch and still merge without review: only what guards secrets and
// sign-in (the sandbox boundary, the server secret, GitHub credentials, auth, agent keys).
// Everything else, @bot's own tools and prompts included, is left to the merge review.
export const SENSITIVE_PATHS = [
  /^convex\/auth/,
  /^convex\/(server|runner|agents)\.ts$/,
  /^convex\/lib\/(viewer|improve)\.ts$/, // improve.ts holds this list and the merge policy
  /^app\/api\//,
  /^lib\/(auth-server|auth-client|github|server-secret|improve-finish)\.ts$/,
  /(^|\/)\.env/,
  /^\.github\//,
];

// Paths that merge without review only when their diff adds lines and removes none (new
// tables, indexes, optional fields).
export const ADDITIVE_ONLY_PATHS = [/^convex\/schema\.ts$/];

// How long a run's sandbox may go, and /api/improve's maxDuration.
export const RUN_TIMEOUT_MS = 40 * 60 * 1000;
export const ROUTE_MAX_MS = 5 * 60 * 1000;
// The saved sandbox code runs start from (lib/improve-snapshot.ts): main cloned, bun and its
// dependencies installed. Rebuilt in the background once it's older than SNAPSHOT_MAX_AGE_MS;
// each one expires on its own after SNAPSHOT_KEEP_MS. A run's own `bun install` catches up with
// whatever changed since, so a stale one only costs a few seconds.
export const SNAPSHOT_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export const SNAPSHOT_KEEP_MS = 3 * 24 * 60 * 60 * 1000;
export const SNAPSHOT_LEASE_MS = 10 * 60 * 1000; // one rebuild at a time
// Headless Chromium, so code runs can screenshot what they build (scripts/screenshot.ts).
// Installed into the base snapshot (lib/improve-snapshot.ts), and by the runner in the
// background if the snapshot doesn't have it (scripts/improve-runner/browser.ts). Playwright's
// install-deps only knows apt; on dnf systems (the sandbox's Amazon Linux) the libraries are
// listed here. Writes "ok" or "failed" to BROWSER_DONE, which the screenshot script waits for.
export const BROWSER_DONE = "$HOME/.chromium.done";
export const BROWSER_LOG = "$HOME/.chromium-install.log";
const BROWSER_LIBS = [
  "nss",
  "nspr",
  "atk",
  "at-spi2-atk",
  "cups-libs",
  "libdrm",
  "libxkbcommon",
  "libXcomposite",
  "libXdamage",
  "libXext",
  "libXfixes",
  "libXrandr",
  "libxshmfence",
  "mesa-libgbm",
  "pango",
  "cairo",
  "alsa-lib",
  "dejavu-sans-fonts",
  "dejavu-serif-fonts",
  "google-noto-emoji-color-fonts",
].join(" ");
export const INSTALL_BROWSER = [
  `rm -f ${BROWSER_DONE}`,
  `if command -v apt-get >/dev/null; then sudo -E env PATH="$PATH" bunx playwright-core install-deps chromium-headless-shell || true; elif command -v dnf >/dev/null; then sudo dnf install -y -q --skip-broken ${BROWSER_LIBS} || true; fi`,
  `if bunx playwright-core install chromium-headless-shell; then echo ok > ${BROWSER_DONE}; else echo failed > ${BROWSER_DONE}; fi`,
].join("; ");

// When improvements.reapStale gives up on a run still queued or running.
export const STALE_AFTER_MS = RUN_TIMEOUT_MS + ROUTE_MAX_MS + 2 * 60 * 1000;

// The sandbox holds no site secrets. It gets a random key that only works for its own run
// while it's going (convex/runner.ts); Convex keeps its hash.
export async function hashRunToken(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function branchFor(n: number) {
  return `bot/${n}`;
}

// A branch's latest preview, aliased by .github/workflows/preview-domain.yml (same slug rule).
export function previewUrlFor(branch: string) {
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 63)
    .replace(/^-+|-+$/g, "");
  return `https://${slug}.preview.cooperate.bot`;
}

// "anthropic/claude-opus-5.5" → "Opus 5.5".
export function modelLabel(slug: string) {
  const m = slug.match(/claude-([a-z]+)-([\d.]+)/i);
  if (!m) return slug.replace(/^.*\//, "");
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}`;
}

export type ImprovementStatus =
  | "queued"
  | "running"
  | "answered" // replied without changing code
  | "pr" // PR open, waiting for an organizer
  | "merged"
  | "closed"
  | "failed"
  | "superseded"; // a later run in the same thread took over the PR

// Run logs. Here so the runner clips events the same way.
export const LOG_EVENT_CHARS = 4000;
export const LOG_BATCH_EVENTS = 100;
export const LOG_RUN_EVENTS = 3000;

export function clip(s: string, n: number) {
  if (s.length <= n) return s;
  const keep = Math.max(0, n - 40);
  return `${s.slice(0, keep)}… [${s.length - keep} more characters]`;
}

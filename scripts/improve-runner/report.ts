// What the runner sends to Convex (convex/runner.ts) while it works: checklist steps and the
// detailed log.
import { LOG_BATCH_EVENTS, LOG_EVENT_CHARS, clip } from "../../convex/lib/improve";
import { DRY, OPENROUTER_API_KEY, RUN_TOKEN, env } from "./context";

type LogKind = "step" | "text" | "tool" | "result" | "shell" | "info" | "error";

// Calls a convex/runner.ts mutation for this run. Null if it failed; callers keep working.
export async function runnerMutation(path: string, args: Record<string, unknown> = {}) {
  try {
    const res = await fetch(`${env.CONVEX_URL}/api/mutation`, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path,
        format: "json",
        args: { runToken: RUN_TOKEN, id: env.IMPROVEMENT_ID, ...args },
      }),
    });
    if (!res.ok) {
      console.error(path, "failed", res.status, await res.text());
      return null;
    }
    return ((await res.json()) as { value?: unknown }).value ?? true;
  } catch (err) {
    console.error(path, "failed", err);
    return null;
  }
}

let lastStep = "";
export const currentStep = () => lastStep;
export async function step(label: string) {
  lastStep = label;
  if (DRY) return console.log("[step]", label);
  await flushLogs(); // so the log stays in order
  await runnerMutation("runner:report", { step: label });
}

// Secrets this process knows, and the shapes of common keys, are replaced before anything goes
// into the log (which is public on /improvements).
const SECRETS = [OPENROUTER_API_KEY, RUN_TOKEN].filter((s) => s.length >= 8);
const SECRET_PATTERNS = [
  /\bsk-(?:or|ant)-[\w-]{10,}/g,
  /\b(?:sk|rk)_(?:live|test)_\w{10,}/g,
  /\b(?:ghp|gho|ghs|ghu|github_pat)_\w{20,}/g,
  /\bBearer\s+[\w.~+/-]{16,}=*/gi,
  /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g,
  /\b(?:[A-Z_]*(?:API_KEY|TOKEN|SECRET|DEPLOY_KEY))=\S+/g,
];
export function redact(text: string) {
  let out = text;
  for (const secret of SECRETS) out = out.split(secret).join("[redacted]");
  for (const re of SECRET_PATTERNS) out = out.replace(re, "[redacted]");
  return out;
}

const LOG_LIMITS: Partial<Record<LogKind, number>> = { tool: 1500, result: 2000 };
const buffer: { kind: LogKind; text: string; t: number }[] = [];
export function log(kind: LogKind, text: string) {
  const t = redact(text).trim();
  if (!t) return;
  const entry = { kind, text: clip(t, LOG_LIMITS[kind] ?? LOG_EVENT_CHARS), t: Date.now() };
  if (DRY) console.log(`[log ${kind}]`, entry.text.slice(0, 300));
  else buffer.push(entry);
}

let flushing = Promise.resolve();
export function flushLogs() {
  flushing = flushing.then(async () => {
    while (buffer.length) {
      const now = Date.now();
      const events = buffer
        .splice(0, LOG_BATCH_EVENTS)
        .map(({ t, ...e }) => ({ ...e, ago: now - t }));
      await runnerMutation("runner:log", { events });
    }
  });
  return flushing;
}
setInterval(() => void flushLogs(), 3000).unref();

export function describeInput(name: string, input: unknown) {
  const o = (input ?? {}) as Record<string, unknown>;
  if (typeof o.command === "string") return `${name}: $ ${o.command}`;
  if (typeof o.file_path === "string" && !("content" in o) && !("old_string" in o))
    return `${name}: ${o.file_path}`;
  return `${name}: ${JSON.stringify(o)}`;
}

export function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c: { type?: string; text?: string }) =>
      c.type === "text" ? (c.text ?? "") : `[${c.type ?? "content"}]`,
    )
    .join("\n");
}

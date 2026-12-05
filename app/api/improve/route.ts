// Starts and finishes the Vercel Sandbox for a @bot code run. Convex calls this when a request
// turns out to be a change (convex/improvements.ts#kick), guarded by CONVEX_SERVER_SECRET. The
// runner inside the sandbox calls it again with `finish` when it's done, guarded by the run's
// own key.
//
// The agent and the checks run in scripts/improve-runner.ts, detached inside the sandbox, so
// they can take longer than this function may. The sandbox gets no site secrets (no GitHub
// credentials, no CONVEX_SERVER_SECRET): people steer the agent in it, so anything in there
// could be read out. It gets the OpenRouter key and a random key that only works for its own
// run while it's going (convex/runner.ts). Pushing, the PR, and the merge decision happen here,
// in lib/improve-finish.ts.
//
// Runs start from a saved snapshot with the repo cloned and its dependencies installed
// (lib/improve-snapshot.ts), and fetch the branch they need on top. Without one (the first
// run, or after it expired) they clone from git, and the snapshot gets rebuilt afterwards.
import { randomBytes } from "node:crypto";
import { Sandbox } from "@vercel/sandbox";
import { ConvexHttpClient } from "convex/browser";
import { after } from "next/server";
import type { FunctionArgs } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { REPO, RUN_TIMEOUT_MS, SANDBOX_ROOT, hashRunToken } from "@/convex/lib/improve";
import { finishRun, parseResult } from "@/lib/improve-finish";
import {
  INSTALL_BUN,
  baseSnapshot,
  checkoutRef,
  dropSnapshot,
  refreshSnapshot,
  type BaseSnapshot,
} from "@/lib/improve-snapshot";
import { serverSecret } from "@/lib/server-secret";
import { TimedOut, deadline, fitsAnotherTry, withTimeLimit, type Deadline } from "@/lib/time-limit";

export const maxDuration = 300; // ROUTE_MAX_MS in convex/lib/improve.ts

// Each request gives up at REQUEST_DEADLINE_MS, leaving time to report the failure and stop
// the sandbox before the platform kills the function.
const REQUEST_DEADLINE_MS = 250_000;
const CLEANUP_MS = 15_000;
const CALL_MS = 30_000;
const CREATE_MS = 120_000;
const COMMAND_MS = 90_000;
const START_ATTEMPTS = 2;
const RETRY_DELAY_MS = 10_000;
const MIN_ATTEMPT_MS = 90_000;

// The runner always comes from the commit this site was deployed from, not from the sandbox's
// clone (a PR's branch can have an older or edited copy). RUNNER_FILES is everything it
// imports at runtime.
const RUNNER_DIR = "/tmp/improve-runner";
const RUNNER_FILES = "scripts/improve-runner.ts scripts/improve-runner convex/lib/improve.ts";
const RUNNER_REF = /^[0-9a-f]{40}$/.test(process.env.VERCEL_GIT_COMMIT_SHA ?? "")
  ? process.env.VERCEL_GIT_COMMIT_SHA!
  : "main";

type Body = { secret?: string; id?: string; runToken?: string; finish?: unknown };

async function stopByName(name: string) {
  const sandbox = await withTimeLimit("get", CLEANUP_MS, (signal) =>
    Sandbox.get({ name, signal }),
  ).catch(() => null);
  if (sandbox)
    await withTimeLimit("stop", CLEANUP_MS, (signal) => sandbox.stop({ signal })).catch(() => {});
}

function reporter(convex: ConvexHttpClient, id: Id<"improvements">) {
  return (args: Omit<FunctionArgs<typeof api.server.reportImprovement>, "secret" | "id">) =>
    convex.mutation(api.server.reportImprovement, { secret: serverSecret(), id, ...args });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: Request) {
  const by = deadline(REQUEST_DEADLINE_MS);
  const raw: unknown = await req.json().catch(() => null);
  const body = raw && typeof raw === "object" ? (raw as Body) : null;
  if (body && "finish" in body) return await finish(body, by);
  if (!body || !process.env.CONVEX_SERVER_SECRET || body.secret !== serverSecret())
    return new Response("Forbidden", { status: 403 });

  const id = body.id as Id<"improvements">;
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const runToken = randomBytes(32).toString("base64url");
  const brief = await convex.mutation(api.server.claimImprovement, {
    secret: serverSecret(),
    id,
    runTokenHash: await hashRunToken(runToken),
  });
  if (!brief) return Response.json({ ok: true, skipped: true });
  const report = reporter(convex, id);
  // Rebuild the snapshot if it's missing or old, once this run is on its way. It gets what's
  // left of this request's time; a rebuild that won't fit waits for the next run.
  after(() => refreshSnapshot(convex, by));
  let snapshot = await baseSnapshot(convex);

  let lastError: unknown;
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      if (!fitsAnotherTry(by, RETRY_DELAY_MS, MIN_ATTEMPT_MS)) break;
      await report({ step: "Couldn’t start the sandbox, trying again" }).catch(() => {});
      await sleep(RETRY_DELAY_MS);
    }
    try {
      const sandbox = await start();
      return Response.json({ ok: true, sandbox: sandbox.name });
    } catch (err) {
      lastError = err;
      console.error(`improve: couldn't start (attempt ${attempt + 1})`, id, err);
    }
  }
  await report({
    fail: true,
    patch: {
      status: "failed",
      error:
        lastError instanceof TimedOut
          ? "The sandbox stopped responding."
          : "Couldn’t start a sandbox.",
    },
  });
  return new Response("Couldn't start", { status: 500 });

  async function start() {
    const sb = <T>(what: string, ms: number, call: (signal: AbortSignal) => Promise<T>) =>
      withTimeLimit(what, ms, call, by);
    let sandbox: Sandbox | null = null;
    // A follow-up on an open PR starts from that PR's branch.
    const ref = brief!.prNumber ? brief!.branch : "main";
    // Throwaway: stopping it shouldn't save another snapshot.
    const opts = { resources: { vcpus: 4 }, timeout: RUN_TIMEOUT_MS, persistent: false };
    const create = (source: BaseSnapshot | null) =>
      sb("create", CREATE_MS, (signal) =>
        source
          ? Sandbox.create({
              source: { type: "snapshot", snapshotId: source.snapshotId },
              ...opts,
              signal,
            })
          : Sandbox.create({
              source: {
                type: "git",
                url: `https://github.com/${REPO}.git`,
                depth: 50,
                ...(brief!.prNumber ? { revision: brief!.branch } : {}),
              },
              ...opts,
              signal,
            }),
      );
    let from = snapshot;
    try {
      if (from) {
        sandbox = await create(from).catch((err) => {
          if (err instanceof TimedOut) throw err;
          // Gone or broken: forget it and clone instead (and a rebuild follows this run).
          console.error("improve: couldn't start from the snapshot", from!.snapshotId, err);
          void dropSnapshot(convex, from!.snapshotId);
          snapshot = from = null;
          return null;
        });
      }
      if (!sandbox) sandbox = await create(null);
      const box = sandbox;
      await report({ patch: { sandboxId: box.name } });
      await sb("writeFiles", CALL_MS, (signal) =>
        box.writeFiles([{ path: "/tmp/brief.json", content: Buffer.from(JSON.stringify(brief)) }], {
          signal,
        }),
      );
      const setup = await sb("setup", COMMAND_MS, (signal) =>
        box.runCommand({
          cmd: "bash",
          args: [
            "-c",
            `set -e; ${from ? `${checkoutRef(ref)}; ` : ""}${INSTALL_BUN}; rm -rf ${RUNNER_DIR}; mkdir -p ${RUNNER_DIR}; git fetch -q --depth=1 origin ${RUNNER_REF}; git archive FETCH_HEAD ${RUNNER_FILES} | tar -x -C ${RUNNER_DIR}`,
          ],
          cwd: SANDBOX_ROOT,
          signal,
        }),
      );
      if (setup.exitCode !== 0)
        throw new Error(`setup failed: ${(await setup.stderr()).slice(-500)}`);
      await report({
        step: from ? "Starting from the saved copy of the site" : "Installing the site’s code",
      }).catch(() => {});
      await sb("starting the runner", CALL_MS, (signal) =>
        box.runCommand({
          cmd: "bash",
          args: [
            "-c",
            `export PATH="$HOME/.bun/bin:$PATH"; bun ${RUNNER_DIR}/scripts/improve-runner.ts > /tmp/runner.log 2>&1`,
          ],
          cwd: SANDBOX_ROOT,
          detached: true,
          env: {
            IMPROVEMENT_ID: id,
            RUN_TOKEN: runToken,
            CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL!,
            OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "",
            IMPROVE_URL: new URL("/api/improve", req.url).toString(),
          },
          // Only aborted if starting it times out, so the runner keeps going.
          signal,
        }),
      );
      return sandbox;
    } catch (err) {
      if (sandbox) await stopByName(sandbox.name);
      // If the snapshot might be the problem, the next try clones instead.
      if (from && !(err instanceof TimedOut)) {
        void dropSnapshot(convex, from.snapshotId);
        snapshot = null;
      }
      throw err;
    }
  }
}

// The runner is done: push its changes and open the PR (or record its answer or failure),
// then stop the sandbox. The run's key works once (server.startFinish retires it).
async function finish(body: Body, by: Deadline) {
  if (typeof body.id !== "string" || typeof body.runToken !== "string")
    return new Response("Forbidden", { status: 403 });
  const id = body.id as Id<"improvements">;
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const run = await convex
    .mutation(api.server.startFinish, { secret: serverSecret(), id, runToken: body.runToken })
    .catch(() => null);
  if (!run) return new Response("Forbidden", { status: 403 });
  const report = reporter(convex, id);
  try {
    const result = parseResult(body.finish) ?? {
      outcome: "failed" as const,
      error: "The sandbox sent back something I couldn’t read.",
    };
    await withTimeLimit("pushing", REQUEST_DEADLINE_MS, () => finishRun(run, result, report), by);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("improve: finishing failed", id, err);
    const message =
      err instanceof TimedOut
        ? "Ran out of time while pushing."
        : `Failed while pushing: ${(err instanceof Error ? err.message : String(err)).slice(0, 300)}`;
    await report({ fail: true, patch: { status: "failed", error: message } }).catch(() => {});
    return new Response("Couldn't finish", { status: 500 });
  } finally {
    if (run.sandboxId) await stopByName(run.sandboxId);
  }
}

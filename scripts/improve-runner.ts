// Runs one @bot code change inside a Vercel Sandbox (started by app/api/improve/route.ts).
// Installs deps, runs the Claude Agent SDK on the request, and checks the result. Steps go to
// Convex (convex/runner.ts), where the bot's card in the chat thread updates live. When it's
// done it sends the list of changed files to /api/improve, which reads them out of the sandbox,
// pushes them, opens the PR, and decides whether it merges.
//
// The sandbox has no GitHub credentials or server secret, only RUN_TOKEN: a key for this run
// that stops working once it finishes. The agent can read anything this process can, so keep
// it that way.
//
// The route copies this file, scripts/improve-runner/, and convex/lib/improve.ts out of the
// deployed commit into /tmp/improve-runner and runs it with the clone as the working
// directory. So import only node built-ins and those files, with relative paths; the Agent SDK
// is loaded from the clone's node_modules after `bun install`.
//
// Local dry run (no Convex reports, no push):
//   IMPROVE_DRY_RUN=1 IMPROVE_BRIEF=brief.json bun scripts/improve-runner.ts
import { runAgent } from "./improve-runner/agent";
import { installBrowser, startDevServer } from "./improve-runner/browser";
import { checks } from "./improve-runner/checks";
import { DRY, RUN_TOKEN, brief, env } from "./improve-runner/context";
import {
  changedFiles,
  mergeMain,
  mergeNote,
  type ChangedFile,
  type Merge,
} from "./improve-runner/git";
import { prompt } from "./improve-runner/prompt";
import { currentStep, flushLogs, log, step } from "./improve-runner/report";
import { must, sh } from "./improve-runner/shell";

type RunnerResult =
  | { outcome: "answered"; summary: string }
  | { outcome: "failed"; error: string }
  | {
      outcome: "changes";
      base: string;
      files: ChangedFile[];
      title: string | null;
      summary: string;
      details: string;
      checksPassed: boolean;
      unfinished?: boolean;
      merged?: string;
    };

const OUT_OF_TURNS = "I ran out of steps before finishing.";

async function main(): Promise<RunnerResult> {
  await step("Installing dependencies");
  if (!sh("bun install --frozen-lockfile").ok) must("bun install");
  sh("bunx next typegen"); // the typecheck needs Next's generated route types
  // In the background, for scripts/screenshot.ts: nothing waits on them unless the agent
  // takes a screenshot.
  installBrowser();
  startDevServer();

  must(`git checkout -B ${brief.branch}`);
  const base = must("git rev-parse HEAD");
  // Keep an open PR mergeable: bring main into its branch first.
  let merge: Merge | null = null;
  if (brief.prNumber) {
    await step("Merging the latest site into the branch");
    merge = mergeMain();
    if (merge?.conflicts.length)
      await step(`Resolving conflicts in ${merge.conflicts.length} file(s)`);
  }

  await step("Reading the code");
  let { final, sessionId, outOfTurns } = await runAgent(prompt(mergeNote(merge)));

  if (changedFiles(base).length === 0) {
    if (outOfTurns) throw new Error(OUT_OF_TURNS);
    return { outcome: "answered", summary: final.summary };
  }

  await step("Running the typecheck and linter");
  let check = checks(merge);
  for (let attempt = 0; !outOfTurns && !check.ok && attempt < 2; attempt++) {
    await step("Fixing typecheck and lint errors");
    ({ final, sessionId, outOfTurns } = await runAgent(
      `The harness's checks failed:\n\n${check.output}\n\nFix these, run the checks again, and return the structured result again, covering the whole change.`,
      sessionId,
    ));
    await step("Running the typecheck and linter again");
    check = checks(merge);
  }
  const files = changedFiles(base);
  if (files.length === 0) {
    if (outOfTurns) throw new Error(OUT_OF_TURNS);
    return { outcome: "answered", summary: final.summary };
  }
  return {
    outcome: "changes",
    base,
    files,
    title: final.title,
    summary: outOfTurns ? `${OUT_OF_TURNS} Reply with @bot continue to keep going.` : final.summary,
    details: final.details,
    checksPassed: check.ok,
    unfinished: outOfTurns || undefined,
    merged: merge?.main,
  };
}

// Hands the result to /api/improve, which pushes it, updates the card, and stops this sandbox.
async function finish(result: RunnerResult) {
  log("info", `Sending the result: ${result.outcome}`);
  await flushLogs(); // finishing retires this run's key
  if (DRY) return console.log("[dry run] would finish with", JSON.stringify(result, null, 2));
  try {
    const res = await fetch(env.IMPROVE_URL!, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: env.IMPROVEMENT_ID, runToken: RUN_TOKEN, finish: result }),
    });
    if (!res.ok) console.error("finish failed", res.status, await res.text());
  } catch (err) {
    console.error("finish failed", err); // the run is marked failed when it goes stale
  }
}

main()
  .catch((err): RunnerResult => {
    console.error(err);
    log("error", err instanceof Error ? (err.stack ?? err.message) : String(err));
    const lastStep = currentStep() || "starting";
    const message = err instanceof Error ? err.message : String(err);
    return {
      outcome: "failed",
      error: `Failed while ${lastStep.charAt(0).toLowerCase()}${lastStep.slice(1)}: ${message.slice(0, 300)}`,
    };
  })
  .then(finish);

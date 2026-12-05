// The saved sandbox @bot code runs start from: main cloned, bun installed, and its dependencies
// installed, so a run skips the clone and most of `bun install` (app/api/improve/route.ts).
// Convex keeps which snapshot is current (convex/server.ts#baseSnapshot).
//
// It's rebuilt in the background, after a run has started, once it's older than
// SNAPSHOT_MAX_AGE_MS. The sandbox that builds it gets nothing but the public repo: no keys of
// any kind, since every run starts from what's in it.
import { Sandbox } from "@vercel/sandbox";
import type { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import { INSTALL_BROWSER, REPO, SANDBOX_ROOT, SNAPSHOT_KEEP_MS } from "@/convex/lib/improve";
import { serverSecret } from "@/lib/server-secret";
import { timeLeft, withTimeLimit, type Deadline } from "@/lib/time-limit";

export type BaseSnapshot = { snapshotId: string; commit: string | null; builtAt: number };

// Installs bun if the image lacks it, so runs from the snapshot find it already there.
export const INSTALL_BUN =
  "command -v bun >/dev/null || [ -x ~/.bun/bin/bun ] || curl -fsSL https://bun.sh/install | bash";

const CREATE_MS = 120_000;
const INSTALL_MS = 150_000;
const BROWSER_MS = 120_000;
const SNAPSHOT_MS = 90_000;
const CLEANUP_MS = 15_000;
// Don't start a rebuild that can't finish before the function is killed.
const MIN_REBUILD_MS = 180_000;

export async function baseSnapshot(convex: ConvexHttpClient): Promise<BaseSnapshot | null> {
  return await convex.query(api.server.baseSnapshot, { secret: serverSecret() }).catch((err) => {
    console.error("improve: couldn't read the base snapshot", err);
    return null;
  });
}

export async function dropSnapshot(convex: ConvexHttpClient, snapshotId: string) {
  await convex
    .mutation(api.server.dropSnapshot, { secret: serverSecret(), snapshotId })
    .catch(() => {});
}

// Git commands that move a clone restored from the snapshot onto `ref` (main, or a PR's
// branch) as it is now. Leaves HEAD detached there; the runner makes its own branch.
export function checkoutRef(ref: string) {
  if (!/^[\w./-]+$/.test(ref)) throw new Error(`Bad ref: ${ref}`);
  return `git fetch -q --depth=50 origin '${ref}' && git checkout -q -f --detach FETCH_HEAD && git clean -fdq`;
}

// Builds a fresh snapshot if the current one is missing or old and nobody else is building one.
// Best effort: on any failure the old snapshot (if any) stays, and the next run tries again.
export async function refreshSnapshot(convex: ConvexHttpClient, by: Deadline) {
  if (timeLeft(by) < MIN_REBUILD_MS) return;
  const secret = serverSecret();
  const claimed = await convex
    .mutation(api.server.claimSnapshotRefresh, { secret })
    .catch(() => false);
  if (!claimed) return;
  let sandbox: Sandbox | null = null;
  let saved = false;
  try {
    sandbox = await withTimeLimit(
      "create",
      CREATE_MS,
      (signal) =>
        Sandbox.create({
          source: { type: "git", url: `https://github.com/${REPO}.git`, depth: 50 },
          resources: { vcpus: 4 },
          timeout: 10 * 60 * 1000,
          persistent: false,
          signal,
        }),
      by,
    );
    const box = sandbox;
    const setup = await withTimeLimit(
      "installing",
      INSTALL_MS,
      (signal) =>
        box.runCommand({
          cmd: "bash",
          args: [
            "-c",
            `set -e; ${INSTALL_BUN}; export PATH="$HOME/.bun/bin:$PATH"; bun install --frozen-lockfile >&2; bunx next typegen >&2 || true; git rev-parse HEAD`,
          ],
          cwd: SANDBOX_ROOT,
          signal,
        }),
      by,
    );
    if (setup.exitCode !== 0)
      throw new Error(`setup failed: ${(await setup.stderr()).slice(-500)}`);
    const commit = (await setup.stdout()).trim().split("\n").pop() ?? "";
    // Headless Chromium for screenshots. Optional: if it fails or times out, the snapshot is
    // saved anyway and runs install it in the background themselves.
    await withTimeLimit(
      "installing Chromium",
      BROWSER_MS,
      (signal) =>
        box.runCommand({
          cmd: "bash",
          args: ["-c", `export PATH="$HOME/.bun/bin:$PATH"; { ${INSTALL_BROWSER}; } >&2`],
          cwd: SANDBOX_ROOT,
          signal,
        }),
      by,
    ).catch((err) => console.error("improve: couldn't install Chromium in the snapshot", err));
    // Taking the snapshot stops the sandbox.
    const snapshot = await withTimeLimit(
      "snapshot",
      SNAPSHOT_MS,
      (signal) => box.snapshot({ expiration: SNAPSHOT_KEEP_MS, signal }),
      by,
    );
    sandbox = null;
    await convex.mutation(api.server.saveSnapshot, {
      secret,
      snapshot: {
        snapshotId: snapshot.snapshotId,
        commit,
        expiresAt: snapshot.expiresAt?.getTime(),
      },
    });
    saved = true;
    console.log("improve: new base snapshot", snapshot.snapshotId, commit);
  } catch (err) {
    console.error("improve: couldn't rebuild the base snapshot", err);
  } finally {
    const box = sandbox;
    if (box)
      await withTimeLimit("stop", CLEANUP_MS, (signal) => box.stop({ signal })).catch(() => {});
    if (!saved) await convex.mutation(api.server.saveSnapshot, { secret }).catch(() => {});
  }
}

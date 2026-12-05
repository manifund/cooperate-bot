"use server";

import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { fetchAuthQuery } from "@/lib/auth-server";
import { closePr, githubToken, mergePr } from "@/lib/github";
import { serverSecret } from "@/lib/server-secret";

type Result = { ok: true } | { ok: false; error: string };
type Patch = NonNullable<FunctionArgs<typeof api.server.reportImprovement>["patch"]>;

// Organizer buttons on the bot's PR cards. Each checks the viewer is an organizer (forAdmin),
// calls GitHub, then records the outcome on the run so every card updates live.
async function act(
  id: string,
  run: (r: { prNumber: number; branch: string; busy: boolean; token: string }) => Promise<Patch>,
): Promise<Result> {
  try {
    const r = await fetchAuthQuery(api.improvements.forAdmin, { id: id as Id<"improvements"> });
    if (!r?.prNumber || r.status !== "pr")
      return { ok: false, error: "That change can’t do this right now." };
    const patch = await run({
      prNumber: r.prNumber,
      branch: r.branch,
      busy: r.busy,
      token: await githubToken(),
    });
    const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
    await convex.mutation(api.server.reportImprovement, {
      secret: serverSecret(),
      id: id as Id<"improvements">,
      patch: { ...patch, decidedBy: r.adminId ?? undefined },
    });
    return { ok: true };
  } catch (err) {
    console.error("bot action failed", err);
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 200) : "Failed." };
  }
}

export async function mergeImprovement(id: string) {
  return act(id, async ({ prNumber, branch, busy, token }) => {
    if (busy) throw new Error("Another request is still working on this PR. Merge once it’s done.");
    await mergePr(token, prNumber, branch);
    return { status: "merged" };
  });
}

export async function closeImprovement(id: string) {
  return act(id, async ({ prNumber, branch, token }) => {
    await closePr(token, prNumber, branch);
    return { status: "closed" };
  });
}

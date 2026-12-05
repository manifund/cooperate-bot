// The run's brief and settings, read when the runner starts (scripts/improve-runner.ts).
import { readFileSync } from "node:fs";

// From convex/server.ts#claimImprovement.
export type OtherPr = { prNumber: number; title: string; branch: string; files: string[] };
export type Brief = {
  number: number;
  branch: string;
  prNumber: number | null; // set when this continues the thread's open PR
  request: string;
  requester: string;
  channel: string;
  threadUrl: string;
  thread: { author: string; text: string; images?: string[] }[];
  otherWork: { open: OtherPr[]; merged: OtherPr[] };
};

export const env = process.env;
export const DRY = env.IMPROVE_DRY_RUN === "1";
export const ROOT = env.IMPROVE_ROOT ?? process.cwd();
export const brief: Brief = JSON.parse(
  readFileSync(env.IMPROVE_BRIEF ?? "/tmp/brief.json", "utf8"),
);
export const RUN_TOKEN = env.RUN_TOKEN ?? "";
export const OPENROUTER_API_KEY = env.OPENROUTER_API_KEY ?? "";

// Background setup the agent can use without waiting for it: headless Chromium (when the base
// snapshot doesn't already have it) and a warm `next dev` on localhost:3000, so screenshots of
// site pages are quick (scripts/screenshot.ts).
import { spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { BROWSER_DONE, INSTALL_BROWSER } from "../../convex/lib/improve";
import { ROOT, env } from "./context";
import { log } from "./report";

export const DEV_LOG = "/tmp/next-dev.log";
const doneFile = BROWSER_DONE.replace("$HOME", homedir());

function background(script: string, logFile: string, label: string, extraEnv = {}) {
  const out = openSync(logFile, "w");
  try {
    const child = spawn("bash", ["-c", script], {
      cwd: ROOT,
      env: { ...env, ...extraEnv, RUN_TOKEN: "", OPENROUTER_API_KEY: "" },
      stdio: ["ignore", out, out],
      detached: true,
    });
    child.on("exit", (code) => log("shell", `${label} exited (${code}); see ${logFile}`));
    child.unref();
  } finally {
    closeSync(out);
  }
}

export function installBrowser() {
  if (existsSync(doneFile) && readFileSync(doneFile, "utf8").trim() === "ok") return;
  background(INSTALL_BROWSER, "/tmp/chromium-install.log", "Chromium install");
}

// Signed out against the live backend, which is read-only here: public pages show real data.
// The first request compiles the home page, so the agent's first screenshot doesn't wait.
export function startDevServer() {
  if (!env.CONVEX_URL) return;
  background(
    "bun dev --port 3000 & for i in $(seq 120); do curl -fs -o /dev/null http://localhost:3000/ && break; sleep 1; done; wait",
    DEV_LOG,
    "next dev",
    {
      NEXT_PUBLIC_CONVEX_URL: env.CONVEX_URL,
      NEXT_PUBLIC_CONVEX_SITE_URL: env.CONVEX_URL.replace(/\.cloud$/, ".site"),
      NEXT_TELEMETRY_DISABLED: "1",
    },
  );
}

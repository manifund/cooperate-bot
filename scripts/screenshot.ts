// Screenshots a page in headless Chromium, so @bot can look at what it builds.
//   bun scripts/screenshot.ts </path, url, or .html file> [out.png] [--mobile] [--width 1280]
//     [--height 800] [--full] [--dark] [--wait 500]
// A path like /memos (anything starting with / but .html files) means the dev server at http://localhost:3000, which the @bot
// runner starts in the background (scripts/improve-runner/browser.ts); this waits for it, and
// for the runner's Chromium install if one is going. Elsewhere it uses Playwright's own
// download (`bunx playwright-core install chromium-headless-shell`), or CHROME_PATH.
import { chromium } from "playwright-core";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Matches BROWSER_DONE in convex/lib/improve.ts and the runner's install log.
const BROWSER_DONE = `${homedir()}/.chromium.done`;
const BROWSER_LOG = "/tmp/chromium-install.log";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const value = args[i + 1];
  args.splice(i, 2);
  return value;
};
const has = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const mobile = has("mobile");
const width = Number(flag("width") ?? (mobile ? 390 : 1280));
const height = Number(flag("height") ?? (mobile ? 844 : 800));
const wait = Number(flag("wait") ?? 500);
const full = has("full");
const dark = has("dark");
const [target, out = "/tmp/screenshot.png"] = args;
if (!target) {
  console.error(
    "usage: bun scripts/screenshot.ts </path, url, or .html file> [out.png] [--mobile] [--width 1280] [--height 800] [--full] [--dark] [--wait 500]",
  );
  process.exit(1);
}
const local = target.startsWith("/") && !/\.html?$/.test(target);
const url = /^https?:\/\//.test(target)
  ? target
  : local
    ? `http://localhost:3000${target}`
    : pathToFileURL(resolve(target)).toString();

// The runner's dev server may still be starting.
if (local) {
  const until = Date.now() + 2 * 60_000;
  while (
    !(await fetch("http://localhost:3000/").then(
      (r) => r.ok,
      () => false,
    ))
  ) {
    if (Date.now() > until) {
      console.error("Nothing is serving localhost:3000. Start `bun dev` and try again.");
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

// The sandbox's install runs alongside the agent; give it a few minutes.
if (existsSync(BROWSER_LOG)) {
  const until = Date.now() + 5 * 60_000;
  while (!existsSync(BROWSER_DONE) && Date.now() < until) {
    console.log("waiting for Chromium to finish installing…");
    await new Promise((r) => setTimeout(r, 5000));
  }
  if (!existsSync(BROWSER_DONE) || readFileSync(BROWSER_DONE, "utf8").trim() !== "ok") {
    console.error(`Chromium didn't install; see ${BROWSER_LOG}`);
    process.exit(1);
  }
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
try {
  const page = await browser.newPage({
    viewport: { width, height },
    colorScheme: dark ? "dark" : "light",
  });
  page.on("pageerror", (e) => console.error("page error:", e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error("console error:", m.text());
  });
  // Convex keeps a websocket open, so "networkidle" can still settle; give up waiting at 20s.
  await page
    .goto(url, { waitUntil: "networkidle", timeout: 20_000 })
    .catch(() => page.waitForLoadState("load"));
  // Hide Next's dev-mode badge.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: out, fullPage: full });
  console.log(`saved ${out} (${width}×${height}${full ? ", full page" : ""})`);
} finally {
  await browser.close();
}

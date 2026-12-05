// Minimal GitHub REST calls for @bot runs and the organizer actions. Plain fetch, no
// dependencies. Only server code calls these: the sandbox never gets a GitHub token.
//
// Auth is the cooperate-bot GitHub App (GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY, installed on
// this repo only), so commits and PRs show up as cooperate-bot[bot]. Its installation tokens last
// an hour and are cached here. GITHUB_TOKEN (a personal token) works instead, for testing.
import { createSign } from "node:crypto";
import { REPO } from "../convex/lib/improve";

let cached: { token: string; expires: number } | null = null;

export async function githubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (cached && cached.expires > Date.now() + 5 * 60_000) return cached.token;
  const appId = process.env.GITHUB_APP_ID;
  const key = process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!appId || !key)
    throw new Error("GITHUB_APP_ID and GITHUB_APP_PRIVATE_KEY aren’t set.");
  const jwt = appJwt(appId, key);
  const installation = await gh<{ id: number }>(jwt, `/repos/${REPO}/installation`);
  const res = await gh<{ token: string; expires_at: string }>(
    jwt,
    `/app/installations/${installation.id}/access_tokens`,
    { method: "POST", body: { repositories: [REPO.split("/")[1]] } },
  );
  cached = { token: res.token, expires: Date.parse(res.expires_at) };
  return res.token;
}

// A short-lived JWT that signs in as the App itself (RS256, as GitHub asks).
function appJwt(appId: string, privateKey: string) {
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iat: now - 60, exp: now + 540, iss: appId })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(privateKey, "base64url");
  return `${unsigned}.${signature}`;
}

async function gh<T>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown; accept?: string } = {},
): Promise<T> {
  const text = await ghText(token, path, init);
  return (text ? JSON.parse(text) : null) as T;
}

async function ghText(
  token: string,
  path: string,
  init: { method?: string; body?: unknown; accept?: string } = {},
): Promise<string> {
  const res = await fetch(`https://api.github.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      accept: init.accept ?? "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(
      `GitHub ${init.method ?? "GET"} ${path}: ${res.status} ${text.slice(0, 400)}`,
    );
  return text;
}

type PR = {
  number: number;
  title: string;
  html_url: string;
  state: string;
  merged: boolean;
  mergeable: boolean | null; // null while GitHub is still working it out
  node_id: string;
};

export async function createPr(
  token: string,
  args: { branch: string; title: string; body: string },
) {
  return await gh<PR>(token, `/repos/${REPO}/pulls`, {
    method: "POST",
    body: {
      head: args.branch,
      base: "main",
      title: args.title,
      body: args.body,
    },
  });
}

export async function updatePr(
  token: string,
  number: number,
  args: { title?: string; body?: string },
) {
  return await gh<PR>(token, `/repos/${REPO}/pulls/${number}`, {
    method: "PATCH",
    body: args,
  });
}

export async function getPr(token: string, number: number) {
  return await gh<PR>(token, `/repos/${REPO}/pulls/${number}`);
}

export async function comment(token: string, number: number, body: string) {
  await gh(token, `/repos/${REPO}/issues/${number}/comments`, {
    method: "POST",
    body: { body },
  });
}

// Squash-merges and deletes the branch. With `sha`, GitHub refuses if the PR's head has
// moved since then, so what merges is exactly what was checked.
export async function mergePr(token: string, number: number, branch: string, sha?: string) {
  await gh(token, `/repos/${REPO}/pulls/${number}/merge`, {
    method: "PUT",
    body: { merge_method: "squash", ...(sha ? { sha } : {}) },
  });
  await gh(token, `/repos/${REPO}/git/refs/heads/${branch}`, {
    method: "DELETE",
  }).catch(() => {}); // already gone is fine
}

export async function closePr(token: string, number: number, branch: string) {
  await gh(token, `/repos/${REPO}/pulls/${number}`, {
    method: "PATCH",
    body: { state: "closed" },
  });
  await gh(token, `/repos/${REPO}/git/refs/heads/${branch}`, {
    method: "DELETE",
  }).catch(() => {});
}

// --- Commits without git (lib/improve-finish.ts pushes the sandbox's changes this way) ---

export type FileChange =
  | { path: string; mode: "100644" | "100755"; content: Buffer }
  | { path: string; deleted: true };

// The commit a branch points at, or null if there's no such branch.
export async function branchHead(token: string, branch: string) {
  try {
    const ref = await gh<{ object: { sha: string } }>(
      token,
      `/repos/${REPO}/git/ref/heads/${branch}`,
    );
    return ref.object.sha;
  } catch (err) {
    if (String(err).includes(": 404 ")) return null;
    throw err;
  }
}

// Whether `sha` is main's head or one of its ancestors.
export async function isOnMain(token: string, sha: string) {
  try {
    const res = await gh<{ status: string }>(
      token,
      `/repos/${REPO}/compare/${sha}...main`,
    );
    return res.status === "ahead" || res.status === "identical";
  } catch (err) {
    if (String(err).includes(": 404 ")) return false; // GitHub doesn’t know the commit
    throw err;
  }
}

// Makes one commit with `files` changed from the first parent's tree, and points `branch`
// at it (creating the branch if needed; never a force push). A second parent makes it a
// merge commit (main merged into the branch). Returns the new commit's sha.
export async function commitFiles(
  token: string,
  args: {
    branch: string;
    parents: [string] | [string, string];
    message: string;
    files: FileChange[];
  },
) {
  const parent = await gh<{ tree: { sha: string } }>(
    token,
    `/repos/${REPO}/git/commits/${args.parents[0]}`,
  );
  const tree: {
    path: string;
    mode: string;
    type: "blob";
    sha: string | null;
  }[] = [];
  // A few blobs at a time, so a big change doesn't trip GitHub's rate limits.
  for (let i = 0; i < args.files.length; i += 8) {
    const batch = await Promise.all(
      args.files.slice(i, i + 8).map(async (f) => {
        if ("deleted" in f)
          return {
            path: f.path,
            mode: "100644",
            type: "blob" as const,
            sha: null,
          };
        const blob = await gh<{ sha: string }>(
          token,
          `/repos/${REPO}/git/blobs`,
          {
            method: "POST",
            body: { content: f.content.toString("base64"), encoding: "base64" },
          },
        );
        return {
          path: f.path,
          mode: f.mode,
          type: "blob" as const,
          sha: blob.sha,
        };
      }),
    );
    tree.push(...batch);
  }
  const newTree = await gh<{ sha: string }>(token, `/repos/${REPO}/git/trees`, {
    method: "POST",
    body: { base_tree: parent.tree.sha, tree },
  });
  const commit = await gh<{ sha: string }>(
    token,
    `/repos/${REPO}/git/commits`,
    {
      method: "POST",
      body: {
        message: args.message,
        tree: newTree.sha,
        parents: args.parents,
      },
    },
  );
  if (await branchHead(token, args.branch))
    await gh(token, `/repos/${REPO}/git/refs/heads/${args.branch}`, {
      method: "PATCH",
      body: { sha: commit.sha, force: false },
    });
  else
    await gh(token, `/repos/${REPO}/git/refs`, {
      method: "POST",
      body: { ref: `refs/heads/${args.branch}`, sha: commit.sha },
    });
  return commit.sha;
}

// What a branch (or commit) changes compared with main (from where they split, like the PR
// page shows): the changed paths and the diff, both straight from GitHub. `hidden` lists files
// whose changes GitHub leaves out of the diff (binary, or too big to show). `modified` has the
// diff of each file that was changed in place (not added, removed, or renamed).
export async function compareWithMain(token: string, ref: string) {
  const path = `/repos/${REPO}/compare/main...${ref}`;
  const [info, diff] = await Promise.all([
    gh<{
      files?: {
        filename: string;
        previous_filename?: string;
        status?: string;
        patch?: string;
        changes?: number;
      }[];
    }>(token, path),
    ghText(token, path, { accept: "application/vnd.github.diff" }),
  ]);
  const files = new Set<string>();
  const hidden: string[] = [];
  const modified = new Map<string, string>();
  for (const f of info.files ?? []) {
    files.add(f.filename);
    if (f.previous_filename) files.add(f.previous_filename);
    if (f.status === "modified" && f.patch) modified.set(f.filename, f.patch);
    // Git calls any file with a NUL byte binary, so "binary" alone doesn't mean harmless.
    const shown =
      f.patch ||
      f.status === "removed" ||
      (f.changes === 0 && (f.status === "renamed" || f.status === "changed")) ||
      /\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|pdf)$/i.test(f.filename);
    if (!shown) hidden.push(f.filename);
  }
  return { files: [...files], hidden, modified, diff };
}

// A file's text at a commit, or null if it doesn't exist there.
export async function fileAt(token: string, path: string, ref: string) {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  try {
    return await ghText(
      token,
      `/repos/${REPO}/contents/${encoded}?ref=${encodeURIComponent(ref)}`,
      { accept: "application/vnd.github.raw" },
    );
  } catch (err) {
    if (String(err).includes(": 404 ")) return null;
    throw err;
  }
}

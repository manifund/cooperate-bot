// Ranking for the ⌘K palette. Every word you type has to match somewhere: in the title (best at
// the start, then at the start of a word, then anywhere, then as letters in order) or in the
// item's extra keywords. Returns the score and the title's matched ranges for highlighting.

export type Range = [start: number, end: number];
export type Match = { score: number; ranges: Range[] };

const isWordStart = (s: string, i: number) => i === 0 || !/[\p{L}\p{N}]/u.test(s[i - 1]);

// The best place `word` appears in `text`: a word start if there is one.
function find(text: string, word: string): { at: number; wordStart: boolean } | null {
  let first = -1;
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (isWordStart(text, i)) return { at: i, wordStart: true };
    if (first < 0) first = i;
  }
  return first >= 0 ? { at: first, wordStart: false } : null;
}

// Letters in order ("mmr" in "memo review"), kept tight so it doesn't match nonsense.
function subsequence(text: string, word: string): { score: number; ranges: Range[] } | null {
  if (word.length < 2) return null;
  const ranges: Range[] = [];
  let i = 0;
  let score = 0;
  for (const ch of word) {
    const j = text.indexOf(ch, i);
    if (j < 0) return null;
    const last = ranges.at(-1);
    if (last && last[1] === j) {
      last[1] = j + 1;
      score += 2;
    } else {
      ranges.push([j, j + 1]);
      if (isWordStart(text, j)) score += 1.5;
    }
    i = j + 1;
  }
  const span = ranges.at(-1)![1] - ranges[0][0];
  if (span > word.length * 3 + 4 || ranges.length > Math.ceil(word.length / 2) + 1) return null;
  return { score: Math.min(score, 8), ranges };
}

export function match(query: string, title: string, keywords = ""): Match | null {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { score: 0, ranges: [] };
  const t = title.toLowerCase();
  const k = keywords.toLowerCase();
  let score = 0;
  const ranges: Range[] = [];
  for (const w of words) {
    const hit = find(t, w);
    if (hit) {
      score += hit.at === 0 ? 30 : hit.wordStart ? 20 : 10;
      ranges.push([hit.at, hit.at + w.length]);
      continue;
    }
    const kw = find(k, w);
    if (kw) {
      score += kw.wordStart ? 8 : 3;
      continue;
    }
    const fuzzy = words.length === 1 ? subsequence(t, w) : null;
    if (!fuzzy) return null;
    score += fuzzy.score;
    ranges.push(...fuzzy.ranges);
  }
  if (t === query.trim().toLowerCase()) score += 25;
  // Shorter titles win ties: "People" beats "People who came to the last workshop".
  score -= Math.min(t.length, 80) / 40;
  return { score, ranges: merge(ranges) };
}

function merge(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([...r]);
  }
  return out;
}

const STOP = new Set(
  "the and for are but not you all can how what why who when where does did has have was were this that with from into about any its our your their".split(
    " ",
  ),
);

// Ranges of `text` that contain any of the query's words, for highlighting snippets.
export function wordRanges(text: string, query: string): Range[] {
  const t = text.toLowerCase();
  const ranges: Range[] = [];
  for (const w of query
    .toLowerCase()
    .split(/[\s?!.,]+/)
    .filter((w) => w.length > 2 && !STOP.has(w)))
    for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + w.length))
      ranges.push([i, i + w.length]);
  return merge(ranges);
}

"use client";

import { useState } from "react";
import { AgentGlyph } from "@/components/logo";
import { chatgptUrl, claudeUrl, rsvpPrompt, SITE } from "@/lib/rsvp-prompt";

// "Let your AI RSVP": opens Claude (or ChatGPT) with the RSVP prompt. The AI drafts
// answers from what it knows about you and hands back a link that fills in the form.
export function AskAi() {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(rsvpPrompt());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="bg-agent mt-8 rounded-2xl p-6 text-white">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-white p-1">
          <AgentGlyph size={26} />
        </span>
        <h2 className="text-2xl font-black tracking-[-0.02em]">Let your AI RSVP for you</h2>
      </div>
      <p className="mt-3 leading-snug">
        It already knows your work. It drafts the answers, you check them, and one link brings them
        back here, filled in. About a minute.
      </p>

      <div className="mt-5 flex flex-wrap gap-2.5">
        <a
          href={claudeUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink hover:text-agent rounded-lg bg-white px-5 py-2.5 font-bold no-underline"
        >
          RSVP with Claude →
        </a>
        <a
          href={chatgptUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg border-[1.5px] border-white px-4 py-2.5 font-medium text-white no-underline hover:bg-white/10 hover:text-white"
        >
          ChatGPT
        </a>
        <button
          onClick={copy}
          className="rounded-lg border-[1.5px] border-white/60 px-4 py-2.5 font-medium text-white hover:bg-white/10"
        >
          {copied ? "Copied" : "Copy prompt"}
        </button>
      </div>

      <p className="mt-4 text-sm text-white/80">
        In Claude Code, Codex or another agent, say{" "}
        <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-white">
          RSVP for me at {SITE.replace("https://", "")}/rsvp.txt
        </code>
      </p>
    </section>
  );
}

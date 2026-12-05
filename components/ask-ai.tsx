"use client";

import { useState } from "react";
import { AgentGlyph } from "@/components/logo";
import { chatgptUrl, claudeUrl, rsvpPrompt, SITE, type PromptMode } from "@/lib/rsvp-prompt";

// "Let your AI RSVP": opens Claude (or ChatGPT) with the RSVP prompt. The AI drafts
// answers from what it knows about you and hands back a link that fills in the form.
// mode "profile": for invitees who have RSVP'd, to fill in their profile instead.
export function AskAi({ mode = "request" }: { mode?: PromptMode } = {}) {
  const profile = mode === "profile";
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(rsvpPrompt(mode));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="bg-agent mt-8 rounded-2xl p-6 text-white">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-white p-1">
          <AgentGlyph size={26} />
        </span>
        <h2 className="text-2xl font-black tracking-[-0.02em]">
          {profile ? "Let your AI fill in your profile" : "Let your AI RSVP for you"}
        </h2>
      </div>
      <p className="mt-3 leading-snug">
        {profile
          ? "Memo idea, bio, website: it drafts them from what it knows about you, you check, and one link brings them back here. About a minute."
          : "It drafts the answers, you check them, and one link brings them back here, filled in. About a minute."}
      </p>

      <div className="mt-5 flex flex-wrap gap-2.5">
        <a
          href={claudeUrl(mode)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-ink hover:text-agent rounded-lg bg-white px-5 py-2.5 font-bold no-underline"
        >
          {profile ? "Fill in with Claude →" : "RSVP with Claude →"}
        </a>
        <a
          href={chatgptUrl(mode)}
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

      {!profile && (
        <p className="mt-4 text-sm text-white/80">
          In Claude Code, Codex or another agent, say{" "}
          <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-white">
            RSVP for me at {SITE.replace("https://", "")}/rsvp.txt
          </code>
        </p>
      )}
    </section>
  );
}

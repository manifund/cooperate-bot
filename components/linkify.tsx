import { Fragment, type ReactNode } from "react";

// Links to this site open in place; others in a new tab.
export function SiteLink({ href, children }: { href: string; children: ReactNode }) {
  const internal = /^https:\/\/cooperate\.bot(\/|$)/.test(href) || /^\/(?!\/)/.test(href);
  return (
    <a
      href={href.replace(/^https:\/\/cooperate\.bot(?=\/|$)/, "") || "/"}
      className="break-words underline"
      {...(internal ? {} : { target: "_blank", rel: "noreferrer" })}
    >
      {children}
    </a>
  );
}

// Plain text with its https:// links made clickable.
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"’”])/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <SiteLink key={i} href={p}>
            <span className="break-all">{p}</span>
          </SiteLink>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

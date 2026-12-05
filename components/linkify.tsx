import { Fragment } from "react";

// Plain text with its https:// links made clickable. Links to this site open in place.
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"’”])/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={p.replace(/^https:\/\/cooperate\.bot(?=\/|$)/, "") || "/"}
            className="break-all underline"
            {...(/^https:\/\/cooperate\.bot(\/|$)/.test(p)
              ? {}
              : { target: "_blank", rel: "noreferrer" })}
          >
            {p}
          </a>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

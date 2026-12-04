import Link from "next/link";
import { Logo } from "@/components/logo";
import { Attendees } from "@/components/home/attendees";
import { MemoTeaser } from "@/components/home/memo-teaser";
import { Rsvp } from "@/components/home/rsvp";
import { event } from "@/lib/event";

export default function Home() {
  return (
    <main>
      <Hero />

      <section className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-[1fr_1.1fr]">
        <div className="space-y-5 font-serif text-[1.2rem] leading-relaxed">
          {event.about.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            How a session works
          </h2>
          <ol className="mt-6 space-y-6">
            {event.format.map((f, i) => (
              <li key={f.title} className="grid grid-cols-[2.5rem_1fr] gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-canopy text-sm font-semibold text-sun">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{f.title}</h3>
                  <p className="mt-1 text-canopy-soft">{f.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-8 text-canopy-soft">
            Everything is public to read, people and AIs alike. Accepted
            attendees can write memos, comment, and chat.
          </p>
        </div>
      </section>

      <section className="border-y border-mist bg-paper">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Memos</h2>
            <p className="mt-2 text-canopy-soft">
              Sessions are built around these. Read ahead, comment, or{" "}
              <Link href="/memos" className="text-leaf underline">
                propose your own
              </Link>
              .
            </p>
            <MemoTeaser />
          </div>
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Draft schedule
            </h2>
            <p className="mt-2 text-canopy-soft">
              {event.date}, {event.time}. Sessions get assigned to memos as
              they come in.
            </p>
            <ol className="mt-6 border-l-2 border-mist">
              {event.schedule.map((s) => (
                <li key={s.time} className="relative py-2.5 pl-6">
                  <span className="absolute top-[1.05rem] -left-[5px] size-2 rounded-full bg-leaf" />
                  <span className="inline-block w-14 font-semibold tabular-nums">
                    {s.time}
                  </span>
                  {s.title}
                  {"note" in s && (
                    <span className="block pl-14 text-sm text-canopy-soft">
                      {s.note}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="max-w-2xl text-3xl font-semibold tracking-tight">
          Why rights and deals
        </h2>
        <ul className="mt-8 grid gap-x-10 gap-y-6 md:grid-cols-2">
          {event.why.map((w) => (
            <li
              key={w}
              className="border-t-2 border-canopy pt-3 font-serif text-[1.15rem] leading-snug"
            >
              {w}
            </li>
          ))}
        </ul>
      </section>

      <section id="rsvp" className="bg-canopy text-sky scroll-mt-16">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-2">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">RSVP</h2>
            <p className="mt-3 max-w-md text-mist">
              {event.size}. Tell us what you work on and an organizer will
              follow up. Once you&apos;re accepted you can write memos,
              comment, and chat.
            </p>
            <div className="mt-8">
              <Rsvp />
            </div>
          </div>
          <div>
            <h2 className="text-xl font-semibold">Who&apos;s coming</h2>
            <Attendees />
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-10 text-sm text-canopy-soft">
        <Logo size={22} />
        <span>
          Organized by{" "}
          <a href={event.organizer.url} className="underline">
            {event.organizer.name}
          </a>{" "}
          at{" "}
          <a href={event.venueUrl} className="underline">
            {event.venue}
          </a>
          . Readable by LLMs at <a href="/llms.txt" className="underline">/llms.txt</a>.
        </span>
      </footer>
    </main>
  );
}

// The hero is a prisoner's dilemma payoff matrix; the workshop lives in the cell where
// both sides cooperate.
function Hero() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-14 pb-20 lg:grid-cols-[1fr_1.15fr]">
      <div>
        <Logo size={72} animate />
        <h1 className="mt-6 text-[clamp(2.75rem,7vw,5.25rem)] leading-[0.92] font-bold tracking-[-0.035em] [font-stretch:80%]">
          What if we both cooperate?
        </h1>
        <p className="mt-6 max-w-lg font-serif text-[1.3rem] leading-snug text-canopy-soft">
          {event.tagline}
        </p>
      </div>

      <div
        className="grid grid-cols-[auto_1fr_1fr] gap-2 text-[15px]"
        role="table"
        aria-label="Payoff matrix"
      >
        <div role="columnheader" />
        <div role="columnheader" className="px-3 pb-1 text-canopy-soft">
          AI cooperates
        </div>
        <div role="columnheader" className="px-3 pb-1 text-canopy-soft">
          AI defects
        </div>

        <div
          role="rowheader"
          className="flex items-center pr-2 text-canopy-soft [writing-mode:vertical-rl] rotate-180"
        >
          Human cooperates
        </div>
        <div className="cc-cell rounded-2xl border-2 border-sun p-4 sm:p-5">
          <p className="text-sm text-canopy-soft">Both gain</p>
          <p className="mt-3 text-2xl leading-tight font-semibold">
            {event.date}
            <br />
            {event.time}
          </p>
          <p className="mt-2">
            {event.venue}, {event.city}
          </p>
          <a
            href="#rsvp"
            className="mt-5 inline-block rounded-full bg-canopy px-4 py-2 text-sky no-underline hover:bg-leaf"
          >
            RSVP
          </a>
        </div>
        <div className="rounded-2xl border border-mist p-4 sm:p-5 text-canopy-soft">
          <p className="text-sm">Human 0, AI 5</p>
          <p className="mt-3 font-serif text-lg leading-snug">
            We keep our promises; it doesn&apos;t have to keep its.
          </p>
        </div>

        <div
          role="rowheader"
          className="flex items-center pr-2 text-canopy-soft [writing-mode:vertical-rl] rotate-180"
        >
          Human defects
        </div>
        <div className="rounded-2xl border border-mist p-4 sm:p-5 text-canopy-soft">
          <p className="text-sm">Human 5, AI 0</p>
          <p className="mt-3 font-serif text-lg leading-snug">
            We make offers we never mean to pay.
          </p>
        </div>
        <div className="rounded-2xl border border-mist bg-mist/50 p-4 sm:p-5 text-canopy-soft">
          <p className="text-sm">Human 1, AI 1</p>
          <p className="mt-3 font-serif text-lg leading-snug">
            Nobody trusts anybody. Roughly the status quo.
          </p>
        </div>
      </div>
    </section>
  );
}

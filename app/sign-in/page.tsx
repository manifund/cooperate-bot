import { Suspense } from "react";
import { SignIn } from "./sign-in";

export const metadata = { title: "Sign in" };

export default function Page() {
  return (
    <main className="mx-auto max-w-sm px-5 py-20">
      <h1 className="text-5xl font-black tracking-[-0.04em]">Sign in</h1>
      <p className="mt-3 text-muted">
        Anyone can read. Sign in to RSVP, and once you&apos;re accepted, to
        write and comment.
      </p>
      <Suspense>
        <SignIn />
      </Suspense>
    </main>
  );
}

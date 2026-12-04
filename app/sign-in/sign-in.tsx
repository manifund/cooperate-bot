"use client";

import { useConvexAuth } from "convex/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export function SignIn({ next: forced }: { next?: string } = {}) {
  const params = useSearchParams();
  const next = forced ?? safeNext(params.get("next"));
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) router.replace(next);
  }, [isAuthenticated, next, router]);

  async function sendLink(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const { error } = await authClient.signIn.magicLink({
      email,
      callbackURL: next,
    });
    if (error) setError(error.message ?? "Couldn't send the link. Try again.");
    else setSent(true);
  }

  if (sent)
    return (
      <p className="mt-8 rounded-xl bg-agent-tint p-4">
        Check {email} for a sign-in link. It expires in 15 minutes.
      </p>
    );

  return (
    <div className="mt-8 space-y-6">
      <button
        onClick={() =>
          authClient.signIn.social({ provider: "google", callbackURL: next })
        }
        className="w-full rounded-lg border-[1.5px] border-ink px-4 py-2.5 font-bold hover:border-agent hover:text-agent"
      >
        Continue with Google
      </button>
      <form onSubmit={sendLink} className="space-y-3">
        <label className="block font-medium">
          Or get a link by email
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 w-full rounded-lg border-[1.5px] border-ink px-3 py-2.5"
          />
        </label>
        {error && <p className="text-reject">{error}</p>}
        <button className="w-full rounded-lg bg-ink px-4 py-2.5 font-bold text-white hover:bg-agent">
          Email me a link
        </button>
      </form>
    </div>
  );
}

// Only same-site paths, so a crafted link can't bounce someone elsewhere.
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { authClient } from "@/lib/auth-client";

// Mirrors convex/lib/dev.ts.
const DEV_PASSWORD = "dev-login-only";
const DEV_EMAIL_DOMAIN = "dev.cooperate.bot";
const STATUSES = ["accepted", "requested", "declined", "none"] as const;
type Status = (typeof STATUSES)[number];

export function DevLogin(props: { as?: string; status?: string; next?: string }) {
  const as = (props.as ?? "alice").toLowerCase();
  const status = (STATUSES as readonly string[]).includes(props.status ?? "")
    ? (props.status as Status)
    : "accepted";
  const next = props.next?.startsWith("/") && !props.next.startsWith("//") ? props.next : "/";
  const valid = /^[a-z0-9-]{1,32}$/.test(as);
  const email = `${as}@${DEV_EMAIL_DOMAIN}`;
  const name = as.charAt(0).toUpperCase() + as.slice(1);

  const enabled = useQuery(api.dev.enabled);
  const me = useQuery(api.profiles.me);
  const setStatus = useMutation(api.dev.setStatus);
  const router = useRouter();
  const [step, setStep] = useState<"signing-in" | "profile" | "done">("signing-in");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const profileSet = useRef(false);

  // 1. Sign out whoever is signed in, then sign in (or sign up) as the dev user.
  useEffect(() => {
    if (!valid || enabled !== true || started.current) return;
    started.current = true;
    (async () => {
      await authClient.signOut();
      const signIn = await authClient.signIn.email({ email, password: DEV_PASSWORD });
      if (signIn.error) {
        const signUp = await authClient.signUp.email({ email, password: DEV_PASSWORD, name });
        if (signUp.error) return setError(signUp.error.message ?? "Sign-in failed.");
      }
      setStep("profile");
    })();
  }, [valid, enabled, email, name]);

  // 2. Once Convex sees the new session (not a stale one), set the RSVP status, then go on.
  const signedIn = me?.email === email;
  useEffect(() => {
    if (step !== "profile" || !signedIn || profileSet.current) return;
    profileSet.current = true;
    setStatus({ status, name })
      .then(() => {
        setStep("done");
        router.replace(next);
      })
      .catch((e: Error) => setError(e.message));
  }, [step, signedIn, setStatus, status, name, next, router]);

  const message = !valid
    ? "`as` must be 1 to 32 lowercase letters, digits or dashes."
    : enabled === false
      ? "Dev login is off on this backend. It needs DEV_LOGIN=1 and a backend other than the shared one."
      : (error ?? `Signing in as ${email} (${status})…`);

  return (
    <main className="mx-auto max-w-sm px-5 py-20">
      <h1 className="text-3xl font-black tracking-[-0.04em]">Dev login</h1>
      <p
        className={error || !valid || enabled === false ? "text-reject mt-4" : "mt-4"}
        data-dev-login={error || !valid || enabled === false ? "error" : step}
      >
        {message}
      </p>
    </main>
  );
}

"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";

export type Cursor = { kind: "caret" | "pointer"; from: number; to: number };
export type PresenceRow = FunctionReturnType<typeof api.presence.list>[number];
export type Person = { who: string; name: string; image?: string };

type State = { cursor?: Cursor; typing?: string };

// convex/presence.ts drops rows that miss three heartbeats.
const HEARTBEAT_MS = 15_000;
// Cursor moves go out at most this often; the latest one always lands.
const THROTTLE_MS = 120;

// Puts this tab in a room and returns everyone else there. Leaves when the tab is hidden or
// the page unmounts, so "here" means looking at it right now.
export function usePresence(room: string | null) {
  const update = useMutation(api.presence.update);
  const leave = useMutation(api.presence.leave);
  const rows = useQuery(api.presence.list, room ? { room } : "skip");
  const { isAuthenticated } = useConvexAuth();
  const [session] = useState(() => crypto.randomUUID());

  const state = useRef<State>({});
  const lastSent = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hidden = useRef(false);

  const send = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!room || hidden.current) return;
    lastSent.current = Date.now();
    void update({ room, session, ...state.current }).catch(() => {});
  }, [room, session, update]);

  const schedule = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(0, lastSent.current + THROTTLE_MS - Date.now());
    timer.current = setTimeout(send, wait);
  }, [send]);

  // Join, heartbeat, and leave. Re-sends when sign-in resolves so the row gets a name.
  useEffect(() => {
    if (!room) return;
    hidden.current = document.visibilityState === "hidden";
    send();
    const beat = setInterval(send, HEARTBEAT_MS);
    const bye = () => void leave({ session }).catch(() => {});
    const onVisibility = () => {
      hidden.current = document.visibilityState === "hidden";
      if (hidden.current) bye();
      else send();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", bye);
    return () => {
      clearInterval(beat);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", bye);
      bye();
    };
  }, [room, session, send, leave, isAuthenticated]);

  const setCursor = useCallback(
    (cursor: Cursor | undefined) => {
      const prev = state.current.cursor;
      if (prev?.kind === cursor?.kind && prev?.from === cursor?.from && prev?.to === cursor?.to)
        return;
      state.current = { ...state.current, cursor };
      schedule();
    },
    [schedule],
  );

  const setTyping = useCallback(
    (typing: string | undefined) => {
      if (state.current.typing === typing) return;
      state.current = { ...state.current, typing };
      send(); // rare, and should feel instant
    },
    [send],
  );

  // Everyone but this tab, and everyone but this person (their other tabs included).
  const { others, crowd } = useMemo(() => {
    const mine = rows?.find((r) => r.session === session)?.who;
    const others = (rows ?? []).filter((r) => r.session !== session);
    return { others, crowd: people(others.filter((r) => !mine || r.who !== mine)) };
  }, [rows, session]);
  return { others, crowd, setCursor, setTyping };
}

// Distinct named people (one per person, however many tabs), plus how many signed-out
// visitors there are.
export type Crowd = ReturnType<typeof people>;

function people(rows: PresenceRow[]) {
  const named: Person[] = [];
  let anonymous = 0;
  for (const r of rows) {
    if (!r.who || !r.name) anonymous++;
    else {
      // Rows come oldest heartbeat first, so a person's latest tab wins.
      const i = named.findIndex((p) => p.who === r.who);
      const person = { who: r.who, name: r.name, image: r.image };
      if (i === -1) named.push(person);
      else named[i] = person;
    }
  }
  return { named, anonymous };
}

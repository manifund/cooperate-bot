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

  // Who this tab is signed in as, read off its own row. Remembered while the row is briefly
  // missing (just after joining, or after the tab was hidden), so you never see yourself.
  const [mine, setMine] = useState<{ auth: boolean; who?: string }>({ auth: isAuthenticated });
  const ownWho = rows?.find((r) => r.session === session)?.who;
  if (mine.auth !== isAuthenticated) setMine({ auth: isAuthenticated });
  else if (ownWho && ownWho !== mine.who) setMine({ auth: isAuthenticated, who: ownWho });
  const me = isAuthenticated ? mine.who : undefined;

  // Everyone else: one row per signed-in person (their latest tab) plus each signed-out tab.
  // Neither this tab nor this person's other tabs.
  const { peers, crowd } = useMemo(() => {
    const peers = onePerPerson(
      (rows ?? []).filter((r) => r.session !== session && (!me || r.who !== me)),
    );
    return { peers, crowd: people(peers) };
  }, [rows, session, me]);
  return { me, peers, crowd, setCursor, setTyping };
}

// Rows come oldest heartbeat first, and every cursor move or keystroke beats, so a person's
// last row is the tab they're using.
function onePerPerson(rows: PresenceRow[]) {
  const out: PresenceRow[] = [];
  const at = new Map<string, number>();
  for (const r of rows) {
    const i = r.who && r.name ? at.get(r.who) : undefined;
    if (i === undefined) {
      if (r.who && r.name) at.set(r.who, out.length);
      out.push(r);
    } else out[i] = r;
  }
  return out;
}

// Named people, plus how many signed-out tabs there are. Expects rows from onePerPerson.
export type Crowd = ReturnType<typeof people>;

function people(rows: PresenceRow[]) {
  const named: Person[] = [];
  let anonymous = 0;
  for (const r of rows) {
    if (r.who && r.name) named.push({ who: r.who, name: r.name, image: r.image });
    else anonymous++;
  }
  return { named, anonymous };
}

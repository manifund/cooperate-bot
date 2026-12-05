"use client";

import { useQuery } from "convex/react";
import type { FunctionReference, FunctionReturnType } from "convex/server";
import { createContext, useContext, type ReactNode } from "react";
import { seedKey } from "./seed-key";

// Query results fetched on the server for a cached page (the signed-out homepage), keyed by
// function name and args. useSeededQuery returns the live result once Convex has it and the
// seeded one until then, so the cached HTML and the first client render match and nothing
// pops in. Outside a QuerySeed it's plain useQuery.
const Seed = createContext<Record<string, unknown>>({});

export function QuerySeed({
  values,
  children,
}: {
  values: Record<string, unknown>;
  children: ReactNode;
}) {
  return <Seed.Provider value={values}>{children}</Seed.Provider>;
}

export function useSeededQuery<Q extends FunctionReference<"query">>(
  query: Q,
  args: Q["_args"] = {},
): FunctionReturnType<Q> | undefined {
  const seed = useContext(Seed);
  const live = useQuery(query, args);
  if (live !== undefined) return live;
  return seed[seedKey(query, args)] as FunctionReturnType<Q> | undefined;
}

import { getFunctionName, type FunctionReference } from "convex/server";

// How lib/seeded-query.tsx keys a query result fetched on the server: function name and args.
export const seedKey = (query: FunctionReference<"query">, args: Record<string, unknown> = {}) =>
  `${getFunctionName(query)}:${JSON.stringify(args)}`;

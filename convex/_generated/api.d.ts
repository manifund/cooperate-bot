/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activity from "../activity.js";
import type * as agentTools from "../agentTools.js";
import type * as agents from "../agents.js";
import type * as auth from "../auth.js";
import type * as chat from "../chat.js";
import type * as collab from "../collab.js";
import type * as crons from "../crons.js";
import type * as files from "../files.js";
import type * as http from "../http.js";
import type * as improvements from "../improvements.js";
import type * as invites from "../invites.js";
import type * as lib_bot from "../lib/bot.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_improve from "../lib/improve.js";
import type * as lib_improveLogs from "../lib/improveLogs.js";
import type * as lib_profiles from "../lib/profiles.js";
import type * as lib_reacts from "../lib/reacts.js";
import type * as lib_tools from "../lib/tools.js";
import type * as lib_viewer from "../lib/viewer.js";
import type * as mcp from "../mcp.js";
import type * as memos from "../memos.js";
import type * as notifications from "../notifications.js";
import type * as presence from "../presence.js";
import type * as profiles from "../profiles.js";
import type * as runner from "../runner.js";
import type * as search from "../search.js";
import type * as seed from "../seed.js";
import type * as server from "../server.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activity: typeof activity;
  agentTools: typeof agentTools;
  agents: typeof agents;
  auth: typeof auth;
  chat: typeof chat;
  collab: typeof collab;
  crons: typeof crons;
  files: typeof files;
  http: typeof http;
  improvements: typeof improvements;
  invites: typeof invites;
  "lib/bot": typeof lib_bot;
  "lib/email": typeof lib_email;
  "lib/improve": typeof lib_improve;
  "lib/improveLogs": typeof lib_improveLogs;
  "lib/profiles": typeof lib_profiles;
  "lib/reacts": typeof lib_reacts;
  "lib/tools": typeof lib_tools;
  "lib/viewer": typeof lib_viewer;
  mcp: typeof mcp;
  memos: typeof memos;
  notifications: typeof notifications;
  presence: typeof presence;
  profiles: typeof profiles;
  runner: typeof runner;
  search: typeof search;
  seed: typeof seed;
  server: typeof server;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
  prosemirrorSync: import("@convex-dev/prosemirror-sync/_generated/component.js").ComponentApi<"prosemirrorSync">;
};

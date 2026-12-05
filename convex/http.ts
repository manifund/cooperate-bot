import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import * as mcp from "./mcp";

const http = httpRouter();
authComponent.registerRoutes(http, createAuth);

// The MCP server (convex/mcp.ts); cooperate.bot/mcp forwards here.
http.route({ path: "/mcp", method: "POST", handler: mcp.post });
http.route({ path: "/mcp", method: "GET", handler: mcp.get });
http.route({ path: "/mcp", method: "OPTIONS", handler: mcp.preflight });

export default http;

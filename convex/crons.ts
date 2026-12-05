import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Marks @bot runs whose sandbox died without reporting back as failed.
crons.interval("reap stale bot runs", { minutes: 10 }, internal.improvements.reapStale);

export default crons;

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Hourly: clean up expired widget sessions and re-crawl sources that are due.
crons.interval("cleanup expired widget sessions", { hours: 1 }, internal.widgetInternal.cleanupSessions, {});
crons.interval("refresh due sources", { hours: 1 }, internal.sources.refreshDue, {});
// Daily: insights rollup and freshness check (02:00 UTC).
crons.daily("daily insights rollup", { hourUTC: 2, minuteUTC: 0 }, internal.insights.rollupDaily, {});
crons.daily("daily freshness check", { hourUTC: 2, minuteUTC: 15 }, internal.facts.markStale, {});
// Weekly digest Monday 07:00 Lagos (06:00 UTC).
crons.weekly("weekly digest", { dayOfWeek: "monday", hourUTC: 6, minuteUTC: 0 }, internal.digest.generateWeekly, {});

export default crons;

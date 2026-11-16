import { counter, gauge, histogram, log, slowSecondsBuckets } from "../../src/server/observability";

const runs = histogram("entrello.job.duration", "s", slowSecondsBuckets, "Scheduled job run time by outcome.");
const failures = counter("entrello.worker.loop.failures", "{failure}", "Worker loop or job failures.");
let lastSuccess: { job: string; at: number } | undefined;
gauge("entrello.job.last_success", "s", () => lastSuccess ? [[lastSuccess.at, { job_name: lastSuccess.job }]] : [], "When each scheduled job last finished without error (Unix seconds).");

/**
 * Runs one scheduled job (cleanup, prune, backup…): logs job.completed or job.failed with its duration and
 * records entrello.job.last_success, which the ScheduledJobMissed alert watches. Sets a failing exit code on error.
 */
export async function runJob(job: string, work: () => Promise<unknown>) {
  const started = performance.now();
  try {
    await work();
    const seconds = (performance.now() - started) / 1000;
    runs.record(seconds, { job_name: job, outcome: "ok" });
    lastSuccess = { job, at: Date.now() / 1000 };
    log.info("job.completed", { job, duration_ms: Math.round(seconds * 1000) });
  } catch (error) {
    runs.record((performance.now() - started) / 1000, { job_name: job, outcome: "error" });
    failures.add(1, { worker: job });
    log.error("job.failed", error, { job });
    process.exitCode = 1;
  }
}

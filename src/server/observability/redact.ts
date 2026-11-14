// Last line of defence before anything is written to a log, span or metric label.
// Callers should never pass personal data; these helpers make an accident harmless.

const email = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const bearer = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const apiKey = /\b(sk|pk|rk|xi)[-_][A-Za-z0-9_-]{12,}/g;
const longToken = /\b[A-Za-z0-9_-]{40,}\b/g;
const urlWithQuery = /(https?:\/\/[^\s?#]+|\/[^\s?#]*)\?[^\s#]*/g;

/** Masks emails, tokens, keys and query strings, and caps the length. */
export function scrub(value: string, max = 200) {
  const cleaned = value.replace(email, "[email]").replace(bearer, "$1 [token]").replace(apiKey, "[key]")
    .replace(urlWithQuery, "$1?[query]").replace(longToken, "[token]");
  return cleaned.length > max ? `${cleaned.slice(0, max)}…` : cleaned;
}

/** Drops the query string from a path or URL, keeping only the path. */
export function pathOnly(value: string) {
  const index = value.search(/[?#]/);
  return index === -1 ? value : value.slice(0, index);
}

export type SafeError = {
  error_name?: string;
  error_code?: string;
  error_status?: number;
  pg_code?: string;
  pg_constraint?: string;
  pg_table?: string;
  error_message?: string;
  error_stack?: string;
};

// Errors whose messages Rootnest wrote itself, so they are safe to keep (these classes set a fixed `name`,
// which survives minification). Anything else, PostgreSQL errors in particular, whose message and detail echo
// the failing values, keeps only its class and code.
const ownErrors = new Set(["ContentError", "InvalidBody", "Stop", "VoiceError", "TimeoutError", "AbortError"]);

function text(value: unknown, max = 80) { return typeof value === "string" && value ? scrub(value, max) : undefined; }

export function safeError(error: unknown): SafeError {
  if (!error || typeof error !== "object") return { error_name: typeof error };
  const e = error as Record<string, unknown> & { constructor?: { name?: string } };
  const name = (typeof e.name === "string" && e.name !== "Error" ? e.name : e.constructor?.name) || "Error";
  const result: SafeError = { error_name: text(name, 60) };
  const code = e.code;
  const isPg = typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) && ("severity" in e || "routine" in e);
  if (isPg) {
    result.pg_code = code;
    result.pg_constraint = text(e.constraint);
    result.pg_table = text(e.table);
  } else if (typeof code === "string" || typeof code === "number") result.error_code = text(String(code), 40);
  if (typeof e.status === "number") result.error_status = e.status;
  if (!isPg && ownErrors.has(name) && typeof e.message === "string") result.error_message = scrub(e.message);
  if (typeof e.stack === "string") {
    // Keep the frames only: the first line repeats the message, which may carry private values.
    const frames = e.stack.split("\n").filter(line => line.trimStart().startsWith("at ")).slice(0, 12).map(line => scrub(line.trim(), 300));
    if (frames.length) result.error_stack = frames.join("\n");
  }
  return result;
}

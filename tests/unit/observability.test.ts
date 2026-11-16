import { afterEach, describe, expect, it, vi } from "vitest";
import { readObservabilityConfig } from "@/config/observability";
import { routeTemplate, routeTemplates } from "@/features/observability/routes";
import { cleanDims, subjectKey } from "@/server/analytics/events";
import { actorRef } from "@/server/observability/context";
import { cleanSpanAttributes } from "@/server/observability/privacy";
import { pathOnly, safeError, scrub } from "@/server/observability/redact";

describe("scrub", () => {
  it("masks emails, tokens, keys and query strings", () => {
    const text = scrub("parent@example.com asked GET /explore?q=dinosaurs+for+my+son with Bearer abcdefghijklmnop and sk-proj_abcdefghijklmnopqrst");
    expect(text).not.toContain("parent@example.com");
    expect(text).not.toContain("dinosaurs");
    expect(text).not.toContain("abcdefghijklmnop");
    expect(text).toContain("[email]");
    expect(text).toContain("/explore?[query]");
    expect(text).toContain("[key]");
  });
  it("caps the length", () => { expect(scrub("word ".repeat(100), 20)).toHaveLength(21); });
  it("keeps only the path of a URL", () => { expect(pathOnly("/lessons/x?print=1#top")).toBe("/lessons/x"); });
});

describe("safeError", () => {
  it("keeps only class and code for PostgreSQL errors, whose messages echo values", () => {
    const pg = Object.assign(new Error('duplicate key value violates unique constraint "auth_user_email_key" Key (email)=(parent@example.com)'),
      { code: "23505", severity: "ERROR", routine: "_bt_check_unique", constraint: "auth_user_email_key", table: "auth_user", detail: "Key (email)=(parent@example.com) already exists." });
    const safe = safeError(pg);
    expect(safe.pg_code).toBe("23505");
    expect(safe.pg_constraint).toBe("auth_user_email_key");
    expect(safe.error_message).toBeUndefined();
    expect(JSON.stringify(safe)).not.toContain("parent@example.com");
  });
  it("keeps messages Entrello wrote itself", () => {
    class ContentError extends Error { name = "ContentError"; }
    expect(safeError(new ContentError("Choose a PDF.")).error_message).toBe("Choose a PDF.");
  });
  it("drops the message of library errors but keeps stack frames", () => {
    const safe = safeError(new TypeError("Cannot read secret-value of undefined"));
    expect(safe.error_name).toBe("TypeError");
    expect(safe.error_message).toBeUndefined();
    expect(safe.error_stack).toMatch(/^at /);
    expect(safe.error_stack).not.toContain("secret-value");
  });
  it("handles non-errors", () => { expect(safeError("boom")).toEqual({ error_name: "string" }); });
});

describe("span privacy", () => {
  it("removes addresses, user agents, query strings and exception messages", () => {
    const span = {
      name: "GET /explore",
      attributes: { "client.address": "203.0.113.9", "user_agent.original": "Mozilla", "url.query": "q=private", "url.full": "http://x/explore?q=private",
        "http.request.header.cookie": "session", "http.route": "/explore", "db.statement": "SELECT 1 WHERE email='a@b.co'" } as Record<string, unknown>,
      events: [{ attributes: { "exception.message": "Key (email)=(a@b.co)", "exception.stacktrace": "Error: Key (email)=(a@b.co)\n    at query (pg.js:1:1)" } as Record<string, unknown> }]
    };
    cleanSpanAttributes(span);
    expect(span.attributes).toEqual({ "url.full": "http://x/explore", "http.route": "/explore", "db.statement": "SELECT 1 WHERE email='[email]'" });
    expect(span.events[0].attributes).toEqual({ "exception.stacktrace": "at query (pg.js:1:1)" });
  });
});

describe("product analytics dimensions", () => {
  it("keeps catalogued values and drops anything else", () => {
    expect(cleanDims("download", { format: "pdf", intent: "print" })).toEqual({ clean: { format: "pdf", intent: "print" }, dropped: 0 });
    expect(cleanDims("download", { format: "exe", email: "a@b.co" })).toEqual({ clean: {}, dropped: 2 });
    expect(cleanDims("search", { results: "some", filtered: "no", q: "dinosaurs" })).toEqual({ clean: { results: "some", filtered: "no" }, dropped: 1 });
  });
  it("turns subject names into stable keys", () => {
    expect(subjectKey("Science & Nature")).toBe("science-nature");
    expect(subjectKey(null)).toBeUndefined();
  });
});

describe("actor references", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("are stable, short, unlinkable between logs and analytics, and never the id", () => {
    vi.stubEnv("OBSERVABILITY_ACTOR_SECRET", "test-secret-that-is-long-enough-for-hmac");
    const log = actorRef("user_123"), analytics = actorRef("user_123", "analytics");
    expect(log).toHaveLength(16);
    expect(actorRef("user_123")).toBe(log);
    expect(analytics).not.toBe(log);
    expect(log).not.toContain("user_123");
  });
});

describe("web vitals routes", () => {
  it("reports route templates, never slugs or ids", () => {
    expect(routeTemplate("/lessons/how-plants-drink?from=plan")).toBe("/lessons/[slug]");
    expect(routeTemplate("/my-lessons/new")).toBe("/my-lessons/new");
    expect(routeTemplate("/my-lessons/7d2f")).toBe("/my-lessons/[id]");
    expect(routeTemplate("/admin/review/7d2f")).toBe("/admin/*");
    expect(routeTemplate("/explore/")).toBe("/explore");
    expect(routeTemplate("/something-else/entirely")).toBe("other");
    for (const route of ["/lessons/[slug]", "/admin/*", "other", "/"]) expect(routeTemplates.has(route)).toBe(true);
  });
});

describe("observability config", () => {
  it("is off without an OTLP endpoint and under tests", () => {
    expect(readObservabilityConfig({}).telemetryEnabled).toBe(false);
    expect(readObservabilityConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318", VITEST: "true" }).telemetryEnabled).toBe(false);
    expect(readObservabilityConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318" }).telemetryEnabled).toBe(true);
    expect(readObservabilityConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318", OTEL_SDK_DISABLED: "true" }).telemetryEnabled).toBe(false);
  });
  it("defaults analytics to postgres and OpenTelemetry, and refuses the console sink in production", () => {
    expect(readObservabilityConfig({}).analyticsSinks).toEqual(["postgres", "otel"]);
    const production = readObservabilityConfig({ APP_ENV: "production", ANALYTICS_SINKS: "console" });
    expect(production.analyticsSinks).not.toContain("console");
  });
});

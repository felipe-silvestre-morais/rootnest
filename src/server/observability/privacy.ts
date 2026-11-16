import type { ReadableSpan, Span, SpanProcessor } from "@opentelemetry/sdk-trace";
import { pathOnly, scrub } from "./redact";

// Library instrumentation records more than Entrello wants to keep: full URLs (Explore search text is in ?q=),
// client addresses, user agents and exception messages (PostgreSQL echoes failing values in them). This processor
// runs before export and removes them. The collector repeats the same clean-up (observability/collector) in case
// a library upgrade adds an attribute this list doesn't know yet.
const dropped = new Set([
  "client.address", "client.port", "net.peer.ip", "net.sock.peer.addr", "network.peer.address", "http.client_ip",
  "user_agent.original", "http.user_agent", "url.query", "http.request.header.cookie", "http.request.header.authorization",
  "aws.s3.key", "enduser.id", "db.statement.values", "db.query.parameter"
]);
const pathKeys = ["http.target", "http.url", "url.full", "url.original"];

type Mutable = { attributes: Record<string, unknown>; events?: Array<{ attributes?: Record<string, unknown> }>; name: string };

export function cleanSpanAttributes(span: Mutable) {
  const attributes = span.attributes;
  for (const key of Object.keys(attributes)) {
    if (dropped.has(key) || key.startsWith("http.request.header.") || key.startsWith("http.response.header.")) delete attributes[key];
  }
  for (const key of pathKeys) if (typeof attributes[key] === "string") attributes[key] = pathOnly(attributes[key] as string);
  if (typeof attributes["db.statement"] === "string") attributes["db.statement"] = scrub(attributes["db.statement"] as string, 2000);
  for (const event of span.events ?? []) {
    if (!event.attributes) continue;
    delete event.attributes["exception.message"];
    if (typeof event.attributes["exception.stacktrace"] === "string") {
      event.attributes["exception.stacktrace"] = (event.attributes["exception.stacktrace"] as string).split("\n").map(line => line.trim()).filter(line => line.startsWith("at ")).slice(0, 12).join("\n");
    }
  }
}

export class PrivacySpanProcessor implements SpanProcessor {
  onStart() {}
  onEnding(span: Span) { cleanSpanAttributes(span as unknown as Mutable); }
  onEnd(span: ReadableSpan) { cleanSpanAttributes(span as unknown as Mutable); }
  forceFlush() { return Promise.resolve(); }
  shutdown() { return Promise.resolve(); }
}

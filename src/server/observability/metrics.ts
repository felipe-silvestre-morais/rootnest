import { metrics, ValueType, type Attributes, type Meter, type ObservableResult } from "@opentelemetry/api";
import type { MetricName } from "./names";

// Thin wrappers over the OpenTelemetry metrics API, so app code never imports a vendor SDK.
// Labels must come from small closed sets (a route template, an outcome, a kind). Ids, slugs, emails and
// free text would explode the number of series (which is what managed backends bill for) and could identify
// someone, so those keys are dropped here and long values are cut.
export type MetricAttributes = Record<string, string | number | boolean>;
const denied = /(^|_)(id|ids|email|slug|q|query|user|owner|ip|name|title|url|text|key)$/i;
function attributes(input?: MetricAttributes): Attributes | undefined {
  if (!input) return undefined;
  const result: Attributes = {};
  for (const [key, value] of Object.entries(input)) {
    if (denied.test(key)) continue;
    result[key] = typeof value === "string" ? value.slice(0, 64) : value;
  }
  return result;
}

// The API hands out no-op meters until the SDK registers a provider, and they never upgrade. Instruments are
// therefore created on first use and created again if the provider changes (telemetry started after import).
let provider: unknown;
let meter: Meter | undefined;
const cache = new Map<string, unknown>();
function currentMeter() {
  const current = metrics.getMeterProvider();
  if (current !== provider || !meter) { provider = current; meter = current.getMeter("entrello"); cache.clear(); }
  return meter;
}
function instrument<T>(key: string, create: (m: Meter) => T): () => T {
  return () => {
    const m = currentMeter();
    let value = cache.get(key) as T | undefined;
    if (!value) { value = create(m); cache.set(key, value); }
    return value;
  };
}

export type Counter = { add(value: number, attrs?: MetricAttributes): void };
export type Histogram = { record(value: number, attrs?: MetricAttributes): void };

export function counter(name: MetricName, unit = "1", description?: string): Counter {
  const get = instrument(`c:${name}`, m => m.createCounter(name, { unit, description }));
  return { add: (value, attrs) => { try { get().add(value, attributes(attrs)); } catch { /* never break the caller */ } } };
}
export function upDownCounter(name: MetricName, unit = "1", description?: string): Counter {
  const get = instrument(`u:${name}`, m => m.createUpDownCounter(name, { unit, description }));
  return { add: (value, attrs) => { try { get().add(value, attributes(attrs)); } catch { /* never break the caller */ } } };
}
/** Durations are in seconds (OpenTelemetry convention); pass buckets for anything that isn't a request. */
export function histogram(name: MetricName, unit = "s", buckets?: number[], description?: string): Histogram {
  const get = instrument(`h:${name}`, m => m.createHistogram(name, { unit, description, valueType: ValueType.DOUBLE, advice: buckets ? { explicitBucketBoundaries: buckets } : undefined }));
  return { record: (value, attrs) => { try { get().record(value, attributes(attrs)); } catch { /* never break the caller */ } } };
}

export const secondsBuckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];
export const slowSecondsBuckets = [0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300, 600, 1800];

/** Times work into a histogram and adds outcome=ok|error. */
export async function timed<T>(h: Histogram, attrs: MetricAttributes, work: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    const result = await work();
    h.record((performance.now() - started) / 1000, { ...attrs, outcome: "ok" });
    return result;
  } catch (error) {
    h.record((performance.now() - started) / 1000, { ...attrs, outcome: "error" });
    throw error;
  }
}

// Observable gauges are read when metrics are exported. Registrations are kept so they can be bound again
// when the SDK starts after the module that declared them was loaded.
type GaugeReader = () => Array<[number, MetricAttributes?]> | Promise<Array<[number, MetricAttributes?]>>;
const gauges = new Map<string, { name: MetricName; unit: string; description?: string; read: GaugeReader; boundTo?: unknown }>();
export function gauge(name: MetricName, unit: string, read: GaugeReader, description?: string, key: string = name) {
  gauges.set(key, { name, unit, description, read });
  bindGauges();
}
export function bindGauges() {
  const m = currentMeter();
  const groups = new Map<MetricName, Array<{ unit: string; description?: string; read: GaugeReader }>>();
  for (const entry of gauges.values()) {
    if (entry.boundTo === provider) continue;
    entry.boundTo = provider;
    groups.set(entry.name, [...(groups.get(entry.name) ?? []), entry]);
  }
  for (const [name, readers] of groups) {
    const observable = m.createObservableGauge(name, { unit: readers[0].unit, description: readers[0].description });
    observable.addCallback(async (result: ObservableResult) => {
      for (const reader of readers) {
        try { for (const [value, attrs] of await reader.read()) result.observe(value, attributes(attrs)); }
        catch { /* a failed reading is skipped; the next export tries again */ }
      }
    });
  }
}

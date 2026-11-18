// Product events Entrello records to understand how families use it. Each event lists the only dimensions it may
// carry, as closed sets or tight patterns: content attributes (a subject, a format), never free text, ids,
// search words, names or anything about a child. track() drops anything outside this list.
type Rule = readonly string[] | RegExp;
const kind = ["lesson", "path"] as const;
const subject = /^[a-z0-9-]{1,48}$/;
const age = /^(1[0-8]|[3-9])$/;

export const productEvents = {
  // Accounts
  sign_up: {},
  email_verified: {},
  sign_in: {},
  active_day: {},
  account_export: {},
  account_delete: {},
  // Discovery
  explore_view: { filter: ["none", "age", "subject", "type", "mixed"] },
  search: { results: ["none", "some"], filtered: ["yes", "no"] },
  lesson_view: { subject, age, source: ["curated", "parent", "ai"] },
  path_view: { source: ["curated", "parent"] },
  // Using lessons
  download: { format: ["pdf", "guide", "page-1", "page-2"], intent: ["download", "print"] },
  read_aloud: {},
  save: { kind },
  unsave: { kind },
  // My Plan, the core loop
  plan_add: { kind },
  plan_remove: {},
  lesson_done: {},
  // Premium (payment mocked until billing arrives)
  pricing_view: {},
  subscribe: { interval: ["month", "year"] },
  cancel: {},
  premium_prompt: { where: ["lesson", "audio", "path", "plan", "my-path"] },
  // Making and sharing
  path_create: { from: ["new", "adapt"] },
  path_share: {},
  my_lesson_create: {},
  my_lesson_submit: {},
  rating: { stars: ["1", "2", "3", "4", "5"], with_comment: ["yes", "no"] },
  report: { kind: ["lesson", "path", "review"] },
  subject_suggest: {},
  creator_name_set: {},
  // AI pilot (staff)
  ai_request: { kind: ["lesson", "path", "upload", "page_edit", "details_refresh", "path_cover", "other"] },
  ai_complete: { kind: ["lesson", "path", "upload", "page_edit", "details_refresh", "path_cover", "other"], outcome: ["ready_for_review", "blocked", "failed", "budget_stopped", "paused"] },
  ai_draft: { resolution: ["used", "dismissed"] }
} as const satisfies Record<string, Record<string, Rule>>;

export type ProductEvent = keyof typeof productEvents;
type RuleValue<R> = R extends readonly (infer V)[] ? V : string;
export type DimsOf<E extends ProductEvent> = { [K in keyof (typeof productEvents)[E]]?: RuleValue<(typeof productEvents)[E][K]> | number };

/** A subject name as a stable dimension value ("Science & Nature" → "science-nature"). */
export function subjectKey(name: string | null | undefined) {
  return (name ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || undefined;
}

/** Keeps only catalogued dimensions with allowed values. Returns the clean dims and how many were dropped. */
export function cleanDims(event: ProductEvent, dims: Record<string, unknown> | undefined) {
  const rules = productEvents[event] as Record<string, Rule>;
  const clean: Record<string, string> = {};
  let dropped = 0;
  for (const [key, raw] of Object.entries(dims ?? {})) {
    if (raw === undefined || raw === null) continue;
    const value = String(raw), rule = rules[key];
    const ok = rule && (rule instanceof RegExp ? rule.test(value) : rule.includes(value));
    if (ok) clean[key] = value; else dropped++;
  }
  return { clean, dropped };
}

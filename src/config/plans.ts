// Entrello's plans and prices (owner decision, 18 November 2026; provisional, in euro). Payment is mocked
// until billing arrives: subscribing to Premium always succeeds. Creator is shown on the pricing page only.
export const plans = {
  free: { price: 0 },
  premium: { month: 6.99, year: 59, currency: "EUR" },
  creator: { month: 19.99, credits: 15, available: false },
} as const;
export type BillingInterval = "month" | "year";
export const billingIntervals: readonly BillingInterval[] = ["month", "year"];
const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
// "€6.99", "€59": whole amounts drop the cents.
export function formatPrice(amount: number) { return euro.format(amount).replace(/\.00$/, ""); }
// About how much a year saves against twelve months, rounded to the nearest 5%.
export const yearlySaving = Math.round((1 - plans.premium.year / (plans.premium.month * 12)) * 20) * 5;

"use client";
import { useReportWebVitals } from "next/web-vitals";
import { routeTemplate, vitalNames, type VitalName } from "@/features/observability/routes";

// How fast pages feel in families' browsers: LCP (main content shown), INP (response to a tap), CLS (layout
// jumps), TTFB and FCP. Sent to Rootnest's own /api/vitals with the route template only; no cookies are read,
// and browsers that send Global Privacy Control or Do Not Track send nothing.
function optedOut() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

export function WebVitals() {
  useReportWebVitals(metric => {
    try {
      if (!vitalNames.includes(metric.name as VitalName) || optedOut()) return;
      const body = JSON.stringify({ name: metric.name, value: metric.value, route: routeTemplate(window.location.pathname), navigation: metric.navigationType });
      const blob = new Blob([body], { type: "application/json" });
      if (!navigator.sendBeacon?.("/api/vitals", blob)) void fetch("/api/vitals", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
    } catch { /* reporting never affects the page */ }
  });
  return null;
}

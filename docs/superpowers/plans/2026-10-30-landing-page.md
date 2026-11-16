# Entrello welcome page implementation plan

**Goal:** Give parents and teachers an emotionally engaging introduction to Entrello and a clear route into its existing lessons.

**Architecture:** A server-rendered landing component with scoped styles and local image assets. Visitors and parents without active learning cards see the landing page at `/`; parents with cards retain Continue learning. Keep the existing catalogue and authentication flows.

**Tech stack:** Existing Next.js App Router, React, CSS, Lucide, Next Image, Playwright.

**Design:** Retain Bricolage Grotesque display and DM Sans body, ink #2b304b, blue #4057d6, paper #fdfcfa, lavender #eae4ff, yellow #ffe596, and peach #ffded1. Spacious, left-aligned editorial hero with a custom learning-together photo; a quieter illustrated explanation; numbered practical steps; distinct home/classroom stories; explicitly illustrative parent perspectives; native FAQ; confident closing invitation. No unverified outcome claims or fabricated real endorsements.

## Implementation

- [x] Add a browser test proving visitor home renders the landing page, its primary CTA enters Explore, FAQs expand, and mobile navigation works.
- [x] Generate and optimize original local photos for the hero and classroom story.
- [x] Build the responsive landing component and scoped CSS, keeping existing learning functionality.
- [x] Adapt home metadata, brand-home links, landing navigation and sitemap.
- [x] Run focused browser tests against the user's existing server on port 3000, typecheck and lint. Inspect desktop/mobile screenshots and run accessibility checks.

## Verification

Production build and typecheck passed. Lint: zero errors, one pre-existing unused `X` import warning in the lesson editor. Both new browser tests passed against the rebuilt production service on port 3000. No horizontal overflow at 320, 390, 560, 768, 1050, or 1440 pixels. Desktop and mobile axe WCAG A/AA scans reported zero violations; no browser runtime errors. Original imagery optimized to approximately 273 KB total. Independent read-only review found no actionable issues. The service remains running on port 3000.

## Review focus

Preserve existing signed-in learning cards; label sample testimonials visibly; use truthful existing product capabilities; prevent narrow-screen overflow; ensure image alt text, keyboard controls, and accessible contrast.

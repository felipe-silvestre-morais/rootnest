# Rootnest discovery club redesign

Owner requested a complete visual and UX revision before continuing any product specs. This supersedes the earlier green notebook direction in Spec 02.

## Direction

Bright blue #4057d6 anchors actions, peach #ffded1, yellow #ffe596 and lavender #eae4ff add a children's learning touch. Slate #2b304b keeps text readable; white/off-white backgrounds keep the interface calm. Retain the friendly bundled display/body typography, with larger readable labels and rounded controls. Replace the paper-stack hero with friendly illustrated learning characters and playful shapes. Apply the system to the header, cards, lesson view, empty states, supporting pages, favicon and design reference.

## Discovery behaviour

Every individual age 3–13 is visible in a compact tile grid, with a labelled All ages option. Subject options use illustrated icons with names beneath them. Desktop shows a single age row; phone layouts wrap all choices into rows rather than hiding ages inside a carousel. Choices filter immediately and preserve the other selected filter in the URL. Selected state includes a checkmark and accessible current-state attribute. No age/subject dropdown or extra submit button. Existing age-band links remain compatible.

## Plan and verification

- [x] Write a failing individual-age filtering regression and browser expectations for visible tile navigation.
- [x] Implement exact-age support and visible age/subject selection.
- [x] Replace global visual tokens, hero illustration and shared page treatments.
- [x] Update Spec 02, design reference and README to the new interaction model.
- [x] Run static/unit/build checks and desktop/mobile browser/axe checks.
- [x] Inspect desktop/phone screenshots, review the change independently and correct material issues.

No further roadmap features, infrastructure or business capabilities are added in this redesign.

## Evidence

- Individual-age test failed before implementation, then passed. The old UI failed the new browser check because two dropdowns were present; the redesign removes both.
- Final lint/type checks and all 9 unit tests passed. Production build passed. All 12 desktop/mobile Playwright tests passed, including the new one-tap filter journeys and automated WCAG scans on five routes.
- Inspected desktop 1440px and phone 390px screenshots. Reduced the mobile welcome panel to bring visible age choices closer to the top, increased tile labels, and kept all ages in wrapped rows. Captures are under ignored `artifacts/`.
- Independent review found no important/critical issues. Addressed its minor consistency observation by offering the reset link for subject-only filtering as well as age filtering.
- Preserved existing age-band URL compatibility and all prior business/infrastructure boundaries.
- Investigated intermittent cold-start browser delays: direct production measurement loaded local assets in about 550ms and selected an age in about 640ms. The test harness had been starting interactions after liveness alone; it now waits for the actual Explore route. The final complete 12-test run passed against a freshly started production server in 7.9 seconds.

## Subject-menu growth follow-up

- Replaced a fixed eight-column layout with automatic wrapping and minimum widths: 128px on larger screens, 100px on phones. More subjects create rows without squeezing existing tiles.
- Layout stress check temporarily rendered 32 tiles at widths 1440, 390 and 320px. Tile widths before/after were respectively 137.75/137.75, 112.66/112.66 and 139/139px; no horizontal overflow.
- Production build passed; all 12 browser checks passed against the running preview.
- Cold-start harness timing remains intermittent despite the earlier readiness improvement: desktop checks “parents can find examples at both ends of the age range and recover from no matches” and “age and subject choices are visible without opening dropdowns” timed out during initial page load in one fresh-server run. Both passed on the running server. The earlier readiness change is not a confirmed complete fix for that separate harness issue.

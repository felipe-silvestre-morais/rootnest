# Spec 02 — Parent experience and visual foundation

Status: redesigned at the owner's request on 28 October 2026. This discovery-club direction supersedes the initial dark-green notebook design.

## Direction

Rootnest is a friendly discovery club for parents and their children aged 3–13. Bright blue, peach, yellow and lavender bring a children's learning touch; clear slate text and uncluttered layouts keep it practical for adults. A smiling illustrated book, a curious rocket and simple learning illustrations give the product personality. Avoid formal school-administration styling, dark-green primary chrome and toddler-heavy interfaces.

Bundled Bricolage Grotesque headings and DM Sans body text remain; readable labels and large touch targets matter more than decoration. The book-and-spark logo, favicon, navigation, lesson cards, details, empty states and supporting pages use the same system.

| Token | Value | Use |
|---|---|---|
| Cloud | #fdfcfa | App canvas |
| Slate | #2b304b | Main text |
| Discovery blue | #4057d6 | Primary actions, active navigation, selected controls |
| Peach | #ffded1 | Warm accents and age tiles |
| Sunshine | #ffe596 | Learning illustrations and highlights |
| Lavender | #eae4ff | Gentle feature panels and illustrations |
| Muted text | #64657a | Supporting readable text |

Use left-aligned content, generous whitespace and a 75rem content width. Headings scale fluidly. Cards have soft corners and distinct illustrative covers; whole lesson cards are clickable with one keyboard stop per resource. Status and selection use text/checkmarks as well as colour. Motion is limited to interaction feedback and respects reduced-motion preferences.

## Discovery: visible choices

No age or subject dropdowns. No separate Show lessons submit button.

- Display All ages and every individual age from 3 through 13 as labelled tiles, with a large number inside a colourful icon-like shape.
- Desktop shows the age choices in one row. Phone layouts wrap into visible rows, rather than hiding options in a carousel. Very narrow screens use more rows to retain comfortable touch targets.
- Subjects have large illustrated icons with names below: All subjects, Maths, Geography, Science, History, Art, Bible and Music. An automatically wrapping grid maintains a minimum tile width of 128px on larger screens and 100px on phones; adding subjects creates new rows instead of shrinking every tile to fit one row. Subjects without sample content show an honest empty state and recovery links.
- A tap filters directly. The URL preserves the other selected dimension, so changing age does not clear subject and vice versa.
- Selected tiles have a blue border, checkmark and accessible current-state attribute. Age numbers, labels and subject names make selection understandable without interpreting icons.
- All ages and All subjects reset their own dimension. Clear filters/See all lessons reset both. No-match states explain recovery.
- Existing age-band URLs remain compatible, with a textual summary of that range. New age controls use exact ages.

Explore remains available without an account or child profile. Sample content is honest about its unpublished status. Reviewed PDFs, saving, accounts, curricula and audio stay at their planned roadmap stages.

## Page structure

Desktop:
- Header with book logo and icon-plus-text Explore, My Library and My Plan links.
- Compact lavender welcome panel with clear action and cheerful book/rocket illustration.
- Discovery heading, visible age grid, illustrated subject grid.
- Sample lesson count, responsive lesson cards and helpful empty-result recovery.
- Parent reassurance panel and simple footer.

Phone:
- Header and accessible expandable menu.
- Compact welcome panel and illustration.
- Wrapped age tiles and a visible subject row (wrapping further on narrow screens).
- One-column lesson cards with generous tap areas.

Lesson pages retain age, time, page count, objective, preparation and a small activity to try together, with brighter illustrations and softer section treatments. Library/Plan use playful honest empty states and a route back to Explore.

## Accessibility and states

Target WCAG 2.2 AA: semantic landmarks/headings, skip link, readable contrast, keyboard links, visible focus and 44px minimum primary touch controls. Menu expansion is announced and Escape returns focus to its trigger. Decorative SVG illustrations are hidden from assistive technology; controls always have readable labels.

Retain loading, error/retry, not-found and no-result recovery. Verify desktop/phone navigation, exact ages 3 and 13, subject preservation, keyboard use, no horizontal overflow and automated accessibility. These checks support the design and do not constitute full accessibility certification.

## Acceptance

A parent can see all ages and current subjects without opening a control, select either with one tap, see a clear selected state, open a sample lesson and recover from no matches. The design reference demonstrates the same actual tile component and current tokens, with no old dropdown example.

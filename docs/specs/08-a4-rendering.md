# Spec 08 — A4 rendering, previews and PDF downloads

Implements roadmap 08 at the owner's request of 28 October 2026, with an owner addition: **every rendered preview, page image and PDF carries a Rootnest watermark — the icon and the website address — to promote the product.** PostgreSQL, no Supabase, ages 3–13, complete image pages (Spec 07) and deferred hosting remain fixed.

## What is rendered

A lesson revision has one or two complete page images. Rendering never composes text blocks or alters the artwork; it places each original image on an A4 sheet.

- **Lesson PDF** — one A4 page per lesson page, in order. Orientation follows the image (portrait or landscape). The image is scaled to fit inside a 5 mm margin (revised 30 October 2026, to fill as much of the page as home printers can reliably print), keeping its aspect ratio; it is never cropped or stretched and never enlarged beyond its own pixels at 300 DPI. Images are embedded as high-quality JPEG at up to 300 DPI of the placed size. Document title/subject metadata identify the lesson.
- **Page image download** — the same A4 sheet as a PNG at 200 DPI, for parents who print from a phone photo app.
- **Preview** — the same A4 sheet as WebP at 96 DPI, shown in Lesson Studio and available for future catalogue pages.
- **Parent guide PDF** — separate optional download containing title, age range, learning goals, what to know first, parent guidance and answers. Answers never appear on the child's pages. Text is selectable (standard Helvetica); characters outside the PDF standard encoding are replaced so a download never fails.

## Watermark (owner requirement)

Every A4 sheet — PDF pages, PNG page images, previews and the parent guide — has a slim one-line footer in the bottom margin (revised 30 October 2026; a taller band remains on public thumbnails), below the lesson image area, containing the Rootnest icon, the `rootnest.` wordmark and "Free printable lessons at ‹address›". It sits in reserved space outside the image placement box, so it can never cover lesson content. It uses the brand blue and slate ink at moderate weight so it stays legible in greyscale and on low-ink printers. Watermark text is drawn as vector outlines from the bundled DM Sans/Bricolage fonts, identical in PDF and raster output and independent of server-installed fonts.

Anonymous delivery of a public approved page's thumbnail through `/api/media/{id}/file` is also watermarked (an added footer strip). Owners and editors still see the raw upload in the authoring page slot, because they need the original file to judge it.

The address is `SITE_ADDRESS` when set (a bare host such as `rootnest.app`, validated), otherwise the host of `APP_URL`. The production domain is not yet an owner decision; set `SITE_ADDRESS` before launch.

## Print checks

Studio shows advisory checks per page, computed from the actual image: effective print resolution (warn below 150 DPI, strong warning below 100), unused sheet area when the aspect ratio differs from A4 (warn when the image fills less than 80% of the printable box), low greyscale contrast (luminance standard deviation below 24 after greyscale conversion), and mixed orientation across two pages (duplex front/back may flip). The one-to-two page limit is enforced by the content model. Checks inform the editor; they do not block saving. Editorial approval (Spec 10) can make them gates.

## Storage, caching and access

Renders are derivatives linked to an exact revision. `lesson_render` stores one current object per (revision, kind) with a fingerprint over renderer version, watermark address, page asset hashes and (for the guide) its text. A matching fingerprint serves the stored object; any change re-renders and queues the previous object for deletion. Objects use random keys under `renders/` in the same private bucket and are written only after a deletion reservation exists, so a crash mid-write is reclaimed by the existing cleanup worker. Revision deletion (including account erasure) cascades to render rows and queues their objects.

Access is the revision's read permission, checked on every request: owners and editors may render drafts; anyone may download approved public revisions; withdrawn or private revisions are refused. Cache misses are rate-limited per actor (or per trusted IP for anonymous readers) and limited to two concurrent renders per process. Responses are `private, no-store`, sandboxed and served as attachments for downloads.

Rendering is synchronous with a durable cache: a two-page lesson renders in about a second. A durable background job queue is deferred to Spec 09, where long-running AI generation needs it.

## Out of scope

Public catalogue integration (Spec 11), editorial gates (Spec 10), tagged/accessible PDF structure (the accessibility description stays online beside the download), US Letter and other paper sizes (Spec 27), audio.

## Acceptance

Admin previews watermarked A4 sheets of unsaved pages; downloads a two-page watermarked PDF, page PNGs and a separate parent guide for a saved revision; print checks flag low resolution, letterboxing, low contrast and mixed orientation; repeated downloads reuse the stored render, and edits re-render; other parents and anonymous users cannot render drafts; public approved revisions download anonymously and withdrawn ones do not; revision deletion queues render objects for cleanup; desktop and phone layouts stay accessible.

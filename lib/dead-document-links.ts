// lib/dead-document-links.ts — GENERATED FILE. Do not hand-edit.
//
// Every URL below returned 404/410 for a public request when last
// checked (2026-11-26 — re-check script, curl -L, Mozilla UA), or was
// already on this list and has not returned 200 since. The project
// page never renders these as working links: rendering filters them out
// and shows a "Request floor plans" button instead
// (see app/projects/[slug]/page.tsx).
//
// To refresh: run `python3 scripts/recheck-document-links.py` — it re-curls
// every document_links URL in c21_portal_listings and regenerates this file.
// A URL leaves this list only when it returns HTTP 200; a URL joins it
// only on a definitive 404/410. Transient statuses (429 rate-limit, 403,
// 5xx, timeout, DNS failure) change nothing: a listed URL stays listed,
// an unlisted URL stays unlisted. The DB rows themselves are never
// edited by the script — dead URLs stay on file (auditable) and are
// suppressed at render time.

/** Exact-match set of document URLs verified dead (404/410, or still unproven). */
export const DEAD_DOCUMENT_LINKS: ReadonlySet<string> = new Set([
  "https://drive.google.com/drive/folders/10WGAqb2SISrr6m0na3gVgDjoCWRfsTqZ?usp=sharing",
  "https://drive.google.com/drive/folders/17IQrPiaHzsAcmh2Z-u7P0QxHQIEc7cV6?usp=sharing",
  "https://drive.google.com/drive/folders/19w4ntRZu5DK56F4NDhfuU8DHztWcWZH?usp=drive_link",
  "https://drive.google.com/drive/folders/1RaTheZTDpVNJUa64LNEIkIqcrZcSToGl?usp=sharing",
  "https://drive.google.com/drive/folders/1SnQ1wC9C9F1HVA5XUsDQwidpqbSzXEe0?usp=sharing",
  "https://drive.google.com/drive/folders/1bcFUsnPlNUONvESS7HrARqclkPkobdo-?usp=sharing",
  "https://drive.google.com/drive/folders/1dkXSvQVDAezzQ48oQRO46RLaSj6mOvR1?usp=sharing",
  "https://drive.google.com/drive/folders/1ghcccizgWQBFL07N8dgUENZ836Nd2XcO?usp=sharing",
  "https://drive.google.com/drive/folders/1mTdgWd5kkusEnPEBPQFTJLlP9GaOtv0U?usp=sharing",
  "https://drive.google.com/drive/folders/1swp1kTyrLnhHdEAEw_MNOv8gJh_I5SW-?usp=sharing",
  "https://drive.google.com/drive/folders/1tYgbSIdG4WV71BOQNxrFdb-40ZFbRdfq?usp=sharing",
  "https://drive.google.com/drive/folders/1wFNBDCWAf9Arw3lWIuShht1xuTq-VUoJ?usp=sharing",
]); // 12 dead of 681 checked

/** True when the URL is on the verified-dead list (exact match, trimmed). */
export function isDeadDocumentLink(url: string): boolean {
  return DEAD_DOCUMENT_LINKS.has((url || '').trim());
}

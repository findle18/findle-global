# Builder documents — owner review list (PR1, Dec 19, 2026)

Mechanism: `is_public` defaults **false**; nothing is marked public.
App-side allowlist: `lib/builder-documents.ts` (`PUBLIC_BUILDER_DOCUMENT_URLS`, empty).
DB migration (not applied): `supabase/migrations/20261219_project_documents_is_public.sql`
creates `project_documents(is_public boolean default false)` and backfills
every `c21_portal_listings.document_links` URL as not public.

## Full list
The complete per-project list lives in the DB (`document_links` on
`c21_portal_listings`). Generate it with:

```sql
select title, city, unnest(document_links) as url
from c21_portal_listings
where document_links is not null and array_length(document_links,1) > 0
order by title;
```

(Local PR1 environment has no DB credentials, so the full export could
not be generated here — run the query above / apply the migration and
review `project_documents` rows. Nothing renders publicly meanwhile.)

## Document URLs referenced in code (subset, for review)
- [View floor plans] https://drive.google.com/drive/folders/15NI3qBOxun36stGd9XRpLekiYE_Zce-6
- [View floor plans] https://drive.google.com/drive/folders/1yYLhCmQiafW-XdwIiEZHq3ta1llDS39e

## Verified-dead links already suppressed (12)
- https://drive.google.com/drive/folders/10WGAqb2SISrr6m0na3gVgDjoCWRfsTqZ?usp=sharing
- https://drive.google.com/drive/folders/17IQrPiaHzsAcmh2Z-u7P0QxHQIEc7cV6?usp=sharing
- https://drive.google.com/drive/folders/19w4ntRZu5DK56F4NDhfuU8DHztWcWZH?usp=drive_link
- https://drive.google.com/drive/folders/1RaTheZTDpVNJUa64LNEIkIqcrZcSToGl?usp=sharing
- https://drive.google.com/drive/folders/1SnQ1wC9C9F1HVA5XUsDQwidpqbSzXEe0?usp=sharing
- https://drive.google.com/drive/folders/1bcFUsnPlNUONvESS7HrARqclkPkobdo-?usp=sharing
- https://drive.google.com/drive/folders/1dkXSvQVDAezzQ48oQRO46RLaSj6mOvR1?usp=sharing
- https://drive.google.com/drive/folders/1ghcccizgWQBFL07N8dgUENZ836Nd2XcO?usp=sharing
- https://drive.google.com/drive/folders/1mTdgWd5kkusEnPEBPQFTJLlP9GaOtv0U?usp=sharing
- https://drive.google.com/drive/folders/1swp1kTyrLnhHdEAEw_MNOv8gJh_I5SW-?usp=sharing
- https://drive.google.com/drive/folders/1tYgbSIdG4WV71BOQNxrFdb-40ZFbRdfq?usp=sharing
- https://drive.google.com/drive/folders/1wFNBDCWAf9Arw3lWIuShht1xuTq-VUoJ?usp=sharing

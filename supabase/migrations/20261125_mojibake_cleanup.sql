-- Phase 1 item 1.3 — Mojibake cleanup (2026-11-25).
--
-- Root cause: UTF-8 punctuation bytes were stored after a Latin-1 /
-- Windows-1252 mis-decode, so titles render as e.g. "River Pointe â€"
-- Phase 1" instead of "River Pointe – Phase 1".
-- The stored sequences are the literal 3-character strings:
--   U+00E2 U+20AC U+201C  (bytes E2 80 93) -> U+2013 EN DASH
--   U+00E2 U+20AC U+2122  (bytes E2 80 99) -> U+2019 RIGHT SINGLE QUOTE
--   U+00E2 U+20AC U+00B2  (bytes E2 80 B2) -> U+2032 PRIME (feet mark)
-- Plus defensive replacements for the other common Windows-1252
-- mis-decodes (curly double quotes, single quote, ellipsis, em dash).
-- Written with U&'' escapes so the file is encoding-independent.
--
-- Verified scan before applying (2026-11-25): exactly 4 fields affected:
--   c21_portal_listings.title: River Pointe, King's Calling, Empire Avalon
--   c21_portal_listings.beds_text: Orchid Square Towns (20'/18' lots)
--   All other text columns in c21_portal_listings, builders and
--   blog_posts scanned clean (0 rows with U+00E2).
-- Slugs are NOT touched — legacy URLs are preserved.
-- Idempotent: re-running changes nothing once the sequences are gone.

CREATE OR REPLACE FUNCTION public.fix_mojibake(t text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT replace(
    replace(
    replace(
    replace(
    replace(
    replace(
    replace(
    replace(
      t,
      U&'\00E2\20AC\201C', U&'\2013'),
      U&'\00E2\20AC\2122', U&'\2019'),
      U&'\00E2\20AC\00B2', U&'\2032'),
      U&'\00E2\20AC\009C', U&'\201C'),
      U&'\00E2\20AC\009D', U&'\201D'),
      U&'\00E2\20AC\0098', U&'\2018'),
      U&'\00E2\20AC\00A6', U&'\2026'),
      U&'\00E2\20AC\0094', U&'\2014')
$$;

UPDATE public.c21_portal_listings SET
  title = public.fix_mojibake(title),
  developer = public.fix_mojibake(developer),
  city = public.fix_mojibake(city),
  neighborhood = public.fix_mojibake(neighborhood),
  address_text = public.fix_mojibake(address_text),
  price_text = public.fix_mojibake(price_text),
  beds_text = public.fix_mojibake(beds_text),
  sqft_text = public.fix_mojibake(sqft_text)
WHERE title LIKE '%â%' OR developer LIKE '%â%' OR city LIKE '%â%'
   OR neighborhood LIKE '%â%' OR address_text LIKE '%â%'
   OR price_text LIKE '%â%' OR beds_text LIKE '%â%' OR sqft_text LIKE '%â%';

UPDATE public.builders SET
  name = public.fix_mojibake(name)
WHERE name LIKE '%â%';

UPDATE public.blog_posts SET
  title = public.fix_mojibake(title),
  description = public.fix_mojibake(description),
  body_md = public.fix_mojibake(body_md),
  topic = public.fix_mojibake(topic)
WHERE title LIKE '%â%' OR description LIKE '%â%'
   OR body_md LIKE '%â%' OR topic LIKE '%â%';

DROP FUNCTION public.fix_mojibake(text);

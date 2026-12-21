// Builder documents is_public mechanism (PR1, owner decision).
//
// Project pages historically rendered every URL in
// c21_portal_listings.document_links (Google Drive folders etc.).
// Spec: only documents with is_public = true may render publicly;
// default is false and NONE are marked public until the owner
// reviews the list (docs/pr1-builder-documents-review.md).
//
// Mechanism until the project_documents table lands (migration:
// supabase/migrations/20261219_project_documents_is_public.sql,
// NOT applied by this PR): this allowlist is the is_public=true set.
// It starts EMPTY, so no builder-document link renders publicly.
// Owner adds a URL here (or flips is_public in the table later) to
// publish that one document.
export const PUBLIC_BUILDER_DOCUMENT_URLS: ReadonlySet<string> = new Set<string>([
  // Owner-reviewed public documents go here. Empty by design.
]);

export function isPublicBuilderDocument(url: string): boolean {
  return PUBLIC_BUILDER_DOCUMENT_URLS.has(url);
}

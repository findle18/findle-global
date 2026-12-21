// Futuristic White — Prompt 3 (Project detail page).
//
// Minimal pass-through layout: the page renders its own Futuristic
// nav and footer inline and must not inherit the shared SiteChrome
// dark navbar (there is no per-page opt-out; the homepage avoids
// shared chrome the same way, by having no segment layout).
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

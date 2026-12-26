import type { ReactNode } from "react";
import SharedNav from "../components/SharedNav";
import { PersistentCompareTray } from "../components/CompareTray";
import GuestSavePrompt from "../components/GuestSavePrompt";
import LazyFindleGPTWidget from "../components/LazyFindleGPTWidget";
import { FINANCE_PROVIDER, RELATIONSHIP_DISCLOSURE } from "../../lib/finance-provider";
import "../fw-public.css";

// Repair3 Dec 18 (priority 8): Finance joins the universal SharedNav
// (Four Doors, Finance active) like homepage/directory/MLS, instead of
// the legacy SiteNavbar. Widgets from SiteChrome are kept. A shared
// disclosure footer guarantees every Finance secondary page (calculators
// included) carries provider + FSRA brokerage licence + phone, which
// several calculator pages were missing. No Request-time APIs here:
// static rendering must survive (see SiteChrome note).
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-public">
      <SharedNav active="finance" />
      {children}
      <footer
        aria-label="Findle Finance disclosure"
        style={{
          borderTop: "1px solid #E7EFF4",
          background: "#F7FAFC",
          padding: "20px 16px 28px",
          fontSize: 13,
          lineHeight: 1.55,
          color: "#40536B",
        }}
      >
        <div style={{ maxWidth: 1240, margin: "0 auto", display: "grid", gap: 8 }}>
          <p style={{ margin: 0 }}>
            Findle Finance is an introduction service only — Findle does not shop, compare,
            negotiate or recommend mortgages or lenders. Mortgage introductions go to{" "}
            {FINANCE_PROVIDER.representativeName}, {FINANCE_PROVIDER.representativeRole},{" "}
            {FINANCE_PROVIDER.brokerageLegalName} (FSRA Mortgage Brokerage Licence #
            {FINANCE_PROVIDER.brokerageLicence}). Call{" "}
            <a href={`tel:+1${FINANCE_PROVIDER.phone.replace(/-/g, "")}`} style={{ fontWeight: 800, color: "#08798B" }}>
              {FINANCE_PROVIDER.phone}
            </a>
            . Planning estimates only — never an offer, quote or pre-approval.
          </p>
          <p style={{ margin: 0 }}>{RELATIONSHIP_DISCLOSURE}</p>
        </div>
      </footer>
      <PersistentCompareTray />
      <GuestSavePrompt />
      <LazyFindleGPTWidget />
    </div>
  );
}

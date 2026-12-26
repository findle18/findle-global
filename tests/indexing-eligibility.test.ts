import { describe, expect, it } from "vitest";
import {
  evaluateAgentProfileIndexing,
  evaluateRouteIndexing,
  isPriorityKeyword,
  keywordPositionGroup,
  sitemapShrinkLevel,
} from "../lib/indexing-eligibility";

describe("evaluateRouteIndexing", () => {
  it("indexes public pages", () => {
    expect(evaluateRouteIndexing("/cities/brampton").indexable).toBe(true);
    expect(evaluateRouteIndexing("/agents/varinderpal-singh").inSitemap).toBe(true);
  });
  it("excludes private, MLS and preview surfaces", () => {
    for (const p of ["/admin/seo", "/crm/leads", "/mls", "/rentals", "/preview/international", "/my/home", "/truth/x"]) {
      expect(evaluateRouteIndexing(p).indexable, p).toBe(false);
    }
  });
});

describe("evaluateAgentProfileIndexing", () => {
  it("indexes a complete active profile (Varinderpal pattern)", () => {
    const d = evaluateAgentProfileIndexing({ handle: "varinderpal-singh", display_name: "VPS HOMES", brokerage: "Century 21 Property Zone", status: "active" });
    expect(d).toMatchObject({ indexable: true, inSitemap: true });
  });
  it("noindexes empty shells and keeps them out of the sitemap (Janvi/Sneha pattern)", () => {
    const d = evaluateAgentProfileIndexing({ handle: "janvi-sikarvar", display_name: "Janvi Sikarvar", status: "active" });
    expect(d).toMatchObject({ indexable: false, inSitemap: false });
  });
  it("completing the profile flips both automatically", () => {
    const d = evaluateAgentProfileIndexing({ handle: "janvi-sikarvar", display_name: "Janvi Sikarvar", bio: "Helping buyers in the GTA.", status: "active" });
    expect(d.indexable).toBe(true);
  });
  it("excludes pending/suspended/missing profiles", () => {
    expect(evaluateAgentProfileIndexing(null).indexable).toBe(false);
    expect(evaluateAgentProfileIndexing({ handle: "x", display_name: "X", brokerage: "B", status: "pending" }).indexable).toBe(false);
  });
});

describe("sitemap shrink + keyword groups", () => {
  it("classifies shrink levels", () => {
    expect(sitemapShrinkLevel(4170, 4100)).toBe("ok");
    expect(sitemapShrinkLevel(4170, 3900)).toBe("warning");
    expect(sitemapShrinkLevel(4170, 3700)).toBe("investigation");
    expect(sitemapShrinkLevel(4170, 3300)).toBe("block");
  });
  it("groups positions and flags 4-20 priority", () => {
    expect(keywordPositionGroup(2)).toBe("1-3");
    expect(keywordPositionGroup(15)).toBe("11-20");
    expect(isPriorityKeyword(4)).toBe(true);
    expect(isPriorityKeyword(20)).toBe(true);
    expect(isPriorityKeyword(21)).toBe(false);
  });
});

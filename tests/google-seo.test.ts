import { describe, expect, it } from "vitest";
import { googleSeoStatus, summarizeGsc } from "../lib/google-seo";

describe("googleSeoStatus", () => {
  it("reports missing env honestly", () => {
    const s = googleSeoStatus({} as unknown as NodeJS.ProcessEnv);
    expect(s.state).toBe("not_configured");
  });
  it("configured when all env present", () => {
    const s = googleSeoStatus({
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "x@y", GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: "k",
      GSC_SITE_URL: "sc-domain:findle.global", GA4_PROPERTY_ID: "123",
    } as unknown as NodeJS.ProcessEnv);
    expect(s.state).toBe("configured");
  });
});
describe("summarizeGsc", () => {
  it("aggregates and flags priority positions 4-20", () => {
    const s = summarizeGsc([
      { keys: ["a"], clicks: 10, impressions: 100, ctr: 0.1, position: 2 },
      { keys: ["b"], clicks: 5, impressions: 200, ctr: 0.025, position: 12 },
      { keys: ["c"], clicks: 0, impressions: 50, ctr: 0, position: 60 },
    ]);
    expect(s.clicks).toBe(15);
    expect(s.groups["1-3"]).toBe(1);
    expect(s.priority.map((r) => r.keys?.[0])).toEqual(["b"]);
  });
});

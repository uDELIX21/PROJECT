import { describe, expect, it } from "vitest";
import { getTabFromPath, TAB_TO_PATH } from "../navigation";

describe("route mapping", () => {
  it("resolves every supported tab to a route and back", () => {
    for (const [tab, path] of Object.entries(TAB_TO_PATH)) {
      expect(getTabFromPath(path)).toBe(tab);
    }
  });

  it("accepts a trailing slash on known routes", () => {
    expect(getTabFromPath("/map/")).toBe("locations");
    expect(getTabFromPath("/analysis///")).toBe("analysis");
  });

  it("returns null for unknown routes so the app can redirect", () => {
    expect(getTabFromPath("/not-a-page")).toBeNull();
  });
});

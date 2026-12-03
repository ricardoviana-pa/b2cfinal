import { describe, expect, it } from "vitest";
import { parseBannerMetric } from "./routes/cookie-banner-metrics";

describe("cookie banner aggregates", () => {
  it.each(["impression", "accept", "essential"])("accepts only predefined counters: %s", event => {
    expect(parseBannerMetric({ event, device: "mobile" })).toEqual({ event, device: "mobile" });
  });
  it.each([null, [], {}, { event: "purchase", device: "desktop" }, { event: "accept", device: "unknown" }, { event: "accept", device: "mobile", email: "example@example.test" }])("rejects malformed or extra data", raw => {
    expect(parseBannerMetric(raw)).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareB2BLead, readB2BMeasurement } from "./openai-b2b-capi";
import { isOpenAICapiConfigured } from "./openai-capi";

const reference = "1b73aaf2-25e5-4037-b152-e6e3aa99a3cd";
const capturedAt = new Date("2026-12-01T10:00:00Z");
const measurement = readB2BMeasurement({ consent: true, oppref: "test+click==", obref: "browser-test" });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function enableB2B() {
  vi.stubEnv("OPENAI_B2B_CAPI_ENABLED", "true");
  vi.stubEnv("OPENAI_B2B_PIXEL_ID", "b2b-pixel");
  vi.stubEnv("OPENAI_B2B_CONVERSIONS_API_KEY", "b2b-test-key");
}

describe("Management lead measurement", () => {
  it("requires affirmative consent but supports consent without attribution", () => {
    expect(readB2BMeasurement({ oppref: "ignored" })).toBeUndefined();
    expect(readB2BMeasurement({ consent: "true" })).toBeUndefined();
    enableB2B();
    expect(prepareB2BLead(reference, capturedAt, undefined)).toBeUndefined();
    const signals = readB2BMeasurement({ consent: true, oppref: "bad ref", obref: "x".repeat(1025) });
    expect(signals).toEqual({ oppref: undefined, obref: undefined });
    expect(prepareB2BLead(reference, capturedAt, signals)).toBeDefined();
  });

  it("never falls back to B2C configuration and never enables B2C", () => {
    vi.stubEnv("OPENAI_CAPI_ENABLED", "true");
    vi.stubEnv("OPENAI_ADS_PIXEL_ID", "b2c-pixel");
    vi.stubEnv("OPENAI_CONVERSIONS_API_KEY", "b2c-test-key");
    vi.stubEnv("OPENAI_B2B_CAPI_ENABLED", "true");
    vi.stubEnv("OPENAI_B2B_PIXEL_ID", "");
    vi.stubEnv("OPENAI_B2B_CONVERSIONS_API_KEY", "");
    expect(isOpenAICapiConfigured()).toBe(true);
    expect(prepareB2BLead(reference, capturedAt, measurement)).toBeUndefined();

    vi.stubEnv("OPENAI_CAPI_ENABLED", "false");
    enableB2B();
    expect(isOpenAICapiConfigured()).toBe(false);
    expect(prepareB2BLead(reference, capturedAt, measurement)).toBeDefined();
    vi.stubEnv("OPENAI_B2B_CAPI_ENABLED", "false");
    expect(prepareB2BLead(reference, capturedAt, measurement)).toBeUndefined();
  });

  it("validates without returning a browser event and uses the same ID in live mode", async () => {
    enableB2B();
    vi.stubEnv("OPENAI_B2B_CAPI_VALIDATE_ONLY", "true");
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", send);
    const validation = prepareB2BLead(reference, capturedAt, measurement)!;
    expect(validation.pixelEventId).toBeUndefined();
    await validation.send();

    vi.stubEnv("OPENAI_B2B_CAPI_VALIDATE_ONLY", "false");
    const live = prepareB2BLead(reference.toUpperCase(), capturedAt, measurement)!;
    await live.send();
    expect(send.mock.calls[0][0]).toBe("https://bzr.openai.com/v1/events?pid=b2b-pixel");
    expect(send.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer b2b-test-key" });
    const validated = JSON.parse(String(send.mock.calls[0][1]?.body));
    const sentLive = JSON.parse(String(send.mock.calls[1][1]?.body));
    expect(validated).toEqual({
      validate_only: true, events: [{
        id: live.pixelEventId, type: "lead_created", action_source: "web",
        timestamp_ms: capturedAt.getTime(), source_url: "https://www.portugalactive.com/management/",
        oppref: "test+click==", user: { obref: "browser-test" }, data: { type: "customer_action" },
      }],
    });
    expect(sentLive).toEqual({ ...validated, validate_only: false });
  });

  it("absorbs transport and HTTP errors without logging sensitive details", async () => {
    enableB2B();
    const send = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("sensitive exception"))
      .mockResolvedValueOnce(new Response("sensitive response", { status: 429 }));
    vi.stubGlobal("fetch", send);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const lead = prepareB2BLead(reference, capturedAt, measurement)!;
    await expect(lead.send()).resolves.toBeUndefined();
    await expect(lead.send()).resolves.toBeUndefined();
    expect(warn.mock.calls).toEqual([
      ["[OpenAI B2B CAPI] delivery failed"],
      ["[OpenAI B2B CAPI] event rejected", 429],
    ]);
  });
});

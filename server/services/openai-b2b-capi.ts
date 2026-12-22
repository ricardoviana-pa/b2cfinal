import { createHash } from "node:crypto";

type Measurement = { oppref?: string; obref?: string };

function attributionRef(value: unknown): string | undefined {
  return typeof value === "string" && /^[^\s\x00-\x1f\x7f]{1,1024}$/.test(value) ? value : undefined;
}

export function readB2BMeasurement(input: unknown): Measurement | undefined {
  if (!input || typeof input !== "object" || !("consent" in input) || input.consent !== true) return;
  return {
    oppref: attributionRef("oppref" in input ? input.oppref : undefined),
    obref: attributionRef("obref" in input ? input.obref : undefined),
  };
}

export function prepareB2BLead(reference: string, capturedAt: Date, measurement: Measurement | undefined) {
  const pixelId = process.env.OPENAI_B2B_PIXEL_ID?.trim();
  const apiKey = process.env.OPENAI_B2B_CONVERSIONS_API_KEY?.trim();
  if (!measurement || process.env.OPENAI_B2B_CAPI_ENABLED !== "true" || !pixelId || !apiKey) return;

  // Require an explicit false before permitting live conversions.
  const validateOnly = process.env.OPENAI_B2B_CAPI_VALIDATE_ONLY !== "false";
  const eventId = "pa_management_lead_" + createHash("sha256")
    .update(reference.toLowerCase()).digest("hex");
  const { oppref, obref } = measurement;
  const body = {
    validate_only: validateOnly,
    events: [{
      id: eventId,
      type: "lead_created",
      timestamp_ms: capturedAt.getTime(),
      action_source: "web",
      source_url: "https://www.portugalactive.com/management/",
      ...(oppref ? { oppref } : {}),
      ...(obref ? { user: { obref } } : {}),
      data: { type: "customer_action" },
    }],
  };

  return {
    pixelEventId: validateOnly ? undefined : eventId,
    async send() {
      try {
        const response = await fetch("https://bzr.openai.com/v1/events?pid=" + encodeURIComponent(pixelId), {
          method: "POST",
          headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(5000),
          redirect: "error",
        });
        if (!response.ok) console.warn("[OpenAI B2B CAPI] event rejected", response.status);
        else if (validateOnly) console.info("[OpenAI B2B CAPI] event validated");
        else console.info("[OpenAI B2B CAPI] event accepted");
      } catch {
        console.warn("[OpenAI B2B CAPI] delivery failed");
      }
    },
  };
}

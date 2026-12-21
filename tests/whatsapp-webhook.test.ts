import { describe, it, expect } from "vitest";
import {
  parseWebhookPayload,
  payloadPhoneNumberId,
  shouldApplyStatus,
  phoneKey,
} from "../lib/whatsapp-webhook";

const samplePayload = {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "1504130908190325",
      changes: [
        {
          field: "messages",
          value: {
            messaging_product: "whatsapp",
            metadata: {
              display_phone_number: "14374320003",
              phone_number_id: "1466117356584488",
            },
            contacts: [
              { profile: { name: "Sam Sharma" }, wa_id: "19058054955" },
            ],
            messages: [
              {
                from: "19058054955",
                id: "wamid.TEST1",
                timestamp: "1763832000",
                type: "text",
                text: { body: "Hi, is Parkside Towns still available?" },
              },
              {
                from: "19058054955",
                id: "wamid.TEST2",
                timestamp: "1763832060",
                type: "image",
                image: { caption: "This one" },
              },
            ],
            statuses: [
              {
                id: "wamid.OUT1",
                status: "delivered",
                timestamp: "1763832100",
                recipient_id: "19058054955",
              },
            ],
          },
        },
      ],
    },
  ],
};

describe("whatsapp webhook parsing", () => {
  it("extracts the phone number id", () => {
    expect(payloadPhoneNumberId(samplePayload)).toBe("1466117356584488");
    expect(payloadPhoneNumberId({ object: "other" })).toBeNull();
    expect(payloadPhoneNumberId(null)).toBeNull();
  });

  it("parses inbound text and media messages with contact names", () => {
    const { inbound } = parseWebhookPayload(samplePayload);
    expect(inbound).toHaveLength(2);
    expect(inbound[0]).toMatchObject({
      wa_message_id: "wamid.TEST1",
      direction: "in",
      wa_id: "19058054955",
      contact_name: "Sam Sharma",
      body: "Hi, is Parkside Towns still available?",
      message_type: "text",
      status: "received",
    });
    expect(inbound[0].wa_timestamp).toBe(
      new Date(1763832000 * 1000).toISOString()
    );
    expect(inbound[1].body).toBe("This one");
    expect(inbound[1].message_type).toBe("image");
  });

  it("parses delivery statuses", () => {
    const { statuses } = parseWebhookPayload(samplePayload);
    expect(statuses).toEqual([
      {
        wa_message_id: "wamid.OUT1",
        wa_id: "19058054955",
        status: "delivered",
        wa_timestamp: new Date(1763832100 * 1000).toISOString(),
      },
    ]);
  });

  it("ignores non-whatsapp and malformed payloads", () => {
    expect(parseWebhookPayload(null)).toEqual({ inbound: [], statuses: [] });
    expect(parseWebhookPayload({ object: "page", entry: [] })).toEqual({
      inbound: [],
      statuses: [],
    });
    expect(
      parseWebhookPayload({ object: "whatsapp_business_account", entry: [{}] })
    ).toEqual({ inbound: [], statuses: [] });
  });
});

describe("status progression", () => {
  it("only moves forward, failed is terminal", () => {
    expect(shouldApplyStatus(null, "sent")).toBe(true);
    expect(shouldApplyStatus("sent", "delivered")).toBe(true);
    expect(shouldApplyStatus("delivered", "read")).toBe(true);
    expect(shouldApplyStatus("read", "delivered")).toBe(false);
    expect(shouldApplyStatus("delivered", "sent")).toBe(false);
    expect(shouldApplyStatus("sent", "failed")).toBe(true);
    expect(shouldApplyStatus("failed", "read")).toBe(false);
  });
});

describe("phoneKey", () => {
  it("normalizes to last 10 digits", () => {
    expect(phoneKey("+1 (905) 805-4955")).toBe("9058054955");
    expect(phoneKey("19058054955")).toBe("9058054955");
    expect(phoneKey("9058054955")).toBe("9058054955");
    expect(phoneKey("12345")).toBeNull();
    expect(phoneKey(null)).toBeNull();
  });
});

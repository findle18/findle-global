// Pure parsing helpers for Meta WhatsApp Cloud API webhook payloads.
// Used by app/api/whatsapp/webhook/route.ts; kept side-effect free so the
// payload -> row mapping is unit-testable without a database.
//
// Payload reference (field "messages" changes on whatsapp_business_account):
//   value.contacts[]: { profile: { name }, wa_id }
//   value.messages[]: { from, id, timestamp (unix seconds), type,
//                       text?: { body }, ... }
//   value.statuses[]: { id, status, timestamp, recipient_id }

export type WaInboundRow = {
  wa_message_id: string;
  direction: "in";
  wa_id: string;
  contact_name: string | null;
  body: string | null;
  message_type: string;
  status: "received";
  wa_timestamp: string; // ISO
};

export type WaStatusUpdate = {
  wa_message_id: string;
  wa_id: string | null;
  status: string;
  wa_timestamp: string; // ISO
};

type AnyObj = Record<string, unknown>;

function obj(v: unknown): AnyObj | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as AnyObj)
    : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function isoFromUnixSeconds(v: unknown): string {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n <= 0) return new Date().toISOString();
  return new Date(n * 1000).toISOString();
}

const NON_TEXT_BODY: Record<string, string> = {
  image: "[Photo]",
  video: "[Video]",
  audio: "[Voice message]",
  voice: "[Voice message]",
  document: "[Document]",
  sticker: "[Sticker]",
  location: "[Location]",
  contacts: "[Contact card]",
  reaction: "[Reaction]",
  button: "[Button reply]",
  interactive: "[Interactive reply]",
  order: "[Order]",
  system: "[System message]",
  unknown: "[Message]",
};

function bodyOf(msg: AnyObj): string | null {
  const type = str(msg.type) || "unknown";
  if (type === "text") {
    const t = obj(msg.text);
    return t ? str(t.body) : null;
  }
  if (type === "image" || type === "video" || type === "document") {
    const media = obj(msg[type]);
    const caption = media ? str(media.caption) : null;
    return caption || NON_TEXT_BODY[type];
  }
  if (type === "button") {
    const b = obj(msg.button);
    return (b && str(b.text)) || NON_TEXT_BODY.button;
  }
  if (type === "interactive") {
    const i = obj(msg.interactive);
    const reply = i ? obj(i.button_reply) || obj(i.list_reply) : null;
    return (reply && str(reply.title)) || NON_TEXT_BODY.interactive;
  }
  return NON_TEXT_BODY[type] || NON_TEXT_BODY.unknown;
}

/** The metadata.phone_number_id of the first messages-change, if present. */
export function payloadPhoneNumberId(payload: unknown): string | null {
  const root = obj(payload);
  if (!root || root.object !== "whatsapp_business_account") return null;
  const entries = Array.isArray(root.entry) ? root.entry : [];
  for (const e of entries) {
    const entry = obj(e);
    const changes = entry && Array.isArray(entry.changes) ? entry.changes : [];
    for (const c of changes) {
      const change = obj(c);
      const value = change ? obj(change.value) : null;
      const meta = value ? obj(value.metadata) : null;
      const id = meta ? str(meta.phone_number_id) : null;
      if (id) return id;
    }
  }
  return null;
}

export function parseWebhookPayload(payload: unknown): {
  inbound: WaInboundRow[];
  statuses: WaStatusUpdate[];
} {
  const inbound: WaInboundRow[] = [];
  const statuses: WaStatusUpdate[] = [];
  const root = obj(payload);
  if (!root || root.object !== "whatsapp_business_account") {
    return { inbound, statuses };
  }
  const entries = Array.isArray(root.entry) ? root.entry : [];
  for (const e of entries) {
    const entry = obj(e);
    if (!entry) continue;
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const c of changes) {
      const change = obj(c);
      if (!change || change.field !== "messages") continue;
      const value = obj(change.value);
      if (!value) continue;

      const names = new Map<string, string>();
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      for (const ct of contacts) {
        const contact = obj(ct);
        const waId = contact ? str(contact.wa_id) : null;
        const profile = contact ? obj(contact.profile) : null;
        const name = profile ? str(profile.name) : null;
        if (waId && name) names.set(waId, name);
      }

      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const m of messages) {
        const msg = obj(m);
        if (!msg) continue;
        const id = str(msg.id);
        const from = str(msg.from);
        if (!id || !from) continue;
        inbound.push({
          wa_message_id: id,
          direction: "in",
          wa_id: from,
          contact_name: names.get(from) || null,
          body: bodyOf(msg),
          message_type: str(msg.type) || "unknown",
          status: "received",
          wa_timestamp: isoFromUnixSeconds(msg.timestamp),
        });
      }

      const statusList = Array.isArray(value.statuses) ? value.statuses : [];
      for (const s of statusList) {
        const st = obj(s);
        if (!st) continue;
        const id = str(st.id);
        const status = str(st.status);
        if (!id || !status) continue;
        statuses.push({
          wa_message_id: id,
          wa_id: str(st.recipient_id),
          status,
          wa_timestamp: isoFromUnixSeconds(st.timestamp),
        });
      }
    }
  }
  return { inbound, statuses };
}

const STATUS_RANK: Record<string, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
  played: 3,
};

/**
 * Whether a status event should overwrite the stored status.
 * failed is terminal and always wins; otherwise statuses only move
 * forward (sent -> delivered -> read/played) so a late "sent" event
 * cannot regress a "read".
 */
export function shouldApplyStatus(
  current: string | null | undefined,
  next: string
): boolean {
  if (next === "failed") return true;
  if (!current) return true;
  if (current === "failed") return false;
  const cur = STATUS_RANK[current] ?? 0;
  const nxt = STATUS_RANK[next] ?? 0;
  return nxt > cur;
}

/** Last-10-digits key for matching a WhatsApp id to a stored lead phone. */
export function phoneKey(v: string | null | undefined): string | null {
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.slice(-10);
}

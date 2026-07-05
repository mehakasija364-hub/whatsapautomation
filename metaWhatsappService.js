// metaWhatsappService.js
// Sends WhatsApp messages directly via Meta's WhatsApp Cloud API (no Twilio).
//
// Docs: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages

const WHATSAPP_API_VERSION = process.env.WHATSAPP_API_VERSION || "v21.0";
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const ACCESS_TOKEN = process.env.WHATSAPP_TOKEN;

const BASE_URL = `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${PHONE_NUMBER_ID}`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Low-level POST helper against the Graph API, with one retry on
 * transient (5xx / network) failures.
 */
async function graphPost(path, body, attempt = 1) {
  const url = `${BASE_URL}${path}`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const errMsg =
        data?.error?.message || `HTTP ${response.status} from WhatsApp API`;
      const isRetryable = response.status >= 500 && attempt < 2;

      if (isRetryable) {
        console.warn(`WhatsApp API transient error, retrying: ${errMsg}`);
        await sleep(1000);
        return graphPost(path, body, attempt + 1);
      }

      console.error(
        `WhatsApp API error [${response.status}]:`,
        JSON.stringify(data?.error || data)
      );
      return { ok: false, error: errMsg, raw: data };
    }

    return { ok: true, data };
  } catch (error) {
    if (attempt < 2) {
      console.warn(`WhatsApp API network error, retrying: ${error.message}`);
      await sleep(1000);
      return graphPost(path, body, attempt + 1);
    }
    console.error("WhatsApp API network error:", error.message);
    return { ok: false, error: error.message };
  }
}

/**
 * Send a plain text message to a WhatsApp user.
 * `to` must be the raw number in international format, no "+" needed
 * (e.g. "919999999999") — this is exactly what Meta sends us in the
 * incoming webhook "from" field, so it can be reused directly.
 */
async function sendTextMessage(to, body) {
  if (!body) return { ok: true, skipped: true };

  return graphPost("/messages", {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: {
      preview_url: true,
      body
    }
  });
}

/**
 * Send a sequence of text messages to one user, one at a time,
 * with a small delay between each so they arrive in order and
 * we stay well under Meta's per-second rate limits.
 */
async function sendMessages(to, messages) {
  for (const body of messages) {
    if (!body) continue;
    const result = await sendTextMessage(to, body);
    if (!result.ok) {
      console.error(`Failed to deliver message to ${to}: ${result.error}`);
    }
    await sleep(350);
  }
}

/**
 * Mark an incoming message as read (blue ticks). Optional, but makes
 * the bot feel more responsive. Failures here are non-fatal.
 */
async function markAsRead(messageId) {
  if (!messageId) return;
  await graphPost("/messages", {
    messaging_product: "whatsapp",
    status: "read",
    message_id: messageId
  });
}

module.exports = {
  sendTextMessage,
  sendMessages,
  markAsRead
};

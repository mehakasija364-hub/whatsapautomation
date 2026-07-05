// server.js
// Production WhatsApp chatbot for C3 Studio — Meta WhatsApp Cloud API direct
// (no Twilio, no sandbox).

require("dotenv").config();

const crypto = require("crypto");
const express = require("express");
const helmet = require("helmet");

const { getSession, updateSession } = require("./sessionStore");
const { getFAQAnswer } = require("./geminiService");
const { sendMessages, markAsRead } = require("./metaWhatsappService");

// ------------------------------------------------------------------
// STARTUP ENV VALIDATION — fail fast with a clear error instead of
// crashing mysteriously later, or silently sending broken messages.
// ------------------------------------------------------------------

const REQUIRED_ENV_VARS = [
  "WHATSAPP_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "META_VERIFY_TOKEN",
  "META_APP_SECRET"
];

const missingEnvVars = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);

if (missingEnvVars.length > 0) {
  console.error(
    `FATAL: Missing required environment variable(s): ${missingEnvVars.join(", ")}\n` +
      "Set these in your Render dashboard (or .env locally) before starting the server."
  );
  process.exit(1);
}

if (!process.env.GEMINI_API_KEY) {
  console.warn(
    "WARNING: GEMINI_API_KEY not set — FAQ replies will use a generic fallback message."
  );
}

// ------------------------------------------------------------------
// APP SETUP
// ------------------------------------------------------------------

const app = express();

// Render sits behind a reverse proxy — needed for correct req.ip / protocol.
app.set("trust proxy", 1);

app.use(helmet());

// We need the raw request body to verify Meta's webhook signature,
// so we capture it during JSON parsing.
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    }
  })
);

const PORT = process.env.PORT || 3000;
const META_VERIFY_TOKEN = process.env.META_VERIFY_TOKEN;
const META_APP_SECRET = process.env.META_APP_SECRET;

// Tracks recently-processed WhatsApp message IDs so that if Meta
// redelivers the same webhook (it does this sometimes), we don't
// process the customer's message twice.
const processedMessageIds = new Map();
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

function isDuplicateMessage(messageId) {
  const now = Date.now();
  for (const [id, ts] of processedMessageIds.entries()) {
    if (now - ts > DEDUPE_WINDOW_MS) processedMessageIds.delete(id);
  }
  if (processedMessageIds.has(messageId)) return true;
  processedMessageIds.set(messageId, now);
  return false;
}

// ------------------------------------------------------------------
// STATIC MESSAGES
// ------------------------------------------------------------------

const GREETING_MESSAGE =
  "Hi! Thank you for contacting C3 Studio! 😊\n" +
  "We would be happy to help you with your gifting requirements.\n\n" +
  "To get started, may I know your budget per hamper?\n\n" +
  "Regards,\n" +
  "Muskaan";

const QUANTITY_QUESTION =
  "Great! How many hampers / pieces do you require? (Quantity)";

const EVENT_DATE_QUESTION =
  "Got it! Could you please share the date of your event?";

const OCCASION_QUESTION =
  "Thank you! What is the occasion? Please reply with a number:\n" +
  "1. Wedding\n" +
  "2. Baby Shower\n" +
  "3. Birthday\n" +
  "4. Corporate Gifting\n" +
  "5. Kids Return Gifts\n" +
  "6. Other";

const LOCATION_QUESTION =
  "Thank you! Lastly, where would you like the hampers delivered? (Delivery location / city)";

const DETAILS_RECEIVED_MESSAGE =
  "Thank you for sharing the details.\n" +
  "Please allow us a moment while we suggest suitable hamper options for you.";

// Catalog links
const KIDS_CATALOG_LINK =
  "https://drive.google.com/file/d/1PwRalYZYVuGC81mMAstr_F8mh-lttR6V/view?usp=sharing";

const BABY_SHOWER_CATALOG_LINK =
  "https://drive.google.com/file/d/1pMebTqFWqGNU9VNgjZLPY1jhzD84pb8T/view?usp=sharing";

const BUDGET_UNDER_500_LINK =
  "https://drive.google.com/file/d/1_xo1TfA7GfbL8sq6Svg4I751TR0n-7ca/view?usp=sharing";

const BUDGET_500_700_LINK =
  "https://drive.google.com/file/d/18PP--VUOG-I1Lm9qzIKC0lPdv7hTks6J/view?usp=sharing";

const ITEMS_MENU_LINK =
  "https://drive.google.com/file/d/14sJOO55z0d6QrZf3qAXCJYTuYcciUkha/view?usp=sharing";

const BUDGET_RANGE_MESSAGE =
  "I have options starting from ₹350.\n\n" +
  "Available ranges:\n" +
  "1. 350-500\n" +
  "2. 500-700\n" +
  "3. 700-1000\n" +
  "4. 1000-1500\n" +
  "5. 1500-2500\n" +
  "6. 2500+\n\n" +
  "Which range would you like to explore? (Reply with the number)";

const BUDGET_RANGE_INVALID_MESSAGE =
  "Sorry, I didn't quite get that. Please reply with a number from 1 to 6:\n" +
  "1. 350-500\n" +
  "2. 500-700\n" +
  "3. 700-1000\n" +
  "4. 1000-1500\n" +
  "5. 1500-2500\n" +
  "6. 2500+";

const CUSTOMIZATION_MESSAGE =
  "Any hamper can be customised according to your theme and occasion.\n" +
  "Eatable items can be added or removed according to budget and preference.";

const FOOD_ITEMS_MESSAGE =
  "Some of our popular food items include:\n" +
  "- Ragi Chips\n" +
  "- Paan Gulkand\n" +
  "- Jujubes\n" +
  "- Flavoured Popcorn\n" +
  "- Garlic Toasties\n" +
  "- Cookies\n" +
  "- Lavash\n" +
  "- Vegetable Chips\n" +
  "- Corn Crunch\n" +
  "- French Hearts";

const FINAL_MESSAGE =
  "It would be great if you could let us know if you are interested.\n" +
  "If you like any hamper, we can offer discounted pricing.\n\n" +
  "📍 E-10 Sector 15, Noida\n" +
  "🌐 https://www.c3studio.in\n\n" +
  "We can also arrange a video call or studio visit.";

// ------------------------------------------------------------------
// OPTIONS / LOOKUPS
// ------------------------------------------------------------------

const OCCASION_OPTIONS = {
  "1": "Wedding",
  "2": "Baby Shower",
  "3": "Birthday",
  "4": "Corporate Gifting",
  "5": "Kids Return Gifts",
  "6": "Other"
};

const BUDGET_RANGES = {
  "1": { label: "350-500", min: 350, max: 500 },
  "2": { label: "500-700", min: 500, max: 700 },
  "3": { label: "700-1000", min: 700, max: 1000 },
  "4": { label: "1000-1500", min: 1000, max: 1500 },
  "5": { label: "1500-2500", min: 1500, max: 2500 },
  "6": { label: "2500+", min: 2500, max: Infinity }
};

const PRODUCTS = [
  { price: 350, link: "https://www.instagram.com/reel/CxsytpZv0RL/" },
  { price: 500, link: "https://www.instagram.com/reel/DN0dBC2QpO5/" },
  { price: 550, link: "https://www.instagram.com/reel/DDPqRDkT--K/" },
  { price: 650, link: "https://www.instagram.com/reel/DGSbw3ZORFE/" },
  { price: 650, link: "https://www.instagram.com/reel/C5dmhI3PuV7/" },
  { price: 700, link: "https://www.instagram.com/reel/C9hn1k7NP7n/" },
  { price: 800, link: "https://www.instagram.com/reel/DMUO1VMTyuV/" },
  { price: 850, link: "https://www.instagram.com/reel/Ct4MbGJAVgo/" },
  { price: 1300, link: "https://www.instagram.com/reel/DKfGEOToHOe/" },
  { price: 1500, link: "https://www.instagram.com/reel/DMGEBjEI91q/" }
];

// ------------------------------------------------------------------
// HELPER FUNCTIONS
// ------------------------------------------------------------------

function extractNumber(text) {
  if (!text) return null;
  const match = text.replace(/,/g, "").match(/\d+(\.\d+)?/);
  if (!match) return null;
  return Number(match[0]);
}

function parseOccasion(text) {
  const trimmed = (text || "").trim();
  if (OCCASION_OPTIONS[trimmed]) {
    return OCCASION_OPTIONS[trimmed];
  }
  return trimmed.length > 0 ? trimmed : "Other";
}

function parseBudgetRange(text) {
  const trimmed = (text || "").trim();

  if (BUDGET_RANGES[trimmed]) {
    return BUDGET_RANGES[trimmed];
  }

  const normalized = trimmed.replace(/\s+/g, "");
  for (const key in BUDGET_RANGES) {
    const range = BUDGET_RANGES[key];
    if (normalized.includes(range.label)) {
      return range;
    }
  }

  if (normalized.includes("2500")) {
    return BUDGET_RANGES["6"];
  }

  return null;
}

function getProductsForRange(range) {
  return PRODUCTS.filter((p) => p.price >= range.min && p.price <= range.max);
}

// ------------------------------------------------------------------
// MAIN CONVERSATION LOGIC (session-based, unchanged flow)
// ------------------------------------------------------------------

async function processMessage(phone, incomingText) {
  const session = getSession(phone);
  const messages = [];

  switch (session.step) {
    case "NEW": {
      messages.push(GREETING_MESSAGE);
      updateSession(phone, { step: "ASK_BUDGET", data: {} });
      break;
    }

    case "ASK_BUDGET": {
      const budget = extractNumber(incomingText);

      if (budget === null) {
        messages.push(
          "Sorry, I didn't quite catch that. Could you please share your budget per hamper (in ₹)? For example: 500"
        );
        break;
      }

      session.data.budget = budget;
      messages.push(QUANTITY_QUESTION);
      updateSession(phone, { step: "ASK_QUANTITY", data: session.data });
      break;
    }

    case "ASK_QUANTITY": {
      const text = (incomingText || "").trim();
      if (!text) {
        messages.push("Please let us know the quantity required (number of hampers).");
        break;
      }

      session.data.quantity = text;
      messages.push(EVENT_DATE_QUESTION);
      updateSession(phone, { step: "ASK_EVENT_DATE", data: session.data });
      break;
    }

    case "ASK_EVENT_DATE": {
      const text = (incomingText || "").trim();
      if (!text) {
        messages.push("Please share the date of your event (e.g. 25/12/2025).");
        break;
      }

      session.data.eventDate = text;
      messages.push(OCCASION_QUESTION);
      updateSession(phone, { step: "ASK_OCCASION", data: session.data });
      break;
    }

    case "ASK_OCCASION": {
      const occasion = parseOccasion(incomingText);
      session.data.occasion = occasion;
      messages.push(LOCATION_QUESTION);
      updateSession(phone, { step: "ASK_LOCATION", data: session.data });
      break;
    }

    case "ASK_LOCATION": {
      const text = (incomingText || "").trim();
      if (!text) {
        messages.push("Please share the delivery location / city for the hampers.");
        break;
      }

      session.data.location = text;

      // Lead is now fully collected in session.data (budget, quantity,
      // eventDate, occasion, location, phone). If you want to store leads
      // somewhere (a database, a Sheet, a CRM, a Slack/email alert), this
      // is the place to add that call — session.data has everything.
      console.log("New lead captured:", { phone, ...session.data });

      messages.push(DETAILS_RECEIVED_MESSAGE);

      const occasionLower = (session.data.occasion || "").toLowerCase();

      if (occasionLower.includes("kids")) {
        messages.push(KIDS_CATALOG_LINK);
      }

      if (occasionLower.includes("baby shower")) {
        messages.push(BABY_SHOWER_CATALOG_LINK);
      }

      const budgetNum = Number(session.data.budget);

      if (budgetNum < 500) {
        messages.push(BUDGET_UNDER_500_LINK);
      } else if (budgetNum >= 500 && budgetNum <= 700) {
        messages.push(BUDGET_500_700_LINK);
      }

      messages.push("Items Menu:\n" + ITEMS_MENU_LINK);
      messages.push(BUDGET_RANGE_MESSAGE);

      updateSession(phone, { step: "ASK_BUDGET_RANGE", data: session.data });
      break;
    }

    case "ASK_BUDGET_RANGE": {
      const range = parseBudgetRange(incomingText);

      if (!range) {
        messages.push(BUDGET_RANGE_INVALID_MESSAGE);
        break;
      }

      const products = getProductsForRange(range);

      if (products.length === 0) {
        messages.push(
          `For the ₹${range.label} range, our team will curate a custom premium hamper selection and share it with you shortly.`
        );
      } else {
        messages.push(`Here are some hamper options in the ₹${range.label} range:`);
        for (const product of products) {
          messages.push(`₹${product.price}: ${product.link}`);
        }
      }

      messages.push(CUSTOMIZATION_MESSAGE);
      messages.push(FOOD_ITEMS_MESSAGE);
      messages.push(FINAL_MESSAGE);

      updateSession(phone, { step: "FAQ", data: session.data });
      break;
    }

    case "FAQ":
    default: {
      const answer = await getFAQAnswer(incomingText);
      messages.push(answer);
      break;
    }
  }

  return messages;
}

// ------------------------------------------------------------------
// SIGNATURE VERIFICATION (Meta webhook security)
// ------------------------------------------------------------------

function isValidSignature(req) {
  const signatureHeader = req.get("X-Hub-Signature-256");
  if (!signatureHeader || !req.rawBody) return false;

  const expectedHash = crypto
    .createHmac("sha256", META_APP_SECRET)
    .update(req.rawBody)
    .digest("hex");

  const expectedSignature = `sha256=${expectedHash}`;

  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expectedSignature);

  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ------------------------------------------------------------------
// ROUTES
// ------------------------------------------------------------------

app.get("/", (req, res) => {
  res.send("C3 Studio WhatsApp bot is running ✅");
});

// --- Meta webhook verification (one-time, when you set the webhook URL) ---
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === META_VERIFY_TOKEN) {
    console.log("Webhook verified successfully.");
    return res.status(200).send(challenge);
  }

  console.warn("Webhook verification failed — token mismatch.");
  return res.sendStatus(403);
});

// --- Meta webhook for incoming messages / status updates ---
app.post("/webhook", async (req, res) => {
  // Always verify the signature before trusting the payload.
  if (!isValidSignature(req)) {
    console.warn("Rejected webhook POST with invalid signature.");
    return res.sendStatus(401);
  }

  // Acknowledge immediately — Meta expects a fast 200 and will retry
  // (sometimes aggressively) if we're slow or return an error.
  res.sendStatus(200);

  try {
    const entry = req.body?.entry?.[0];
    const change = entry?.changes?.[0];
    const value = change?.value;

    // Ignore delivery/read status callbacks — we only act on real messages.
    if (!value?.messages || value.messages.length === 0) {
      return;
    }

    const message = value.messages[0];
    const from = message.from; // e.g. "919999999999"
    const messageId = message.id;

    if (isDuplicateMessage(messageId)) {
      console.log(`Skipping duplicate webhook delivery for message ${messageId}`);
      return;
    }

    // Only plain text is used to drive the flow. Non-text messages
    // (images, voice notes, etc.) get a gentle nudge instead of crashing.
    let incomingText = "";
    if (message.type === "text") {
      incomingText = (message.text?.body || "").trim();
    } else {
      incomingText = "";
    }

    markAsRead(messageId).catch(() => {});

    if (message.type !== "text") {
      await sendMessages(from, [
        "Thanks for sending that! Could you please reply with a text message so I can help you further? 🙂"
      ]);
      return;
    }

    console.log(`Incoming message from ${from}: ${incomingText}`);

    const replies = await processMessage(from, incomingText);
    await sendMessages(from, replies);
  } catch (error) {
    console.error("Error processing webhook:", error);
  }
});

// ------------------------------------------------------------------
// START SERVER
// ------------------------------------------------------------------

app.listen(PORT, () => {
  console.log(`C3 Studio WhatsApp bot is running on port ${PORT}`);
});
